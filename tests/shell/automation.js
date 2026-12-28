// Runs inside a headless GNOME Shell: presses real keys and checks where windows go.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const CONFIG = GLib.build_filenamev([GLib.get_user_config_dir(), 'winkeys', 'config.json']);
const results = [];
let keyboard;
let loads = 0;

export const METRICS = {};
export function init() {}
export function finish() {}

const sleep = ms => new Promise(resolve => {
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        resolve();
        return GLib.SOURCE_REMOVE;
    });
});

async function waitFor(what, condition, ms = 8000) {
    for (let waited = 0; waited < ms; waited += 50) {
        if (condition())
            return;
        await sleep(50);
    }
    const open = global.get_window_actors().map(a => a.meta_window.title);
    throw new Error(`timed out waiting for ${what}; open: [${open.join(', ')}], focused: ${focus()?.title}`);
}

async function press(letter, {shift = false, settle = 700} = {}) {
    const keys = [Clutter.KEY_Alt_L, ...shift ? [Clutter.KEY_Shift_L] : [], Clutter[`KEY_${letter}`]];
    const now = () => GLib.get_monotonic_time();
    for (const key of keys)
        keyboard.notify_keyval(now(), key, Clutter.KeyState.PRESSED);
    for (const key of keys.reverse())
        keyboard.notify_keyval(now(), key, Clutter.KeyState.RELEASED);
    await sleep(settle);
}

const focus = () => global.display.focus_window;
const area = monitor => focus().get_work_area_for_monitor(monitor);
const show = r => `${r.x},${r.y} ${r.width}x${r.height}`;

function expectRect(monitor, [x, y, w, h]) {
    const a = area(monitor);
    const f = focus().get_frame_rect();
    const want = {
        x: Math.round(a.x + a.width * x), y: Math.round(a.y + a.height * y),
        width: Math.round(a.width * w), height: Math.round(a.height * h),
    };
    const off = Math.max(...['x', 'y', 'width', 'height'].map(k => Math.abs(want[k] - f[k])));
    if (off > 2 || focus().get_monitor() !== monitor)
        throw new Error(`wanted ${show(want)} on monitor ${monitor}, got ${show(f)} on ${focus().get_monitor()}`);
}

function expect(ok, message) {
    if (!ok)
        throw new Error(message);
}

async function check(name, body) {
    try {
        await body();
        results.push(`ok   ${name}`);
    } catch (error) {
        results.push(`FAIL ${name}: ${error.message}`);
    }
}

const notices = () => Main.messageTray.getSources()
    .flatMap(s => s.notifications).filter(n => n.title.startsWith('Winkeys'));

async function writeConfig(text) {
    notices().forEach(n => n.destroy());
    const before = loads;
    GLib.file_set_contents(CONFIG, text);
    await waitFor('the config to reload', () => loads > before);
    await sleep(300);
}

// GNOME ignores "on" while an extension is still shutting down, so wait for each change.
async function turn(onOrOff) {
    const manager = Main.extensionManager;
    const on = onOrOff === 'on';
    if (on)
        manager.enableExtension('winkeys@local');
    else
        manager.disableExtension('winkeys@local');
    await waitFor(`the extension to turn ${onOrOff}`, () => manager.lookup('winkeys@local').state === (on ? 1 : 2));
}

const isOpen = () => focus()?.title === 'test.winkeys.Term 1';
let original, start, other, toOther, back;
const third = 1 / 3, two = 2 / 3;

async function setUp() {
    keyboard = global.stage.context.get_backend().get_default_seat()
        .create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
    Main.overview.hide();
    await sleep(1500);

    const extension = Main.extensionManager.lookup('winkeys@local');
    await check('extension loads without errors', () =>
        expect(extension?.state === 1, `state ${extension?.state} ${extension?.error}`));
    await check('two monitors are present', () =>
        expect(global.display.get_n_monitors() === 2, `${global.display.get_n_monitors()}`));
    await check('default config file is created', () =>
        expect(GLib.file_test(CONFIG, GLib.FileTest.EXISTS), 'missing'));

    // Count reloads, so the test waits for the real thing rather than a fixed time.
    const {stateObj} = extension;
    const load = stateObj._load;
    stateObj._load = function () {
        load.call(this);
        loads++;
    };
    original = new TextDecoder().decode(GLib.file_get_contents(CONFIG)[1]);

    await writeConfig(original
        .replace('app:dev.warp.Warp', 'app:test.winkeys.Term')
        .replace('app:brave_brave', 'app:test.winkeys.Web'));

    await check('Alt+S launches an app that is not running', async () => {
        await press('s');
        const began = Date.now();
        await waitFor('the window', isOpen, 15000);
        const opened = global.get_window_actors().map(a => a.meta_window.title);
        results.push(`     (opened after ${Date.now() - began} ms: ${opened.join(', ')})`);
        await sleep(500);
    });

    start = focus().get_monitor();
    other = 1 - start;
    [toOther, back] = start === 0 ? ['l', 'h'] : ['h', 'l'];
}

