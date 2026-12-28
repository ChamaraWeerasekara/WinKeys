import Clutter from 'gi://Clutter';
import Meta from 'gi://Meta';

const WINDOW_TYPES = [Meta.WindowType.NORMAL, Meta.WindowType.DIALOG, Meta.WindowType.MODAL_DIALOG];
const KEY_EVENTS = [Clutter.EventType.KEY_PRESS, Clutter.EventType.KEY_RELEASE];

// Puts the mouse cursor in the middle of each window that gets focus, on any
// monitor. Focus that comes from the mouse itself, like a click, leaves it alone.
export class CursorFollower {
    constructor() {
        this._window = global.display.focus_window;
        this._device = null;
        this._movedTo = null;
        this._deviceSignal = global.backend.connect('last-device-changed',
            (_backend, device) => (this._device = device));
        this._focusSignal = global.display.connect('notify::focus-window', () => this._focusChanged());
    }

    moveTo({x, y, width, height}) {
        this._movedTo = [Math.round(x + width / 2), Math.round(y + height / 2)];
        global.stage.context.get_backend().get_default_seat().warp_pointer(...this._movedTo);
    }

    _focusChanged() {
        // Focus can leave for a moment and come back. That is not a switch.
        const window = global.display.focus_window;
        if (!window || window === this._window)
            return;

        this._window = window;
        if (WINDOW_TYPES.includes(window.get_window_type()) && !this._mouseInUse())
            this.moveTo(window.get_frame_rect());
    }

    _mouseInUse() {
        const event = Clutter.get_current_event();
        if (event)
            return !KEY_EVENTS.includes(event.type());

        // No event when an app opens or closes a window by itself, so go by what
        // was used last. Our own moves count as mouse use too, so rule those out.
        if (!this._device || this._device.get_device_type() === Clutter.InputDeviceType.KEYBOARD_DEVICE)
            return false;
        const [x, y] = global.get_pointer();
        return !this._movedTo || Math.hypot(x - this._movedTo[0], y - this._movedTo[1]) > 1;
    }

    destroy() {
        global.backend.disconnect(this._deviceSignal);
        global.display.disconnect(this._focusSignal);
        this._window = null;
        this._device = null;
    }
}
