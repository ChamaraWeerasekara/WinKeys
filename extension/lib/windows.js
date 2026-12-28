import Meta from 'gi://Meta';

import {coversTile, detectTile, moveFloating, tileRect} from './geometry.js';

const DIRECTIONS = {
    left: Meta.DisplayDirection.LEFT,
    right: Meta.DisplayDirection.RIGHT,
    up: Meta.DisplayDirection.UP,
    down: Meta.DisplayDirection.DOWN,
};

// Apps resize a moment after we ask. Within this time, trust what we asked for
// instead of the window's current size, so fast key presses still cycle.
const SETTLE_MS = 500;

function focusedWindow() {
    let window = global.display.focus_window;
    while (window?.is_attached_dialog())
        window = window.get_transient_for();

    const types = [Meta.WindowType.NORMAL, Meta.WindowType.DIALOG, Meta.WindowType.MODAL_DIALOG];
    if (!window || !types.includes(window.get_window_type()) || window.is_fullscreen())
        return null;
    return window;
}

// Mutter reports maximized windows as not resizable, though they are once restored.
const canTile = window => window.is_maximized() || window.allows_resize();

function place(window, {x, y, width, height}) {
    window.move_resize_frame(true, x, y, width, height);
}

export class WindowActions {
    constructor(cursor) {
        this.sizes = [];
        this._cursor = cursor;
        this._tiles = new WeakMap();
    }

    toggleMaximize() {
        const window = focusedWindow();
        if (!window)
            return;

        if (window.is_maximized())
            window.unmaximize();
        else if (window.can_maximize())
            window.maximize();
    }

    tile(side) {
        const window = focusedWindow();
        if (!window || !canTile(window))
            return;

        const current = this._currentTile(window);
        const sizeIndex = current?.side === side
            ? (current.sizeIndex + 1) % this.sizes.length
            : 0;

        if (window.is_maximized())
            window.unmaximize();
        this._applyTile(window, side, sizeIndex);
    }

    moveToMonitor(direction) {
        const window = focusedWindow();
        if (!window || !window.allows_move() && !window.is_maximized())
            return;

        const from = window.get_monitor();
        const to = global.display.get_monitor_neighbor_index(from, DIRECTIONS[direction]);
        if (to < 0)
            return;

        // The cursor goes where the window will be, as apps resize a moment later.
        const toArea = window.get_work_area_for_monitor(to);
        if (window.is_maximized()) {
            window.move_to_monitor(to);
            this._cursor.moveTo(toArea);
            return;
        }

        const tile = this._currentTile(window);
        const frame = window.get_frame_rect();
        const fromArea = window.get_work_area_for_monitor(from);

        window.move_to_monitor(to);
        if (tile) {
            this._cursor.moveTo(this._applyTile(window, tile.side, tile.sizeIndex));
        } else if (window.allows_resize()) {
            const target = moveFloating(frame, fromArea, toArea);
            place(window, target);
            this._cursor.moveTo(target);
        } else {
            this._cursor.moveTo(window.get_frame_rect());
        }
    }

    _applyTile(window, side, sizeIndex) {
        const area = window.get_work_area_current_monitor();
        const target = tileRect(area, side, this.sizes[sizeIndex]);
        this._tiles.set(window, {side, sizeIndex, target, time: Date.now()});
        place(window, target);
        return target;
    }

    _currentTile(window) {
        if (window.is_maximized())
            return null;

        const frame = window.get_frame_rect();
        const last = this._tiles.get(window);
        if (last && last.sizeIndex < this.sizes.length &&
            (Date.now() - last.time < SETTLE_MS || coversTile(frame, last.target)))
            return last;

        return detectTile(frame, window.get_work_area_current_monitor(), this.sizes);
    }
}