async function apps() {
    await check('Alt+A launches the other app', async () => {
        await press('a');
        await waitFor('two windows', () => focus()?.title?.startsWith('test.winkeys.Web') &&
            Shell.AppSystem.get_default().lookup_app('test.winkeys.Web.desktop').get_n_windows() === 2);
        await sleep(500);
    });
    await check('Alt+S focuses the running app without a second launch', async () => {
        await press('s');
        expect(focus().title === 'test.winkeys.Term 1', focus().title);
        expect(Shell.AppSystem.get_default().lookup_app('test.winkeys.Term.desktop').get_n_windows() === 1, 'launched again');
    });
    await check('Alt+A pressed again goes to the next window, and back round', async () => {
        const seen = [];
        for (let i = 0; i < 3; i++) {
            await press('a');
            seen.push(focus().title);
        }
        expect(seen[0] !== seen[1] && seen[0] === seen[2], seen.join(' | '));
    });
    await check('Alt+S restores a minimized window', async () => {
        await press('s');
        focus().minimize();
        await sleep(500);
        await press('s');
        expect(focus()?.title === 'test.winkeys.Term 1' && !focus().minimized, `${focus()?.title}`);
    });
}

async function tiling() {
    await check('Alt+H cycles left 1/2, 2/3, 1/3, 1/2', async () => {
        for (const size of [0.5, two, third, 0.5]) {
            await press('h');
            expectRect(start, [0, 0, size, 1]);
        }
    });
    await check('Alt+L cycles right 1/2, 2/3, 1/3', async () => {
        for (const size of [0.5, two, third]) {
            await press('l');
            expectRect(start, [1 - size, 0, size, 1]);
        }
    });
    await check('Alt+K and Alt+J tile top and bottom', async () => {
        await press('k');
        expectRect(start, [0, 0, 1, 0.5]);
        await press('j');
        expectRect(start, [0, 0.5, 1, 0.5]);
    });
    await check('fast repeated presses still cycle', async () => {
        await press('h');
        await press('h', {settle: 40});
        await press('h');
        expectRect(start, [0, 0, third, 1]);
    });
    await check('Alt+D maximizes, then restores the tile', async () => {
        await press('h');
        const before = show(focus().get_frame_rect());
        await press('d');
        expect(focus().is_maximized(), 'not maximized');
        await press('d');
        expect(!focus().is_maximized() && show(focus().get_frame_rect()) === before,
            `${before} became ${show(focus().get_frame_rect())}`);
    });
    await check('tiling a maximized window works', async () => {
        await press('d');
        await press('l');
        expectRect(start, [0.5, 0, 0.5, 1]);
    });
}

async function monitors() {
    await check('a tile keeps its layout on the other monitor and back', async () => {
        await press('h');
        await press('h');
        await press(toOther, {shift: true});
        expectRect(other, [0, 0, two, 1]);
        await press(back, {shift: true});
        expectRect(start, [0, 0, two, 1]);
    });
    await check('a maximized window stays maximized on the other monitor', async () => {
        await press('d');
        await press(toOther, {shift: true});
        expect(focus().is_maximized() && focus().get_monitor() === other, `monitor ${focus().get_monitor()}`);
        expectRect(other, [0, 0, 1, 1]);
        await press(back, {shift: true});
        expectRect(start, [0, 0, 1, 1]);
        await press('d');
    });
    await check('a floating window keeps its size on the other monitor', async () => {
        const a = area(start);
        focus().move_resize_frame(true, a.x + 100, a.y + 80, 600, 400);
        await sleep(500);
        await press(toOther, {shift: true});
        const f = focus().get_frame_rect();
        expect(focus().get_monitor() === other && f.width === 600 && f.height === 400, show(f));
        await press(back, {shift: true});
    });
    await check('no monitor in that direction: nothing happens', async () => {
        const before = show(focus().get_frame_rect());
        await press(back, {shift: true});
        await press('k', {shift: true});
        expect(show(focus().get_frame_rect()) === before, 'the window moved');
    });
    await check('Super+Left tiles by Ubuntu are recognised', async () => {
        const a = area(start);
        focus().move_resize_frame(true, a.x, a.y, a.width / 2, a.height);
        await sleep(500);
        await press(toOther, {shift: true});
        expectRect(other, [0, 0, 0.5, 1]);
        await press(back, {shift: true});
    });
}

