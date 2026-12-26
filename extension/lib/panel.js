import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';

import {launchOrFocus} from './apps.js';
import {cpuPercent, formatRate, networkRate, parseCpu, parseNetwork, ramPercent} from './stats.js';

const DETAILS_APP = 'net.nokyan.Resources.desktop';
const HIGH_PERCENT = 90;

const read = path => new TextDecoder().decode(GLib.file_get_contents(path)[1]);

// Only real hardware has a device entry. Leaving out VPNs and other virtual
// interfaces stops their traffic from being counted twice.
const isHardware = name =>
    GLib.file_test(`/sys/class/net/${name}/device`, GLib.FileTest.EXISTS);

function takeSample() {
    return {
        time: GLib.get_monotonic_time() / 1e6,
        cpu: parseCpu(read('/proc/stat')),
        ram: ramPercent(read('/proc/meminfo')),
        network: parseNetwork(read('/proc/net/dev'), isHardware),
    };
}

// The CPU, RAM and network readings in the top bar.
export const ResourceIndicator = GObject.registerClass(
class WinkeysResourceIndicator extends PanelMenu.Button {
    _init() {
        super._init(0.5, 'Winkeys resources', true);

        const row = new St.BoxLayout({style_class: 'winkeys-resources'});
        this.add_child(row);

        this._cpu = this._addReading(row, 'CPU', 'winkeys-percent');
        this._ram = this._addReading(row, 'RAM', 'winkeys-percent');
        this._down = this._addReading(row, '↓', 'winkeys-rate');
        this._up = this._addReading(row, '↑', 'winkeys-rate');

        const click = new Clutter.ClickGesture();
        click.connect('recognize', () => launchOrFocus(DETAILS_APP));
        this.add_action(click);

        this.connect('destroy', () => this._stop());
    }

    apply({show, seconds}) {
        this._cpu.box.visible = show.includes('cpu');
        this._ram.box.visible = show.includes('ram');
        this._down.box.visible = show.includes('network');
        this._up.box.visible = show.includes('network');
        this.visible = show.length > 0;

        this._stop();
        if (!this.visible)
            return;

        this._last ??= takeSample();
        this._timerId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, seconds, () => {
            this._update();
            return GLib.SOURCE_CONTINUE;
        });
    }

    _addReading(row, name, valueClass) {
        const box = new St.BoxLayout({style_class: 'winkeys-reading'});
        const value = new St.Label({
            text: '–', style_class: valueClass, y_align: Clutter.ActorAlign.CENTER,
        });
        box.add_child(new St.Label({text: name, y_align: Clutter.ActorAlign.CENTER}));
        box.add_child(value);
        row.add_child(box);
        return {box, value};
    }

    _update() {
        const now = takeSample();
        const rate = networkRate(this._last.network, now.network, now.time - this._last.time);

        this._showPercent(this._cpu, cpuPercent(this._last.cpu, now.cpu));
        this._showPercent(this._ram, now.ram);
        this._down.value.text = formatRate(rate.down);
        this._up.value.text = formatRate(rate.up);
        this._last = now;
    }

    _showPercent({box, value}, percent) {
        value.text = `${Math.round(percent)}%`;
        if (percent >= HIGH_PERCENT)
            box.add_style_class_name('winkeys-high');
        else
            box.remove_style_class_name('winkeys-high');
    }

    _stop() {
        if (this._timerId)
            GLib.source_remove(this._timerId);
        this._timerId = 0;
    }
});

export function addResourceIndicator() {
    const indicator = new ResourceIndicator();
    Main.panel.addToStatusArea('winkeys', indicator, 0, 'right');
    return indicator;
}
