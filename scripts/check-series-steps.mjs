// Self-check for step videos. Run: node --experimental-strip-types scripts/check-series-steps.mjs
import assert from 'node:assert/strict';
import { groupSeriesSteps, mergeSeriesProgress } from '../src/utils/seriesSteps.ts';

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

// Progress: one row per series, counted over all its clips, opened or not.
{
  const clips = [1, 2, 3].map((n) => ({ uri: `/c/Series Step ${n} - My Family.mp4`, name: `Series Step ${n} - My Family.mp4` }));
  const series = JSON.stringify(clips);
  const row = (n, progressPercent, lastUpdatedAt) => ({
    contentUri: clips[n - 1].uri, contentName: clips[n - 1].name, progressPercent, isCompleted: progressPercent === 100 ? 1 : 0, timeSpentSeconds: 10, lastUpdatedAt, series,
  });
  const book = { contentUri: '/c/Book.pdf', contentName: 'Book.pdf', progressPercent: 40, isCompleted: 0, timeSpentSeconds: 5, lastUpdatedAt: '2027-01-01 10:00:00', series: null };
  const [one, other, ...none] = mergeSeriesProgress([row(1, 100, '2027-01-01 10:00:00'), book, row(2, 50, '2027-01-01 10:00:00')]);
  assert.equal(none.length, 0);
  assert.equal(other, book);
  assert.deepEqual([one.contentName, one.contentUri, one.progressPercent, one.isCompleted, one.timeSpentSeconds], ['My Family.mp4', clips[0].uri, 50, false, 20]);
  assert.deepEqual(one.steps, clips);
  assert.equal(one.startStep, 1); // left in step 2
  assert.equal(mergeSeriesProgress([row(1, 100, 'a')])[0].startStep, 1); // step 1 finished: go on with 2
  assert.equal(mergeSeriesProgress([row(1, 20, 'a'), row(3, 100, 'b')])[0].startStep, 0); // last finished, first not
  assert.equal(mergeSeriesProgress([1, 2, 3].map((n) => row(n, 100, 'a')))[0].isCompleted, true);
}

console.log('series steps ok');