async function config() {
    await check('no complaints with a valid config', () =>
        expect(notices().length === 0, notices().map(n => n.body).join()));
    await check('a broken file shows a notice and keeps the old keys', async () => {
        await writeConfig('{ "keys": ');
        expect(notices().length === 1, `${notices().length} notices`);
        await press('d');
        expect(focus().is_maximized(), 'Alt+D stopped working');
        await press('d');
    });
    await check('bad keys are listed, good keys work, removed keys stop', async () => {
        await writeConfig(JSON.stringify({keys: {
            '<Alt>m': 'maximize', '<Alt>Tab': 'tile-left', '<Alt>nonsense': 'tile-left', '<Alt>b': 'fly',
        }}));
        const body = notices()[0]?.body ?? '';
        for (const word of ['<Alt>Tab', '<Alt>nonsense', 'fly'])
            expect(body.includes(word), `${word} missing from: ${body}`);
        expect(!body.includes('<Alt>m'), body);
        await press('d');
        expect(!focus().is_maximized(), 'the removed Alt+D still works');
        await press('m');
        expect(focus().is_maximized(), 'the new Alt+M does not work');
        await press('m');
    });
    await check('an app that is not installed shows a notice', async () => {
        await writeConfig(JSON.stringify({keys: {'<Alt>s': 'app:not.there'}}));
        await press('s');
        expect(notices().some(n => n.body.includes('not.there')), 'no notice');
    });
    await check('turning the extension off releases its keys, and on restores them', async () => {
        await writeConfig(original);
        await turn('off');
        await press('d');
        expect(!focus().is_maximized(), 'Alt+D still works while off');
        await turn('on');
        await press('d');
        expect(focus().is_maximized(), 'Alt+D does not work after turning on');
    });
}

const cursor = () => global.get_pointer().slice(0, 2);
const middle = r => [r.x + r.width / 2, r.y + r.height / 2];
let mouse;

async function moveMouse(x, y) {
    mouse.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
    await sleep(200);
    expectCursor([x, y]);
}

function expectCursor([x, y]) {
    const [cx, cy] = cursor();
    expect(Math.abs(cx - x) <= 2 && Math.abs(cy - y) <= 2, `wanted the cursor at ${x},${y}, got ${cx},${cy}`);
}

function expectCursorOn(title, monitor) {
    expect(focus()?.title.startsWith(title), `focused: ${focus()?.title}`);
    expect(focus().get_monitor() === monitor, `the window is on monitor ${focus().get_monitor()}`);
    expectCursor(middle(focus().get_frame_rect()));
    expect(global.display.get_current_monitor() === monitor, `cursor on monitor ${global.display.get_current_monitor()}`);
}

// Web has two windows. Term, which is already open, has one.
async function openWeb() {
    await press('a');
    await waitFor('two windows', () => focus()?.title?.startsWith('test.winkeys.Web') &&
        Shell.AppSystem.get_default().lookup_app('test.winkeys.Web.desktop').get_n_windows() === 2);
    await sleep(500);
    return focus();
}

function addMouse() {
    mouse = global.stage.context.get_backend().get_default_seat()
        .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
}

// The cursor goes along when the keyboard switches or moves windows.
async function cursorFollows() {
    addMouse();
    const term = focus();
    let web;

    await check('the cursor goes to a window that just opened', async () => {
        expectCursorOn('test.winkeys.Term', start);
        web = await openWeb();
        expectCursorOn('test.winkeys.Web', web.get_monitor());
    });
    await check('it follows focus between side by side windows on one monitor', async () => {
        if (web.get_monitor() !== start)
            await press(back, {shift: true});
        await press('l');
        await press('s');
        await press('h');
        for (const [window, key] of [[web, 'Tab'], [term, 's'], [web, 'Tab']]) {
            await press(key);
            expect(focus() === window, `focused: ${focus()?.title}`);
            expectCursorOn(window.title, start);
        }
    });
    await check('it follows focus between maximized windows on one monitor', async () => {
        await press('d');
        await press('s');
        await press('d');
        const a = area(start);
        await moveMouse(a.x + 50, a.y + 50);
        await press('Tab');
        expect(focus() === web, `focused: ${focus()?.title}`);
        expectCursorOn(web.title, start);
        await press('d');
        await press('s');
        await press('d');
    });
    await check('it goes with a window to the other monitor and back', async () => {
        for (const change of [null, 'd', 'float']) {
            if (change === 'd')
                await press('d');
            if (change === 'float') {
                await press('d');
                const a = area(start);
                focus().move_resize_frame(true, a.x + 100, a.y + 80, 600, 400);
                await sleep(500);
            }
            await press(toOther, {shift: true});
            expectCursorOn(term.title, other);
            await press(back, {shift: true});
            expectCursorOn(term.title, start);
        }
    });
    await check('it follows focus between monitors', async () => {
        await press(toOther, {shift: true});
        for (const [window, key, monitor] of [[web, 'Tab', start], [term, 's', other], [web, 'Tab', start]]) {
            await press(key);
            expect(focus() === window, `focused: ${focus()?.title}`);
            expectCursorOn(window.title, monitor);
        }
    });
}

