// The test client reset (GRE-7002): the owner importer's test-client-reset mode, on a throwaway real Postgres
// with every migration applied (lib/postgres.mjs), through the real gre3833 and greatstone-home allow-list entries.
// Proves: only gre3833 and greatstone-home (GRE-7595) allow the mode, every other site refuses before the pool opens; the
// payload takes a password hash and three Stripe test ids and nothing else; the dry run rolls back; apply seeds the
// test client and a second apply in a new window changes nothing; a clash is refused with a fixed reason and no ids;
// the runner's payload builder makes a payload the mode accepts and never carries the password or the key.
// Without the Postgres server binaries the database tests are skipped, and say so.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { hashPassword } from 'better-auth/crypto';
import { startPostgres, skip } from './lib/postgres.mjs';
import { runOwnerImport, SITES, GREATSTONE_ORG_ID, validateTestClientReset } from '../functions/lib/owner-import.mjs';
import { fixture } from '../../scripts/test-client-contract.mjs';
import { buildTestClientResetPayload, scratchPath } from '../../scripts/reset-test-client-payload.mjs';

const NOW = Date.parse('2026-12-06T20:00:00Z');
const UNTIL = new Date(NOW + 30 * 60 * 1000).toISOString();
const STAGING = 'gre3833-next-db-staging';
const LIVE = 'greatstone-home';
const MODE = 'test-client-reset';
const ENV = { OWNER_IMPORT_UNTIL: UNTIL, OWNER_IMPORT_SITE: STAGING };
const context = (name) => ({ site: { name, id: SITES[name].id }, deploy: { context: 'production', published: true } });
const TEST = fixture.customer.id;
const REAL = 'c0000000-0000-4000-8000-000000000001';
const BILLING = { customer: 'cus_fake1', invoice: 'in_fake2', paymentIntent: 'pi_fake3' };
let DATA;

let db;
let pool;
before(async () => {
  DATA = { passwordHash: await hashPassword('test-client-password-1'), billing: BILLING };
  if (skip) return;
  db = startPostgres('test-client-reset');
  await db.migrate();
  pool = new pg.Pool({ connectionString: db.url, max: 2 });
});
after(async () => { await pool?.end(); db?.stop(); });

const sql = (text) => { const r = db.psql(text); assert.equal(r.status, 0, r.stderr); return r.stdout.trim(); };
const seeded = () => sql(`SELECT (SELECT count(*) FROM customers WHERE id = '${TEST}') || ' '
  || (SELECT count(*) FROM better_auth."user" WHERE email LIKE '%@greatstone-test.invalid')`);

function memoryStore(initial = {}) {
  const map = new Map(Object.entries(initial).map(([k, v]) => [k, JSON.stringify(v)]));
  return {
    map,
    async get(key) { return map.has(key) ? JSON.parse(map.get(key)) : null; },
    async setJSON(key, value) { map.set(key, JSON.stringify(value)); },
    async delete(key) { map.delete(key); },
  };
}
const envelope = (action, data = DATA, until = UNTIL) => ({ version: 1, mode: MODE, action, notAfter: until, data });
const openPool = () => ({ connect: () => pool.connect(), end: async () => {} });
async function tick(store, { env = ENV, site = STAGING, open = openPool, now = NOW } = {}) {
  const lines = [];
  const result = await runOwnerImport({ env, context: context(site), store, openPool: open, log: (l) => lines.push(l), now });
  return { result, lines };
}

test('only gre3833 and greatstone-home allow the mode; the validator takes a hash and three Stripe test ids only', () => {
  for (const [name, site] of Object.entries(SITES)) assert.equal(site.modes.includes(MODE), [STAGING, LIVE].includes(name), name);
  assert.equal(validateTestClientReset(DATA), DATA);
  const bad = [null, [], {}, { ...DATA, password: 'x'.repeat(16) }, { ...DATA, passwordHash: 'plain-password-1234' },
    { ...DATA, billing: { ...BILLING, customer: 'cus_x; DROP' } }, { ...DATA, billing: { ...BILLING, key: 'sk_test_x' } },
    { ...DATA, billing: { customer: 'in_x', invoice: 'cus_x', paymentIntent: 'pi_x' } }];
  for (const data of bad) assert.throws(() => validateTestClientReset(data), /test-client-reset-/);
});

test('every other site refuses before the pool opens', async () => {
  for (const name of Object.keys(SITES).filter((n) => ![STAGING, LIVE].includes(n))) {
    let opened = false;
    const { result } = await tick(memoryStore({ payload: envelope('dry-run') }),
      { site: name, env: { ...ENV, OWNER_IMPORT_SITE: name }, open: () => { opened = true; } });
    assert.equal(result.status, 'failed', name);
    assert.equal(result.reason, 'mode-not-allowed', name);
    assert.equal(opened, false, name);
  }
});

