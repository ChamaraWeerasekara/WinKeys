import Meta from 'gi://Meta';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

// Global shortcuts chosen at runtime, using the same grab that GNOME's own
// custom shortcuts use.
export class KeyGrabber {
    constructor() {
        this._handlers = new Map();
        this._signalId = global.display.connect('accelerator-activated',
            (_display, id) => this._handlers.get(id)?.());
    }

    // Returns false if the key is misspelled or something else already owns it.
    grab(accelerator, modes, handler) {
        const id = global.display.grab_accelerator(
            accelerator, Meta.KeyBindingFlags.IGNORE_AUTOREPEAT);
        if (id === Meta.KeyBindingAction.NONE)
            return false;

        Main.wm.allowKeybinding(Meta.external_binding_name_for_action(id), modes);
        this._handlers.set(id, handler);
        return true;
    }

    releaseAll() {
        for (const id of this._handlers.keys())
            global.display.ungrab_accelerator(id);
        this._handlers.clear();
    }

    destroy() {
        this.releaseAll();
        global.display.disconnect(this._signalId);
    }
}