// The cursor stays put when the mouse is in use.
async function mouseUse() {
    addMouse();
    const term = focus();
    // Term on one monitor and Web on the other, so neither covers the other.
    await openWeb();
    await press('s');
    await press(toOther, {shift: true});
    await press('Tab');

    await check('clicking a window focuses it and leaves the cursor there', async () => {
        expect(focus().get_monitor() === start && term.get_monitor() === other,
            `Web is on monitor ${focus().get_monitor()}, Term on ${term.get_monitor()}`);
        const f = term.get_frame_rect();
        const spot = [f.x + 60, f.y + f.height - 60];
        await moveMouse(...spot);
        for (const state of [Clutter.ButtonState.PRESSED, Clutter.ButtonState.RELEASED]) {
            mouse.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, state);
            await sleep(60);
        }
        await sleep(400);
        expect(focus() === term, `focused: ${focus()?.title}`);
        expectCursor(spot);
    });
    await check('it follows when a window closes by itself, unless the mouse was used', async () => {
        const app = Shell.AppSystem.get_default().lookup_app('test.winkeys.Web.desktop');
        for (const mouseUsed of [false, true]) {
            await press('a');
            const closing = focus();
            expect(closing.title.startsWith('test.winkeys.Web'), `focused: ${closing.title}`);
            const spot = middle(closing.get_frame_rect()).map(n => n + 30);
            if (mouseUsed)
                await moveMouse(...spot);
            const left = app.get_n_windows() - 1;
            closing.delete(global.get_current_time());
            await waitFor('the window to close', () => app.get_n_windows() === left && focus() && focus() !== closing);
            await sleep(500);
            if (mouseUsed)
                expectCursor(spot);
            else
                expectCursorOn('test.winkeys', focus().get_monitor());
        }
        // Bring Web back for the next checks.
        await openWeb();
        await press('s');
    });
    await check('opening and closing the overview leaves it alone', async () => {
        const a = area(start);
        const spot = [a.x + 40, a.y + a.height - 40];
        await moveMouse(...spot);
        for (const action of ['show', 'hide']) {
            // A key press first, so this is not skipped as mouse use.
            await press('F9');
            Main.overview[action]();
            await sleep(900);
        }
        expect(focus() === term, `focused: ${focus()?.title}`);
        expectCursor(spot);
    });
    await check('turning the extension off stops it, and on brings it back', async () => {
        await turn('off');
        const before = cursor();
        await press('Tab');
        expect(focus() !== term, 'Alt+Tab did not switch');
        expectCursor(before);
        await turn('on');
        await press('Tab');
        expectCursorOn(term.title, other);
    });
}

const indicator = () => Main.panel.statusArea.winkeys;

// Every piece of text visible in the top bar item, in order.
function labels(actor = indicator()) {
    if (!actor.visible)
        return [];
    return actor instanceof St.Label ? [actor.text] : actor.get_children().flatMap(labels);
}

const reading = name => parseInt(labels()[labels().indexOf(name) + 1]);

function screenshot(name) {
    const folder = GLib.getenv('WINKEYS_SHOTS');
    if (!folder)
        return Promise.resolve();
    const stream = Gio.File.new_for_path(`${folder}/${name}.png`).replace(null, false, 0, null);
    return new Shell.Screenshot().screenshot_area(1920 - 900, 0, 900, 40, stream).then(() => stream.close(null));
}