test('the payload builder makes a payload the mode accepts, with no password or key in it', async () => {
  const writes = [];
  const fetchImpl = async (url, init) => {
    const path = new URL(url).pathname.replace('/v1/', '');
    if (init.method === 'POST') writes.push(path);
    const ok = (body) => ({ ok: true, status: 200, json: async () => ({ livemode: false, ...body }) });
    if (init.method === 'GET') return ok({ data: path === 'customers' ? [{ id: 'cus_seen1', metadata: { gs_test_client: TEST } }]
      : [{ id: 'in_seen2', status: 'paid', total: 120000, payment_intent: 'pi_seen3', metadata: { gs_test_client_invoice: 'INV-TEST-0001' } }] });
    return { ok: false, status: 500, json: async () => ({}) };
  };
  const password = 'test-client-password-1';
  const key = 'sk_test_51Fake';
  await assert.rejects(buildTestClientResetPayload({ password: 'short', stripe: { key, fetchImpl } }), /16 or more/);
  await assert.rejects(buildTestClientResetPayload({ password, stripe: { key: 'sk_live_51Secret', fetchImpl } }), /test key/);
  assert.deepEqual(writes, []);
  const payload = await buildTestClientResetPayload({ password, stripe: { key, fetchImpl } });
  assert.deepEqual(payload.billing, { customer: 'cus_seen1', invoice: 'in_seen2', paymentIntent: 'pi_seen3' });
  assert.deepEqual(writes, [], 'existing test objects are found again, not made again');
  assert.equal(validateTestClientReset(payload), payload);
  const text = JSON.stringify(payload);
  assert.ok(!text.includes(password) && !text.includes(key));
  assert.throws(() => scratchPath('/etc/passwd', process.cwd()), /inside run scratch/);
  assert.throws(() => scratchPath('x.json', undefined), /GSAM_RUN_SCRATCH_DIR/);
});

test('with no Greatstone org it refuses with a fixed reason and writes nothing', { skip }, async () => {
  const { result } = await tick(memoryStore({ payload: envelope('dry-run') }));
  assert.deepEqual([result.status, result.reason], ['failed', 'test-client-no-org']);
  assert.equal(seeded(), '0 0');
});

test('dry run rolls back; apply seeds the test client; a later window applies again and leaves real rows alone', { skip }, async () => {
  sql(`INSERT INTO organisations (id, slug, name) VALUES ('${GREATSTONE_ORG_ID}', 'greatstone', 'Greatstone');
    INSERT INTO customers (id, org_id, slug, name) VALUES ('${REAL}', '${GREATSTONE_ORG_ID}', 'real-co', 'Real Co');`);
  const real = () => sql(`SELECT md5(string_agg(x::text, '|')) FROM customers x WHERE id <> '${TEST}'`);
  const realBefore = real();
  const store = memoryStore({ payload: envelope('apply') });
  const early = await tick(store);
  assert.deepEqual([early.result.status, early.result.reason], ['failed', 'dry-run-required']);
  await store.setJSON('payload', envelope('dry-run'));
  const dry = await tick(store);
  assert.equal(dry.result.status, 'dry-run-ok', JSON.stringify(dry.result));
  assert.deepEqual(dry.result.counts, { testClientReset: { staff: 3, clients: 6 } });
  assert.equal(seeded(), '0 0', 'the dry run rolled back');
  await store.setJSON('payload', envelope('apply'));
  const applied = await tick(store);
  assert.equal(applied.result.status, 'applied', JSON.stringify(applied.result));
  assert.equal(seeded(), '1 9');
  assert.equal(sql(`SELECT stripe_payment_intent FROM orders WHERE customer_id = '${TEST}'`), BILLING.paymentIntent);
  assert.equal(sql('SELECT count(*) FROM portal_approvers'), '0', 'the test approver lasts only for the reset');
  for (const line of [...dry.lines, ...applied.lines]) assert.ok(!line.includes(DATA.passwordHash));
  assert.ok(!JSON.stringify([...store.map.values()]).includes(DATA.passwordHash), 'the hash does not stay in Blobs');

  // the next window: the same reset converges to the same state
  const later = NOW + 60 * 60 * 1000;
  const until2 = new Date(later + 30 * 60 * 1000).toISOString();
  const env2 = { ...ENV, OWNER_IMPORT_UNTIL: until2 };
  const store2 = memoryStore({ payload: envelope('dry-run', DATA, until2) });
  assert.equal((await tick(store2, { env: env2, now: later })).result.status, 'dry-run-ok');
  await store2.setJSON('payload', envelope('apply', DATA, until2));
  assert.equal((await tick(store2, { env: env2, now: later })).result.status, 'applied');
  assert.equal(seeded(), '1 9');
  assert.equal(sql(`SELECT count(*) FROM orders WHERE customer_id = '${TEST}'`), '1');
  assert.equal(real(), realBefore);
});

test('a contract address on a real client is refused with a fixed reason that names nobody', { skip }, async () => {
  const email = fixture.teams[1].clients[2].email;
  sql(`DELETE FROM customer_users WHERE email = '${email}';
    INSERT INTO customer_users (org_id, customer_id, email, full_name) VALUES ('${GREATSTONE_ORG_ID}', '${REAL}', '${email}', 'Clash');`);
  try {
    const { result, lines } = await tick(memoryStore({ payload: envelope('dry-run') }));
    assert.deepEqual([result.status, result.reason], ['failed', 'test-client-clash']);
    assert.doesNotMatch(JSON.stringify(result), /[0-9a-f]{8}-[0-9a-f]{4}-/, 'no ids in the result');
    assert.ok(!lines.join('\n').includes(email));
  } finally {
    sql(`DELETE FROM customer_users WHERE customer_id = '${REAL}';`);
  }
});

test('greatstone-home runs the same reset through its own allow-list entry, and its dry run rolls back', { skip }, async () => {
  const before = seeded();
  const { result } = await tick(memoryStore({ payload: envelope('dry-run') }), { site: LIVE, env: { ...ENV, OWNER_IMPORT_SITE: LIVE } });
  assert.equal(result.status, 'dry-run-ok', JSON.stringify(result));
  assert.deepEqual(result.counts, { testClientReset: { staff: 3, clients: 6 } });
  assert.equal(seeded(), before);
});
