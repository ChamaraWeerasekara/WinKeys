import Shell from 'gi://Shell';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

// Not running: launch. Running: focus its most recent window. Already focused:
// go to its next window.
export function launchOrFocus(id) {
    const app = Shell.AppSystem.get_default().lookup_app(id);
    if (!app) {
        Main.notifyError('Winkeys', `No app called ${id} is installed.`);
        return;
    }

    const windows = app.get_windows().filter(window => !window.is_skip_taskbar());
    if (windows.length === 0) {
        Main.overview.hide();
        app.activate();
        return;
    }

    // Opening order is stable, so repeated presses visit every window instead
    // of bouncing between the two most recent.
    const inOrder = [...windows].sort((a, b) => a.get_stable_sequence() - b.get_stable_sequence());
    const focused = inOrder.indexOf(global.display.focus_window);
    const next = focused < 0 ? windows[0] : inOrder[(focused + 1) % inOrder.length];
    Main.activateWindow(next);
}
