// Turns the config file text into key bindings, with no GNOME imports, so it
// can be tested with node.

export const DEFAULT_SIZES = [1 / 2, 2 / 3, 1 / 3];
export const DEFAULT_RESOURCES = {show: ['cpu', 'ram', 'network'], seconds: 2};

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

function parseResources(value = {}, problems) {
    if (!isObject(value)) {
        problems.push('"resources" must be a section with "show" and "seconds". Using the defaults.');
        return DEFAULT_RESOURCES;
    }

    let {show, seconds} = {...DEFAULT_RESOURCES, ...value};
    if (Array.isArray(show)) {
        for (const name of show.filter(n => !DEFAULT_RESOURCES.show.includes(n)))
            problems.push(`"resources": cannot show ${JSON.stringify(name)}, only cpu, ram and network`);
        show = show.filter(n => DEFAULT_RESOURCES.show.includes(n));
    } else {
        problems.push('"resources": "show" must be a list. Showing everything.');
        ({show} = DEFAULT_RESOURCES);
    }

    if (!Number.isInteger(seconds) || seconds < 1 || seconds > 60) {
        problems.push('"resources": "seconds" must be a whole number from 1 to 60. Using 2.');
        ({seconds} = DEFAULT_RESOURCES);
    }

    return {show, seconds};
}

// Throws if the file as a whole is unusable. Mistakes in single entries are
// returned in `problems`, and the remaining keys still work.
export function parseConfig(text) {
    const data = JSON.parse(text);
    if (!isObject(data) || !isObject(data.keys))
        throw new Error('The config needs a "keys" section.');

    const problems = [];
    const sizes = parseSizes(data.sizes, problems);
    const resources = parseResources(data.resources, problems);
    const bindings = [];

    for (const [accelerator, value] of Object.entries(data.keys)) {
        const action = parseAction(value);
        if (action)
            bindings.push({accelerator, action});
        else
            problems.push(`${accelerator}: unknown action ${JSON.stringify(value)}`);
    }

    return {sizes, bindings, resources, problems};
}
