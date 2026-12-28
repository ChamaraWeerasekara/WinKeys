import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {launchOrFocus} from './lib/apps.js';
import {DEFAULT_RESOURCES, parseConfig} from './lib/config.js';
import {CursorFollower} from './lib/cursor.js';
import {KeyGrabber} from './lib/keys.js';
import {addResourceIndicator} from './lib/panel.js';
import {WindowActions} from './lib/windows.js';

// Editors often save in several steps, so wait for the file to settle.
const RELOAD_DELAY_MS = 200;

export default class WinkeysExtension extends Extension {
    enable() {
        this._cursor = new CursorFollower();
        this._windows = new WindowActions(this._cursor);
        this._keys = new KeyGrabber();
        this._resources = addResourceIndicator();
        this._resources.apply(DEFAULT_RESOURCES);

        this._file = Gio.File.new_for_path(
            GLib.build_filenamev([GLib.get_user_config_dir(), 'winkeys', 'config.json']));
        this._createConfigIfMissing();

        // Watch before the first read, so an edit made in between is not missed.
        this._monitor = this._file.monitor(Gio.FileMonitorFlags.WATCH_MOVES, null);
        this._monitor.connect('changed', () => this._queueReload());
        this._load();
    }

    disable() {
        if (this._reloadId)
            GLib.source_remove(this._reloadId);
        this._reloadId = 0;

        this._monitor?.cancel();
        this._keys?.destroy();
        this._cursor?.destroy();
        this._resources?.destroy();
        this._monitor = null;
        this._keys = null;
        this._cursor = null;
        this._resources = null;
        this._windows = null;
        this._file = null;
    }

    _createConfigIfMissing() {
        if (this._file.query_exists(null))
            return;

        try {
            GLib.mkdir_with_parents(this._file.get_parent().get_path(), 0o755);
            this.dir.get_child('default-config.json')
                .copy(this._file, Gio.FileCopyFlags.NONE, null, null);
        } catch (error) {
            Main.notifyError('Winkeys could not create its config file', error.message);
        }
    }

    _queueReload() {
        if (this._reloadId)
            GLib.source_remove(this._reloadId);

        this._reloadId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, RELOAD_DELAY_MS, () => {
            this._reloadId = 0;
            this._load();
            return GLib.SOURCE_REMOVE;
        });
    }

    _load() {
        let config;
        try {
            const [, bytes] = this._file.load_contents(null);
            config = parseConfig(new TextDecoder().decode(bytes));
        } catch (error) {
            // Whatever worked before this edit keeps working.
            Main.notifyError('Winkeys could not read its config', error.message);
            return;
        }

        this._keys.releaseAll();
        this._windows.sizes = config.sizes;
        this._resources.apply(config.resources);

        const problems = [...config.problems];
        for (const {accelerator, action} of config.bindings) {
            if (!this._bind(accelerator, action))
                problems.push(`${accelerator}: misspelled, or already used by another shortcut`);
        }

        if (problems.length > 0)
            Main.notifyError('Winkeys: something in your config is not working', problems.join('\n'));
    }

    _bind(accelerator, action) {
        const {NORMAL, OVERVIEW} = Shell.ActionMode;

        switch (action.type) {
        case 'maximize':
            return this._keys.grab(accelerator, NORMAL, () => this._windows.toggleMaximize());
        case 'tile':
            return this._keys.grab(accelerator, NORMAL, () => this._windows.tile(action.side));
        case 'monitor':
            return this._keys.grab(accelerator, NORMAL, () => this._windows.moveToMonitor(action.direction));
        case 'app':
            return this._keys.grab(accelerator, NORMAL | OVERVIEW, () => launchOrFocus(action.id));
        default:
            return false;
        }
    }
}