async function resources() {
    let quietWidth;
    await check('CPU, RAM and network show up in the top bar', async () => {
        await waitFor('the first numbers', () => labels()[1]?.endsWith('%'));
        const [cpu, , ram, ramValue, down, downValue, up, upValue] = labels();
        expect([cpu, ram, down, up].join() === 'CPU,RAM,↓,↑', labels().join(' '));
        expect(/^\d+%$/.test(ramValue) && [downValue, upValue].every(v => /^[\d.]+ [KMG]B\/s$/.test(v)), labels().join(' '));
        results.push(`     (${labels().join(' ')})`);
        quietWidth = indicator().width;
        await screenshot('quiet');
    });
    await check('RAM matches what "free" reports', () => {
        const [, out] = GLib.spawn_command_line_sync('free -k');
        const [total, , , , , available] = new TextDecoder().decode(out).match(/Mem:(.*)/)[1].trim().split(/\s+/).map(Number);
        const wanted = 100 * (1 - available / total);
        expect(Math.abs(reading('RAM') - wanted) <= 3, `${reading('RAM')} but free says ${wanted}`);
    });
    await check('CPU rises under load, turns orange, and the bar does not move', async () => {
        // Lowest priority and time limited, so the desktop stays usable meanwhile.
        const jobs = Array.from({length: GLib.get_num_processors()}, () => Gio.Subprocess.new(
            ['timeout', '9', 'nice', '-n', '19', 'sh', '-c', 'while :; do :; done'], Gio.SubprocessFlags.NONE));
        try {
            await waitFor('CPU at 90% or more', () => reading('CPU') >= 90);
            await sleep(300);
            const value = indicator().get_first_child().get_first_child().get_last_child();
            const {red, green, blue} = value.get_theme_node().get_foreground_color();
            expect(`${red},${green},${blue}` === '232,89,12', `colour ${red},${green},${blue}`);
            expect(indicator().width === quietWidth, `width ${quietWidth} became ${indicator().width}`);
            await screenshot('busy');
        } finally {
            jobs.forEach(job => job.send_signal(15));
        }
        await waitFor('CPU to calm down', () => reading('CPU') < 90);
    });
    await check('the widest numbers fit', async () => {
        const values = indicator().get_first_child().get_children().map(box => box.get_last_child());
        for (const [percent, rate] of [['100%', '99.9 MB/s'], ['88%', '888 KB/s']]) {
            values.forEach((value, i) => (value.text = i < 2 ? percent : rate));
            await sleep(100);
            for (const value of values)
                expect(!value.clutter_text.get_layout().is_ellipsized(), `${value.text} is cut off`);
            await screenshot(`wide-${percent.length}`);
        }
    });
    await check('clicking it opens Resources', async () => {
        const pointer = global.stage.context.get_backend().get_default_seat()
            .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
        const [x, y] = indicator().get_transformed_position();
        const now = () => GLib.get_monotonic_time();
        pointer.notify_absolute_motion(now(), x + indicator().width / 2, y + indicator().height / 2);
        await sleep(300);
        pointer.notify_button(now(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.PRESSED);
        await sleep(60);
        pointer.notify_button(now(), Clutter.BUTTON_PRIMARY, Clutter.ButtonState.RELEASED);
        await waitFor('Resources', () => focus()?.title === 'net.nokyan.Resources 1', 15000);
    });
    await check('the config chooses what is shown', async () => {
        await writeConfig(JSON.stringify({keys: {'<Alt>d': 'maximize'}, resources: {show: ['ram'], seconds: 1}}));
        expect(labels().length === 2 && labels()[0] === 'RAM', labels().join(' '));
        await writeConfig(JSON.stringify({keys: {'<Alt>d': 'maximize'}, resources: {show: []}}));
        expect(!indicator().visible, 'still visible');
    });
    await check('a mistake in resources shows a notice and the keys still work', async () => {
        await writeConfig(JSON.stringify({keys: {'<Alt>d': 'maximize'}, resources: {show: ['cpu', 'gpu']}}));
        expect(notices()[0]?.body.includes('gpu'), 'no notice');
        expect(labels()[0] === 'CPU' && labels().length === 2, labels().join(' '));
        await press('d');
        expect(focus().is_maximized(), 'Alt+D stopped working');
    });
    await check('turning the extension off removes it, and on brings it back', async () => {
        await turn('off');
        expect(!indicator(), 'still in the top bar');
        await turn('on');
        expect(indicator()?.visible, 'did not come back');
    });
}

export async function run() {
    try {
        await setUp();
        await {apps, tiling, monitors, cursor: cursorFollows, mouse: mouseUse, config, resources}[GLib.getenv('WINKEYS_PART')]();
    } catch (error) {
        results.push(`FAIL the test stopped early: ${error.message}`);
    }
    GLib.file_set_contents(GLib.getenv('WINKEYS_RESULTS'), `${results.join('\n')}\n`);
    global.context.terminate();
}
