// TEMPORARY with netlify/functions/gre6653-cleanup.mjs (GRE-6653): remove both together.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handle, STAGING_SITE_ID, USER_IDS } from '../functions/gre6653-cleanup.mjs';

const env = { GRE6653_CLEANUP_SECRET: 's3cret-value' };
const staging = { site: { id: STAGING_SITE_ID } };
const req = (method, secret = env.GRE6653_CLEANUP_SECRET) =>
  new Request('https://x/api/gre6653-cleanup', { method, headers: secret ? { 'x-cleanup-secret': secret } : {} });

function fakePool() {
  const deletes = [];
  const query = async (q, values) => {
    const text = typeof q === 'string' ? q : q.text;
    if (text.startsWith('DELETE')) { deletes.push(values[0]); return { rowCount: 1, rows: [] }; }
    if (text.includes('better_auth."user"')) return { rows: [{ testUsersLeft: 0, usersLeft: 5 }] };
    if (text.includes('FROM engagement')) return { rows: [{ n: 1 }] };
    return { rows: [] };
  };
  return { deletes, query, connect: async () => ({ query, release() {} }) };
}

test('refuses on any site but gre3833 staging, before touching the database', async () => {
  const pool = fakePool();
  for (const context of [{ site: { id: '3b1e97e6-e184-4251-badd-deed532be3ab' } }, {}, undefined]) {
    assert.equal((await handle(req('POST'), context, { pool, env })).status, 403);
  }
  assert.deepEqual(pool.deletes, []);
});

test('refuses without the secret, or when the site has none set', async () => {
  const pool = fakePool();
  assert.equal((await handle(req('POST', null), staging, { pool, env })).status, 401);
  assert.equal((await handle(req('POST', 'wrong'), staging, { pool, env })).status, 401);
  assert.equal((await handle(req('POST'), staging, { pool, env: {} })).status, 401);
  assert.deepEqual(pool.deletes, []);
});

test('POST deletes exactly the three hard-coded ids; GET only counts', async () => {
  const pool = fakePool();
  const got = await (await handle(req('GET'), staging, { pool, env })).json();
  assert.deepEqual(pool.deletes, []);
  assert.deepEqual(got.round.counts, { invited: 0, started: 0, completed: 0, declined: 0, abandoned: 0 });
  const res = await handle(req('POST'), staging, { pool, env });
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.deepEqual(pool.deletes, USER_IDS);
  assert.equal(body.total, 3);
  assert.equal(body.testUsersLeft, 0);
});
