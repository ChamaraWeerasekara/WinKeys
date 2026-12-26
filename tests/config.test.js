import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';

import {ACTION_NAMES, DEFAULT_RESOURCES, DEFAULT_SIZES, parseConfig} from '../extension/lib/config.js';

const parse = data => parseConfig(JSON.stringify(data));

test('the default config is valid and uses every action', () => {
    const text = readFileSync(new URL('../extension/default-config.json', import.meta.url), 'utf8');
    const {bindings, problems} = parseConfig(text);
    assert.deepEqual(problems, []);

    const used = Object.values(JSON.parse(text).keys);
    assert.equal(bindings.length, used.length);
    for (const name of ACTION_NAMES)
        assert.ok(used.includes(name), `${name} has no default key`);
});

test('app ids work with and without .desktop', () => {
    const {bindings} = parse({keys: {'<Alt>e': 'app:org.gnome.Nautilus', '<Alt>w': 'app:x.desktop'}});
    assert.deepEqual(bindings.map(b => b.action.id), ['org.gnome.Nautilus.desktop', 'x.desktop']);
});

test('one bad entry is reported and the others still work', () => {
    const {bindings, problems} = parse({
        keys: {'<Alt>d': 'maximise', '<Alt>h': 'tile-left', '<Alt>x': 5, '<Alt>y': 'app:', '<Alt>z': 'toString'},
    });
    assert.deepEqual(bindings.map(b => b.accelerator), ['<Alt>h']);
    assert.equal(problems.length, 4);
    assert.match(problems[0], /<Alt>d.*maximise/);
});

test('bad sizes fall back to the defaults', () => {
    for (const sizes of [[], [0], [1.5], ['half'], 0.5]) {
        const result = parse({sizes, keys: {}});
        assert.deepEqual(result.sizes, DEFAULT_SIZES);
        assert.equal(result.problems.length, 1);
    }
    assert.deepEqual(parse({keys: {}}).problems, []);
});

test('an unusable file throws', () => {
    assert.throws(() => parseConfig('{"keys": {'));
    assert.throws(() => parseConfig('[]'), /keys/);
    assert.throws(() => parseConfig('{}'), /keys/);
    assert.throws(() => parseConfig('null'), /keys/);
});

test('a config without a resources section shows everything', () => {
    const {resources, problems} = parse({keys: {}});
    assert.deepEqual(resources, DEFAULT_RESOURCES);
    assert.deepEqual(problems, []);
});

test('resources can be chosen, or hidden with an empty list', () => {
    assert.deepEqual(parse({keys: {}, resources: {show: ['ram']}}).resources, {show: ['ram'], seconds: 2});
    assert.deepEqual(parse({keys: {}, resources: {show: [], seconds: 5}}).resources, {show: [], seconds: 5});
});

test('mistakes in resources are reported and do not affect the keys', () => {
    const {bindings, resources, problems} = parse({
        keys: {'<Alt>d': 'maximize'}, resources: {show: ['cpu', 'gpu'], seconds: 0},
    });
    assert.equal(bindings.length, 1);
    assert.deepEqual(resources, {show: ['cpu'], seconds: 2});
    assert.equal(problems.length, 2);

    for (const bad of [5, null, [], 'cpu', {show: 'cpu'}, {seconds: 1.5}, {seconds: '2'}]) {
        const result = parse({keys: {}, resources: bad});
        assert.deepEqual(result.resources, DEFAULT_RESOURCES, JSON.stringify(bad));
        assert.equal(result.problems.length, 1, JSON.stringify(bad));
    }
});
