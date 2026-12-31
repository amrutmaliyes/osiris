// Self-check for how the Progress tab groups items by folder.
// Run: node --experimental-strip-types scripts/check-progress-grouping.mjs
import assert from 'node:assert/strict';
import { getContentSyncPath as syncPath, getTopFolderUnderContentRoot as group, mergeContentRows, paperUri } from '../src/utils/contentFolder.ts';

const root = 'content://com.android.externalstorage.documents/tree/primary%3APowerBraveTest';
const doc = (p) => `content://com.android.externalstorage.documents/tree/primary%3APowerBraveTest/document/primary%3A${encodeURIComponent(`PowerBraveTest/${p}`)}`;
const online = (folder, p) => `http://iactiveapi.lattech.in/api/v2/online-video/stream?path=${encodeURIComponent(p)}&folder=${folder}`;

// Offline, inside a tab folder: the tab folder is skipped, the board/class is the group.
assert.equal(group(doc('content/CBSE/Class 1/CH_1/video.mp4'), root), 'CBSE');
assert.equal(group(doc('Core Skills/Robotics/intro.mp4'), root), 'Robotics');
assert.equal(group(doc('DigitalLibrary/Reference/Atlas.pdf'), root), 'Reference');
// Older devices: boards directly under the picked folder.
assert.equal(group(doc('CBSE/Class 1/video.mp4'), root), 'CBSE');
// Online items group with their offline twins.
assert.equal(group(online('content', 'CBSE/Class 1/CH_1/video.mp4'), root), 'CBSE');
assert.equal(group(online('skills', 'Robotics/intro.mp4'), root), 'Robotics');
assert.equal(group(online('content', 'Class 1/a b+c.mp4'), null), 'Class 1');
// Loose files and unknown locations.
assert.equal(group(doc('content/loose.pdf'), root), 'Other');
assert.equal(group(doc('loose.pdf'), root), 'Other');
assert.equal(group('file:///somewhere/else.mp4', root), 'Other');
assert.equal(group(doc('CBSE/x.mp4'), null), 'Other');

// Sync paths: offline and online copies agree, and nothing outside the library leaks its location.
const lesson = 'CBSE ENGLISH/Class 6/SCIENCE/Biology/CH_10, Living/part 2.mp4';
assert.equal(syncPath(doc(`content/${lesson}`), root, 'part 2.mp4'), `content/${lesson}`);
assert.equal(syncPath(doc(`Explore/${lesson}`), root, 'part 2.mp4'), `content/${lesson}`);
assert.equal(syncPath(doc(lesson), root, 'part 2.mp4'), `content/${lesson}`);
assert.equal(syncPath(online('content', lesson), null, 'part 2.mp4'), `content/${lesson}`);
assert.equal(syncPath(online('skills', 'Robotics/intro.mp4'), root, 'intro.mp4'), 'skills/Robotics/intro.mp4');
assert.equal(syncPath('file:///data/user/0/secret/x.mp4', root, 'a/x.mp4'), 'other/a-x.mp4');

// Both copies of one lesson become one entry; the cursor filters, but totals keep every row.
const row = (uri, o) => ({ uri, name: 'part 2.mp4', type: 'video', progressPercent: 10, isCompleted: 0, lastPosition: 5, totalUnits: 60, secondsSpent: 30, completedAt: null, updatedAt: '2026-12-01 10:00:00', personId: null, ...o });
const rows = [
  row(doc(`content/${lesson}`), { progressPercent: 100, isCompleted: 1, completedAt: '2026-12-01T10:00:00.000Z' }),
  row(online('content', lesson), { lastPosition: 42, secondsSpent: 12, updatedAt: '2026-12-02 09:00:00' }),
  row(online('content', 'CBSE/Class 1/old.mp4'), { updatedAt: '2026-11-01 09:00:00' }),
];
const [merged, ...more] = mergeContentRows(rows, root, '2026-12-02 09:00:00');
assert.equal(more.length, 0);
assert.deepEqual(
  [merged.progressPercent, merged.isCompleted, merged.lastPosition, merged.secondsSpent, merged.completedAt],
  [100, 1, 42, 42, '2026-12-01T10:00:00.000Z']
);
assert.deepEqual(mergeContentRows(rows, root, null).map((r) => r.updatedAt), ['2026-11-01 09:00:00', '2026-12-02 09:00:00']);

// People on the same device are kept apart.
assert.equal(mergeContentRows([rows[0], { ...rows[1], personId: 7 }, { ...rows[1], personId: 7 }], root, null).length, 2);

// Assessment papers have a place in the library too, whatever their title contains.
const paper = paperUri(12, 'Unit 1/2 Test', ['CBSE', 'CLASS 6', undefined, 'SCIENCE']);
assert.equal(syncPath(paper, root, 'x'), 'assessments/CBSE/CLASS 6/SCIENCE/Unit 1-2 Test #12');
assert.equal(group(paper, root), 'CBSE');

console.log('progress grouping: ok');
