// Pure rectangle maths, with no GNOME imports, so it can be tested with node.

// Apps may not land exactly on the size we ask for: terminals snap to whole
// character cells. Edges within this many pixels still count as a match.
export const TOLERANCE = 40;

export const SIDES = ['left', 'right', 'top', 'bottom'];

export function tileRect(area, side, size) {
    const width = Math.round(area.width * size);
    const height = Math.round(area.height * size);

    switch (side) {
    case 'left':
        return {x: area.x, y: area.y, width, height: area.height};
    case 'right':
        return {x: area.x + area.width - width, y: area.y, width, height: area.height};
    case 'top':
        return {x: area.x, y: area.y, width: area.width, height};
    case 'bottom':
        return {x: area.x, y: area.y + area.height - height, width: area.width, height};
    default:
        throw new Error(`Unknown side: ${side}`);
    }
}

function edgeOffsets(a, b) {
    return [
        a.x - b.x,
        a.y - b.y,
        a.x + a.width - (b.x + b.width),
        a.y + a.height - (b.y + b.height),
    ].map(Math.abs);
}

// Work out which tile a window occupies from its position alone. This also
// recognises windows tiled by something else, such as Super+Left.
export function detectTile(frame, area, sizes) {
    let best = null;

    for (const side of SIDES) {
        sizes.forEach((size, sizeIndex) => {
            const offsets = edgeOffsets(frame, tileRect(area, side, size));
            if (Math.max(...offsets) > TOLERANCE)
                return;
            const score = offsets.reduce((sum, n) => sum + n, 0);
            if (!best || score < best.score)
                best = {side, sizeIndex, score};
        });
    }

    return best && {side: best.side, sizeIndex: best.sizeIndex};
}

// True if the window still fills the tile we gave it. It may be larger, since
// some apps refuse to shrink below a minimum size.
export function coversTile(frame, target) {
    return frame.x <= target.x + TOLERANCE &&
        frame.y <= target.y + TOLERANCE &&
        frame.x + frame.width >= target.x + target.width - TOLERANCE &&
        frame.y + frame.height >= target.y + target.height - TOLERANCE;
}

// Place a floating window at the same relative spot on another monitor,
// shrinking it only if it would not fit.
export function moveFloating(frame, from, to) {
    const width = Math.min(frame.width, to.width);
    const height = Math.min(frame.height, to.height);
    const centreX = (frame.x + frame.width / 2 - from.x) / from.width;
    const centreY = (frame.y + frame.height / 2 - from.y) / from.height;
    const clamp = (n, min, max) => Math.max(min, Math.min(n, max));

    return {
        x: clamp(Math.round(to.x + centreX * to.width - width / 2), to.x, to.x + to.width - width),
        y: clamp(Math.round(to.y + centreY * to.height - height / 2), to.y, to.y + to.height - height),
        width,
        height,
    };
}
