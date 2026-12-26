#!/usr/bin/env bash
# Links Winkeys into GNOME, turns it on, and frees the keys it takes over.
# Log out and back in afterwards. Run ./uninstall.sh to put everything back.
set -euo pipefail

root=$(cd "$(dirname "$0")" && pwd)
link=${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/winkeys@local
saved=${XDG_STATE_HOME:-$HOME/.local/state}/winkeys/previous-shortcuts
custom=/org/gnome/settings-daemon/plugins/media-keys/custom-keybindings

if [ -e "$link" ] && [ ! -L "$link" ]; then
    echo "$link already exists and is not a link, so nothing was changed." >&2
    exit 1
fi
mkdir -p "$(dirname "$link")" "$(dirname "$saved")"
ln -sfn "$root/extension" "$link"

# Remember each shortcut's first value, so running this twice stays reversible.
free_key() {
    local path=$1 empty=$2
    if ! grep -qsF "$path=" "$saved"; then
        echo "$path=$(dconf read "$path")" >> "$saved"
    fi
    dconf write "$path" "$empty"
    echo "Freed $path"
}

for key in maximize move-to-monitor-{left,right,up,down}; do
    free_key "/org/gnome/desktop/wm/keybindings/$key" "@as []"
done

for dir in $(dconf list "$custom/"); do
    case $(dconf read "$custom/${dir}binding") in
        "'<Alt>s'" | "'<Alt>a'") free_key "$custom/${dir}binding" "''" ;;
    esac
done

gjs -c '
const {Gio} = imports.gi;
const settings = new Gio.Settings({schema_id: "org.gnome.shell"});
const enabled = settings.get_strv("enabled-extensions");
if (!enabled.includes("winkeys@local"))
    settings.set_strv("enabled-extensions", [...enabled, "winkeys@local"]);
Gio.Settings.sync();'

echo "Winkeys is installed. Log out and back in to start it."
