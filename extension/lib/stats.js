// Turns Linux's own counters into numbers to show, with no GNOME imports, so
// it can be tested with node.

const clamp = (n, min, max) => Math.max(min, Math.min(n, max));

// From /proc/stat: time spent working and in total, since the computer started.
export function parseCpu(text) {
    const [user, nice, system, idle, ioWait, irq, softIrq, steal] =
        text.match(/^cpu\s+(.+)$/m)[1].split(/\s+/).map(Number);
    const busy = user + nice + system + irq + softIrq + steal;
    return {busy, total: busy + idle + ioWait};
}

export function cpuPercent(before, now) {
    const total = now.total - before.total;
    return total > 0 ? clamp(100 * (now.busy - before.busy) / total, 0, 100) : 0;
}

// From /proc/meminfo. "Available" already leaves out memory that Linux only
// borrows for caching and gives back when an app needs it.
export function ramPercent(text) {
    const read = name => Number(text.match(new RegExp(`^${name}:\\s+(\\d+)`, 'm'))[1]);
    return clamp(100 * (1 - read('MemAvailable') / read('MemTotal')), 0, 100);
}

// From /proc/net/dev: bytes so far for each interface that `include` accepts.
export function parseNetwork(text, include) {
    const totals = new Map();
    for (const line of text.split('\n')) {
        const match = line.match(/^\s*([^\s:]+):\s*(.+)$/);
        if (!match || !include(match[1]))
            continue;
        const fields = match[2].trim().split(/\s+/).map(Number);
        totals.set(match[1], {down: fields[0], up: fields[8]});
    }
    return totals;
}

// Bytes per second. Compared per interface, so plugging one in or restarting
// one, which resets its counter, does not show up as a false spike.
export function networkRate(before, now, seconds) {
    const rate = {down: 0, up: 0};
    if (seconds <= 0)
        return rate;

    for (const [name, totals] of now) {
        const last = before.get(name);
        if (!last)
            continue;
        rate.down += Math.max(0, totals.down - last.down) / seconds;
        rate.up += Math.max(0, totals.up - last.up) / seconds;
    }
    return rate;
}

export function formatRate(bytesPerSecond) {
    let value = bytesPerSecond / 1000;
    for (const unit of ['KB/s', 'MB/s', 'GB/s']) {
        if (value < 999.5 || unit === 'GB/s') {
            const decimals = unit !== 'KB/s' && value < 99.95 ? 1 : 0;
            return `${value.toFixed(decimals)} ${unit}`;
        }
        value /= 1000;
    }
    return '';
}
