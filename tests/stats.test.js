import assert from 'node:assert/strict';
import {test} from 'node:test';

import {cpuPercent, formatRate, networkRate, parseCpu, parseNetwork, ramPercent} from '../extension/lib/stats.js';

const netDev = (wifiDown, wifiUp) => `Inter-|   Receive                                                |  Transmit
 face |bytes    packets errs drop fifo frame compressed multicast|bytes    packets errs drop fifo colls carrier compressed
    lo:  762271    6006    0    0    0     0          0         0   762271    6006    0    0    0     0       0          0
wlp1s0: ${wifiDown}  654783    0    0    0     0          0         0 ${wifiUp}  305697    0    0    0     0       0          0
  tun0:  500000     100    0    0    0     0          0         0   400000     100    0    0    0     0       0          0
`;
const hardware = name => name.startsWith('wl') || name.startsWith('en');

test('CPU is the busy share of the time between two samples', () => {
    const before = parseCpu('cpu  100 0 100 700 100 0 0 0 0 0\ncpu0 1 1 1 1 1 1 1 1 1 1\n');
    const now = parseCpu('cpu  150 10 130 860 140 5 5 0 0 0\ncpu0 1 1 1 1 1 1 1 1 1 1\n');
    assert.deepEqual(before, {busy: 200, total: 1000});
    assert.equal(Math.round(cpuPercent(before, now)), 33);
});

test('CPU stays between 0 and 100 when counters stand still or go back', () => {
    const sample = {busy: 200, total: 1000};
    assert.equal(cpuPercent(sample, sample), 0);
    assert.equal(cpuPercent(sample, {busy: 150, total: 1100}), 0);
    assert.equal(cpuPercent(sample, {busy: 400, total: 1100}), 100);
});

test('RAM leaves out memory used for caching', () => {
    const text = 'MemTotal:       16000 kB\nMemFree:         1000 kB\nMemAvailable:   12000 kB\nCached: 11000 kB\n';
    assert.equal(ramPercent(text), 25);
});

test('network counts hardware only, not loopback or VPN', () => {
    const totals = parseNetwork(netDev(5000, 3000), hardware);
    assert.deepEqual([...totals], [['wlp1s0', {down: 5000, up: 3000}]]);
});

test('network speed is per second', () => {
    const before = parseNetwork(netDev(5000, 3000), hardware);
    const now = parseNetwork(netDev(2405000, 173000), hardware);
    assert.deepEqual(networkRate(before, now, 2), {down: 1200000, up: 85000});
    assert.deepEqual(networkRate(before, now, 0), {down: 0, up: 0});
});

test('disconnecting, reconnecting and waking from sleep cause no false spikes', () => {
    const none = parseNetwork(netDev(5000, 3000), () => false);
    const wifi = parseNetwork(netDev(9e9, 9e9), hardware);
    const reset = parseNetwork(netDev(10, 10), hardware);
    const zero = {down: 0, up: 0};
    assert.deepEqual(networkRate(wifi, none, 2), zero);
    assert.deepEqual(networkRate(none, wifi, 2), zero);
    assert.deepEqual(networkRate(wifi, reset, 2), zero);
});

test('speeds are short and readable', () => {
    const cases = [[0, '0 KB/s'], [499, '0 KB/s'], [85000, '85 KB/s'], [999499, '999 KB/s'], [999500, '1.0 MB/s'],
        [1200000, '1.2 MB/s'], [99940000, '99.9 MB/s'], [99960000, '100 MB/s'], [999.6e6, '1.0 GB/s'], [1.25e9, '1.3 GB/s']];
    for (const [bytes, text] of cases)
        assert.equal(formatRate(bytes), text);
});
