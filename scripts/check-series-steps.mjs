// Self-check for step videos. Run: node --experimental-strip-types scripts/check-series-steps.mjs
import assert from 'node:assert/strict';
import { groupSeriesSteps } from '../src/utils/seriesSteps.ts';

const f = (name) => ({ name, uri: `/x/${name}` });
const run = (...names) => groupSeriesSteps(names.map(f));
const steps = (e) => e.steps?.map((s) => s.name);

// One entry, steps in number order, named after the chapter; opens the lowest step.
let [e, ...rest] = run('Series Step 10 - My Family.mp4', 'Series Step 2 - My Family.mp4', 'Series Step 4 - My Family.mp4');
assert.equal(rest.length, 0);
assert.equal(e.name, 'My Family.mp4');
assert.equal(e.uri, '/x/Series Step 2 - My Family.mp4');
assert.deepEqual(steps(e), ['Series Step 2 - My Family.mp4', 'Series Step 4 - My Family.mp4', 'Series Step 10 - My Family.mp4']);

// Capitals, spaces, dash style and extension are ignored.
assert.equal(run('series  step 1 – my family.mp4', 'Series Step 2 -  My  Family.MKV').length, 1);

// Two series in one folder stay apart; other files keep their place.
assert.deepEqual(run('Notes.pdf', 'Series Step 1 - A.mp4', 'Series Step 1 - B.mp4', 'Series Step 2 - A.mp4', 'Series Step 2 - B.mp4').map((x) => x.name),
  ['Notes.pdf', 'A.mp4', 'B.mp4']);

// The chapter name is kept whole.
assert.equal(run('Series Step 1 - My Family - Snippet.mp4', 'Series Step 2 - My Family - Snippet.mp4')[0].name, 'My Family - Snippet.mp4');

// Not a series: a lone step, other prefixes, other file types, folders.
for (const names of [['Series Step 1 - A.mp4'], ['Step 1 - A.mp4', 'Step 2 - A.mp4'], ['Series Step 1 - A.pdf', 'Series Step 2 - A.pdf'], ['My Series Step 1 - A.mp4', 'My Series Step 2 - A.mp4']]) {
  assert.deepEqual(run(...names), names.map(f));
}
const dirs = ['Series Step 1 - A.mp4', 'Series Step 2 - A.mp4'].map((n) => ({ ...f(n), isDirectory: true }));
assert.deepEqual(groupSeriesSteps(dirs), dirs);
console.log('series steps ok');
