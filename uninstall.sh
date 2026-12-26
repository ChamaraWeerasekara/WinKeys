#!/usr/bin/env bash
# Turns Winkeys off and gives GNOME its previous shortcuts back.
# Your config in ~/.config/winkeys is left alone.
set -euo pipefail

link=${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/winkeys@local
saved=${XDG_STATE_HOME:-$HOME/.local/state}/winkeys/previous-shortcuts

gjs -c '
const {Gio} = imports.gi;
const settings = new Gio.Settings({schema_id: "org.gnome.shell"});
settings.set_strv("enabled-extensions",
    settings.get_strv("enabled-extensions").filter(id => id !== "winkeys@local"));
Gio.Settings.sync();'

if [ -f "$saved" ]; then
    while IFS= read -r line; do
        path=${line%%=*} value=${line#*=}
        if [ -n "$value" ]; then dconf write "$path" "$value"; else dconf reset "$path"; fi
        echo "Restored $path"
    done < "$saved"
    rm "$saved"
fi

if [ -L "$link" ]; then rm "$link"; fi
echo "Winkeys is removed."
