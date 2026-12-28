#!/usr/bin/env bash
# Tests the extension in headless GNOME Shells, each with two virtual monitors.
# Each has its own home folder, settings and message bus, so your desktop is not touched.
# Usage: run.sh          every part, up to three at a time
#        run.sh tiling   one part: apps, tiling, monitors, cursor, mouse, config or resources
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)

if [ $# -eq 0 ]; then
    out=$(mktemp -d)
    trap 'rm -rf "$out"' EXIT
    status=0
    # Three at a time at most: each shell draws in software, so more would slow each other down.
    for group in "apps monitors cursor" "tiling config mouse"; do
        jobs=()
        for part in $group; do
            "$0" "$part" > "$out/$part" 2>&1 & jobs+=($!)
        done
        for job in "${jobs[@]}"; do
            wait "$job" || status=1
        done
        for part in $group; do
            printf '== %s\n%s\n' "$part" "$(<"$out/$part")"
        done
    done
    # On its own, because it measures the computer's CPU load.
    echo "== resources"
    "$0" resources || status=1
    exit $status
fi

export WINKEYS_PART=$1
root=$(cd "$here/../.." && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

export HOME=$work/home XDG_CONFIG_HOME=$work/config XDG_DATA_HOME=$work/data
export XDG_CACHE_HOME=$work/cache XDG_STATE_HOME=$work/state XDG_RUNTIME_DIR=$work/run
export GDK_DEBUG=no-portals GIO_USE_VFS=local
export GSETTINGS_BACKEND=keyfile XDG_CURRENT_DESKTOP=ubuntu:GNOME WINKEYS_RESULTS=$work/results
unset WAYLAND_DISPLAY DISPLAY DBUS_SESSION_BUS_ADDRESS XDG_SESSION_ID

mkdir -p "$HOME" "$XDG_DATA_HOME/applications" "$XDG_DATA_HOME/gnome-shell/extensions" \
    "$XDG_CONFIG_HOME/glib-2.0/settings" "$XDG_CACHE_HOME" "$XDG_STATE_HOME"
mkdir -m 700 "$XDG_RUNTIME_DIR"
ln -s "$root/extension" "$XDG_DATA_HOME/gnome-shell/extensions/winkeys@local"

for app in test.winkeys.Term:1 test.winkeys.Web:2 net.nokyan.Resources:1; do
    id=${app%:*}
    cat > "$XDG_DATA_HOME/applications/$id.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=$id
Exec=gjs -m $here/test-app.js $id ${app#*:}
StartupWMClass=$id
DESKTOP
done

# Desktop icons (ding) stay off: on start they stop every other copy, including your desktop's.
cat > "$XDG_CONFIG_HOME/glib-2.0/settings/keyfile" <<'SETTINGS'
[org/gnome/shell]
enabled-extensions=['winkeys@local', 'tiling-assistant@ubuntu.com', 'ubuntu-dock@ubuntu.com']
welcome-dialog-last-shown-version='99'
disabled-extensions=['ding@rastersoft.com']
SETTINGS

log=${WINKEYS_LOG_DIR:-$work}/$WINKEYS_PART.log
timeout 60 dbus-run-session --config-file="$here/bus.conf" -- sh -c '
    export DBUS_SYSTEM_BUS_ADDRESS=$DBUS_SESSION_BUS_ADDRESS
    exec gnome-shell --headless --mode=ubuntu --wayland-display=winkeys-test \
        --virtual-monitor 1920x1080 --virtual-monitor 1280x1024 \
        --automation-script "$1"' sh "$here/automation.js" > "$log" 2>&1 || true

if [ ! -s "$WINKEYS_RESULTS" ]; then
    echo "The test shell did not finish. Last lines of its log:"
    tail -40 "$log"
    exit 1
fi
cat "$WINKEYS_RESULTS"
grep -iE "winkeys.*(error|exception)|JS ERROR.*winkeys" "$log" | grep -v "error: Winkeys" || true
! grep -q "^FAIL" "$WINKEYS_RESULTS"
