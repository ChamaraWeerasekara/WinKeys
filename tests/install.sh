#!/usr/bin/env bash
# Checks that install.sh frees the right keys and uninstall.sh restores them exactly.
# Uses a temporary home folder and settings database, never your own.
set -euo pipefail

root=$(cd "$(dirname "$0")/.." && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
export HOME=$work XDG_CONFIG_HOME=$work/config XDG_DATA_HOME=$work/data
export XDG_STATE_HOME=$work/state XDG_CACHE_HOME=$work/cache XDG_RUNTIME_DIR=$work/run
unset DBUS_SESSION_BUS_ADDRESS
mkdir -p "$XDG_CONFIG_HOME" "$XDG_CACHE_HOME"
mkdir -m 700 "$XDG_RUNTIME_DIR"

dbus-run-session -- bash -euo pipefail -c '
root=$1 work=$2
[ -z "$(dconf dump /)" ] || { echo "FAIL settings are not isolated"; exit 1; }

dconf load / <<SETTINGS
[org/gnome/desktop/wm/keybindings]
maximize=["<Alt>d"]
move-to-monitor-left=["<Shift><Alt>h"]
switch-to-workspace-1=["<Alt>1"]

[org/gnome/shell]
enabled-extensions=["ubuntu-dock@ubuntu.com"]

[org/gnome/settings-daemon/plugins/media-keys/custom-keybindings/custom0]
binding="<Alt>space"
name="vicinae"

[org/gnome/settings-daemon/plugins/media-keys/custom-keybindings/custom1]
binding="<Alt>s"
name="Warp"
SETTINGS
dconf dump / > "$work/before"

"$root/install.sh" > /dev/null
"$root/install.sh" > /dev/null
dconf dump / > "$work/installed"
grep -qx "maximize=@as \[\]" "$work/installed"
grep -q "winkeys@local" "$work/installed"
grep -q "<Alt>space" "$work/installed"
grep -q "<Alt>1" "$work/installed"
! grep -q "<Alt>s.$" "$work/installed"
[ -f "$XDG_DATA_HOME/gnome-shell/extensions/winkeys@local/metadata.json" ]
echo "ok   install frees the right keys and leaves the others"

"$root/uninstall.sh" > /dev/null
dconf dump / > "$work/after"
diff "$work/before" "$work/after"
[ ! -e "$XDG_DATA_HOME/gnome-shell/extensions/winkeys@local" ]
[ -f "$root/extension/metadata.json" ]
echo "ok   uninstall restores every setting exactly"
' bash "$root" "$work"
