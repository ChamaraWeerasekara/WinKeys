import assert from 'node:assert/strict';
import {test} from 'node:test';

import {coversTile, detectTile, moveFloating, tileRect} from '../extension/lib/geometry.js';

const SIZES = [0.5, 0.6667, 0.3333];
const laptop = {x: 0, y: 32, width: 1920, height: 1048};
const external = {x: 1920, y: 0, width: 2560, height: 1440};

test('halves meet exactly and fill the work area', () => {
    const left = tileRect(laptop, 'left', 0.5);
    const right = tileRect(laptop, 'right', 0.5);
    assert.deepEqual(left, {x: 0, y: 32, width: 960, height: 1048});
    assert.deepEqual(right, {x: 960, y: 32, width: 960, height: 1048});

    const top = tileRect(laptop, 'top', 0.5);
    const bottom = tileRect(laptop, 'bottom', 0.5);
    assert.equal(top.y + top.height, bottom.y);
    assert.equal(bottom.y + bottom.height, laptop.y + laptop.height);
});

test('a right tile stays against the right edge at every size', () => {
    for (const size of SIZES) {
        const rect = tileRect(external, 'right', size);
        assert.equal(rect.x + rect.width, external.x + external.width);
    }
});

test('every tile is recognised from its position', () => {
    for (const area of [laptop, external]) {
        for (const side of ['left', 'right', 'top', 'bottom']) {
            SIZES.forEach((size, sizeIndex) => {
                assert.deepEqual(detectTile(tileRect(area, side, size), area, SIZES), {side, sizeIndex});
            });
        }
    }
});

test('a terminal that snapped to character cells is still recognised', () => {
    const frame = {x: 0, y: 32, width: 951, height: 1030};
    assert.deepEqual(detectTile(frame, laptop, SIZES), {side: 'left', sizeIndex: 0});
});

test('a floating window is not mistaken for a tile', () => {
    assert.equal(detectTile({x: 200, y: 150, width: 900, height: 700}, laptop, SIZES), null);
    assert.equal(detectTile(laptop, laptop, SIZES), null);
});

test('a window that refuses to shrink still counts as tiled', () => {
    const target = tileRect(laptop, 'left', 0.3333);
    assert.equal(coversTile({...target, width: 800}, target), true);
    assert.equal(coversTile({...target, x: 400}, target), false);
});

test('floating windows keep their relative place on another monitor', () => {
    const centred = {x: 660, y: 256, width: 600, height: 600};
    const moved = moveFloating(centred, laptop, external);
    assert.deepEqual(moved, {x: 2900, y: 420, width: 600, height: 600});
});

test('floating windows shrink and stay on screen when the monitor is smaller', () => {
    const big = {x: 2000, y: 20, width: 2400, height: 1400};
    const moved = moveFloating(big, external, laptop);
    assert.deepEqual(moved, laptop);
});
