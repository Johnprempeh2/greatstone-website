import test from 'node:test';
import assert from 'node:assert/strict';
import { assessRuns, watchInsightsRefresh } from './insights-refresh-watch.mjs';

const now = new Date('2026-12-10T09:00:00Z');
const ago = (h) => new Date(now - h * 3_600_000).toISOString();
const done = (id, h, conclusion = 'success') => ({ databaseId: id, status: 'completed', conclusion, createdAt: ago(h + 0.1), updatedAt: ago(h) });
const queued = (id, h) => ({ databaseId: id, status: 'queued', conclusion: '', createdAt: ago(h), updatedAt: ago(h) });

/** A check with fake gh, GSAM and state file; returns the comments posted. */
function harness(runs) {
  const comments = [];
  let state = {};
  const check = (at = now) => watchInsightsRefresh({
    listRuns: async () => runs,
    postComment: async (body) => { comments.push(body); },
    readState: async () => state,
    writeState: async (next) => { state = next; },
    now: at,
  });
  return { comments, check, setRuns: (next) => { runs = next; } };
}

test('a fresh success gives no alert', async () => {
  const { comments, check } = harness([done(3, 2), done(2, 26.5)]);
  assert.deepEqual((await check()).problems, []);
  assert.equal(comments.length, 0);
});

test('a last success older than 26 h alerts with the run id and age', async () => {
  const { comments, check } = harness([done(48146099038, 13, 'cancelled'), done(47918086913, 36)]);
  assert.equal((await check()).posted, true);
  assert.equal(comments.length, 1);
  assert.match(comments[0], /last success was run 47918086913, 36 h ago \(over 26 h\)/);
});

test('no success at all among the newest runs alerts', () => {
  assert.match(assessRuns([done(1, 5, 'cancelled')], now)[0], /no successful run among the newest 1/);
});

test('a run queued for over 2 h alerts even when the last success is fresh', async () => {
  const { comments, check } = harness([queued(48423570203, 3), done(1, 20)]);
  assert.equal((await check()).posted, true);
  assert.match(comments[0], /run 48423570203 has been queued for 3 h \(over 2 h\)/);
  assert.doesNotMatch(comments[0], /last success/);
});

test('a run queued under 2 h is not a problem', () => {
  assert.deepEqual(assessRuns([queued(9, 1.5), done(1, 20)], now), []);
});

test('a repeat check in the same episode posts no second comment; a new episode after recovery does', async () => {
  const { comments, check, setRuns } = harness([queued(5, 3), done(1, 30)]);
  await check();
  assert.equal((await check(new Date(+now + 30 * 60_000))).posted, false);
  setRuns([queued(6, 5), done(1, 35)]);
  assert.equal((await check(new Date(+now + 60 * 60_000))).posted, false);
  assert.equal(comments.length, 1);
  setRuns([done(7, 0.5)]);
  assert.equal((await check()).posted, false);
  setRuns([done(7, 27)]);
  assert.equal((await check()).posted, true);
  assert.equal(comments.length, 2);
});

test('a gh failure or a failed comment changes nothing, so the next check tries again', async () => {
  let state = {};
  const base = { readState: async () => state, writeState: async (s) => { state = s; }, now };
  assert.equal((await watchInsightsRefresh({ ...base, listRuns: async () => { throw new Error('offline'); }, postComment: async () => {} })).posted, false);
  assert.deepEqual(state, {});
  const runs = [done(1, 30)];
  await watchInsightsRefresh({ ...base, listRuns: async () => runs, postComment: async () => { throw new Error('500'); } });
  assert.deepEqual(state, {});
  const posted = [];
  assert.equal((await watchInsightsRefresh({ ...base, listRuns: async () => runs, postComment: async (b) => { posted.push(b); } })).posted, true);
  assert.equal(posted.length, 1);
});
