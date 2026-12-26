// Turns the config file text into key bindings, with no GNOME imports, so it
// can be tested with node.

export const DEFAULT_SIZES = [1 / 2, 2 / 3, 1 / 3];

const ACTIONS = {
    'maximize': {type: 'maximize'},
    'tile-left': {type: 'tile', side: 'left'},
    'tile-right': {type: 'tile', side: 'right'},
    'tile-top': {type: 'tile', side: 'top'},
    'tile-bottom': {type: 'tile', side: 'bottom'},
    'monitor-left': {type: 'monitor', direction: 'left'},
    'monitor-right': {type: 'monitor', direction: 'right'},
    'monitor-up': {type: 'monitor', direction: 'up'},
    'monitor-down': {type: 'monitor', direction: 'down'},
};

export const ACTION_NAMES = Object.keys(ACTIONS);

const isObject = value =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

function parseAction(value) {
    if (typeof value !== 'string')
        return null;

    if (Object.hasOwn(ACTIONS, value))
        return ACTIONS[value];

    if (value.startsWith('app:')) {
        const id = value.slice('app:'.length).trim();
        if (id)
            return {type: 'app', id: id.endsWith('.desktop') ? id : `${id}.desktop`};
    }

    return null;
}

function parseSizes(value, problems) {
    if (value === undefined)
        return DEFAULT_SIZES;

    const valid = Array.isArray(value) && value.length > 0 &&
        value.every(n => typeof n === 'number' && n >= 0.1 && n <= 0.9);
    if (valid)
        return value;

    problems.push('"sizes" must be a list of numbers from 0.1 to 0.9. Using the default sizes.');
    return DEFAULT_SIZES;
}

// Throws if the file as a whole is unusable. Mistakes in single entries are
// returned in `problems`, and the remaining keys still work.
export function parseConfig(text) {
    const data = JSON.parse(text);
    if (!isObject(data) || !isObject(data.keys))
        throw new Error('The config needs a "keys" section.');

    const problems = [];
    const sizes = parseSizes(data.sizes, problems);
    const bindings = [];

    for (const [accelerator, value] of Object.entries(data.keys)) {
        const action = parseAction(value);
        if (action)
            bindings.push({accelerator, action});
        else
            problems.push(`${accelerator}: unknown action ${JSON.stringify(value)}`);
    }

    return {sizes, bindings, problems};
}
