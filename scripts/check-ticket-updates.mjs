// Self-check for the ticket "updated" rule. Run: node scripts/check-ticket-updates.mjs
// (Node 22.18+ strips the TypeScript types on import.)
import assert from 'node:assert/strict';
import { findUpdated, parseSeen, toSeen } from '../src/utils/ticketRules.ts';

const t = (id, status) => ({ id, status });

// First run (nothing seen): a fresh ticket is not an update, one support already moved is.
assert.deepEqual(findUpdated([t(1, 'open'), t(2, 'in_progress'), t(3, 'resolved')], {}), [2, 3]);
// After viewing, nothing is flagged.
const seen = toSeen([t(1, 'open'), t(2, 'in_progress'), t(3, 'resolved')]);
assert.deepEqual(findUpdated([t(1, 'open'), t(2, 'in_progress'), t(3, 'resolved')], seen), []);
// A later status change is flagged again, in either direction (reopened too).
assert.deepEqual(findUpdated([t(1, 'resolved'), t(2, 'in_progress'), t(3, 'open')], seen), [1, 3]);
// A ticket raised after the last viewing starts open: not an update.
assert.deepEqual(findUpdated([t(4, 'open')], seen), []);
// Storage round-trip and bad stored values.
assert.deepEqual(parseSeen(JSON.stringify(seen)), seen);
assert.deepEqual(parseSeen(null), {});
assert.deepEqual(parseSeen('not json'), {});
assert.deepEqual(parseSeen('[1,2]'), {});
assert.deepEqual(findUpdated([], {}), []);
console.log('ticket update checks pass');
