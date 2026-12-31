// Self-check for active time and "really watched". Run: node --experimental-strip-types scripts/check-viewing.mjs
import assert from 'node:assert/strict';
import { COMPLETE_AT, IDLE_LIMIT_MS, createActiveTimer, markSeen, noteInteraction, seenPercent } from '../src/utils/viewing.ts';

let t = 0;
const min = 60_000;
const timer = createActiveTimer(() => t);
t += 2 * min; noteInteraction();       // reading: counts
t += 60 * min; noteInteraction();      // left open for an hour: only the idle limit counts
timer.setRunning(false); t += 30 * min; // in the background: nothing
timer.setRunning(true); t += 1 * min;
assert.equal(timer.stop(), 2 * min + IDLE_LIMIT_MS + 1 * min);

// A slow download, then reading: only the reading counts. A file that never opens counts nothing.
const slow = createActiveTimer(() => t);
slow.setRunning(false); t += 1 * min; slow.setRunning(true); t += 2 * min;
assert.equal(slow.stop(), 2 * min);
const broken = createActiveTimer(() => t);
broken.setRunning(false); t += 1 * min; noteInteraction();
assert.equal(broken.stop(), 0);

const play = (map, from, to, total = 600) => markSeen(map, { from, to, total });
// Watching all of it in short steps completes it; so does watching it in two sittings.
let map = null;
for (let s = 0; s < 600; s += 5) map = play(map, s, s + 5);
assert.equal(seenPercent(map), 100);
assert.equal(seenPercent(play(play(null, 0, 300), 300, 560)) >= COMPLETE_AT, true);
// Skipping to the end, or replaying the start, doesn't.
assert.equal(seenPercent(play(play(null, 0, 5), 590, 600)), 3);
assert.equal(seenPercent(play(play(null, 0, 60), 0, 60)), 10);
// Books: pages read, and a one-page book.
const page = (m, n, total) => markSeen(m, { from: n - 1, to: n, total });
assert.equal(seenPercent([1, 2, 3].reduce((m, n) => page(m, n, 3), null)), 100);
assert.equal(seenPercent(page(null, 12, 12)) < 10, true);
assert.equal(seenPercent(page(null, 1, 1)), 100);
// Rubbish in, nothing out.
for (const bad of [{ from: 0, to: 5, total: 0 }, { from: 9, to: 2, total: 10 }, { from: 0, to: NaN, total: 10 }]) assert.equal(seenPercent(markSeen('junk', bad)), 0);

console.log('viewing: ok');
