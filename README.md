# Winkeys

Keyboard control for windows and apps, plus CPU, RAM and network in the top bar, on GNOME 50 (Wayland).
It is a small GNOME Shell extension.

| Key | What it does |
| --- | --- |
| `Alt+D` | Maximize, press again to restore |
| `Alt+H` / `Alt+L` | Left / right half. Press again for 2/3, then 1/3 |
| `Alt+K` / `Alt+J` | Top / bottom half. Press again for 2/3, then 1/3 |
| `Alt+Shift+H/L/K/J` | Move the window to the monitor on the left / right / above / below, keeping its layout |
| `Alt+S` | Warp: launch it, focus it, or go to its next window |
| `Alt+A` | Brave: same |

The mouse cursor follows the keyboard: when you switch windows, on the same monitor or another one, it moves to
the middle of the window you switched to. This includes `Alt+Tab`, and moving a window to another monitor.
Clicking a window leaves the cursor where it is.

## Change the keys

Edit `~/.config/winkeys/config.json`. It reloads when you save, and a notification tells you if a key is wrong.

- Add an app: `"<Alt>e": "app:org.gnome.Nautilus"`. The name is the app's `.desktop` file, found in
  `/usr/share/applications` or `/var/lib/snapd/desktop/applications`.
- Actions: `maximize`, `tile-left`, `tile-right`, `tile-top`, `tile-bottom`,
  `monitor-left`, `monitor-right`, `monitor-up`, `monitor-down`, `app:<name>`.
- `sizes` is the list a tile key steps through.

A key that another shortcut already uses cannot be taken. Free it in GNOME Settings > Keyboard first.

## CPU, RAM and network in the top bar

Click the numbers to open the Resources app. CPU or RAM turns orange at 90%. To change what is shown, add this
to `~/.config/winkeys/config.json`, next to `"keys"`:

```json
"resources": {"show": ["cpu", "ram", "network"], "seconds": 2}
```

- `"show": []` hides everything. `seconds` is how often it updates, from 1 to 60.
- RAM leaves out memory Linux only borrows for caching. Network counts real hardware, so VPN traffic is not counted twice.

## Install and remove

- `./install.sh`, then log out and back in. It frees the GNOME shortcuts Winkeys replaces.
- `./uninstall.sh` puts those shortcuts back.
- After changing the extension's code, log out and back in to load it.

## Test

- `npm test`: tile sizes, config parsing, and the CPU, RAM and network calculations
- `npm run test:shell`: real key presses in a headless GNOME Shell with two virtual monitors (about a minute)
- `npm run test:install`: install and uninstall, on temporary settings

If something breaks: `journalctl --user -b -g winkeys`
