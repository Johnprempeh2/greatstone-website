// The staging identity snapshot (GRE-7124): the owner importer's identity-snapshot mode, on a throwaway real Postgres
// with every migration applied (lib/postgres.mjs), through the real gre3833 allow-list entry.
// Proves: it returns every Better Auth user's id, email and name, and only the live memberships of live Greatstone
// clients joined to a Better Auth user, with the client's name and no other field; the rows go to their own blob and
// the result and log carry counts only; apply is refused (read-only); the transaction cannot write; any other payload
// field is refused; the mode is refused on every other site before the pool opens.
// Without the Postgres server binaries the database tests are skipped, and say so.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { startPostgres, skip } from './lib/postgres.mjs';
import {
  runOwnerImport, SITES, GREATSTONE_ORG_ID, SNAPSHOT_KEY, SNAPSHOT_FIELDS, payloadHash, validateIdentitySnapshot,
} from '../functions/lib/owner-import.mjs';

const NOW = Date.parse('2026-12-04T09:00:00Z');
const UNTIL = new Date(NOW + 30 * 60 * 1000).toISOString();
const STAGING = 'gre3833-next-db-staging';
const ENV = { OWNER_IMPORT_UNTIL: UNTIL, OWNER_IMPORT_SITE: STAGING };
const context = (name) => ({ site: { name, id: SITES[name].id }, deploy: { context: 'production', published: true } });
const DATA = { ticket: 'GRE-7124' };
const OTHER_ORG = '71240000-0000-4000-8000-0000000000f1';
const U = (n) => `71240000-0000-4000-8000-00000000000${n}`;
const C = (n) => `71240000-0000-4000-8000-0000000000c${n}`;

let db;
let pool;
before(async () => {
  if (skip) return;
  db = startPostgres('identity-snapshot');
  await db.migrate();
  pool = new pg.Pool({ connectionString: db.url, max: 2 });
  const owner = (sql) => { const r = db.psql(sql); assert.equal(r.status, 0, r.stderr); };
  owner(`INSERT INTO organisations (id, slug, name) VALUES ('${GREATSTONE_ORG_ID}', 'staging', 'Staging org'),
    ('${OTHER_ORG}', 'other', 'Other org')`);
  owner(`INSERT INTO better_auth."user" ("id","name","email","emailVerified") VALUES
    ('${U(1)}','Linked One','one@example.test',true), ('${U(2)}','Removed Two','two@example.test',true),
    ('${U(3)}','No Membership','three@example.test',false), ('${U(4)}','Deleted Client','four@example.test',true),
    ('${U(5)}','Other Org','five@example.test',true)`);
  owner(`INSERT INTO customers (id, org_id, slug, name) VALUES ('${C(1)}','${GREATSTONE_ORG_ID}','live','Live Client'),
    ('${C(2)}','${GREATSTONE_ORG_ID}','gone','Gone Client'), ('${C(3)}','${OTHER_ORG}','elsewhere','Elsewhere')`);
  owner(`UPDATE customers SET deleted_at = now() WHERE id = '${C(2)}'`);
  owner(`INSERT INTO customer_users (org_id, customer_id, email, full_name, auth_subject, role) VALUES
    ('${GREATSTONE_ORG_ID}','${C(1)}','one@example.test','Linked One','${U(1)}','admin'),
    ('${GREATSTONE_ORG_ID}','${C(1)}','two@example.test','Removed Two','${U(2)}','member'),
    ('${GREATSTONE_ORG_ID}','${C(2)}','four@example.test','Deleted Client','${U(4)}','member'),
    ('${OTHER_ORG}','${C(3)}','five@example.test','Other Org','${U(5)}','member'),
    ('${GREATSTONE_ORG_ID}','${C(1)}','contact@example.test','Contact only',NULL,'member')`);
  owner(`UPDATE customer_users SET deleted_at = now() WHERE auth_subject = '${U(2)}'`);
});
after(async () => { await pool?.end(); db?.stop(); });

function memoryStore(initial = {}) {
  const map = new Map(Object.entries(initial).map(([k, v]) => [k, JSON.stringify(v)]));
  return {
    map,
    async get(key) { return map.has(key) ? JSON.parse(map.get(key)) : null; },
    async setJSON(key, value) { map.set(key, JSON.stringify(value)); },
    async delete(key) { map.delete(key); },
  };
}
const envelope = (action, data = DATA, mode = 'identity-snapshot') => ({ version: 1, mode, action, notAfter: UNTIL, data });
const openPool = () => ({ connect: () => pool.connect(), end: async () => {} });
async function tick(store, { site = STAGING, open = openPool } = {}) {
  const lines = [];
  const result = await runOwnerImport({
    env: { ...ENV, OWNER_IMPORT_SITE: site }, context: context(site), store, openPool: open, log: (l) => lines.push(l), now: NOW,
  });
  return { result, lines };
}

test('the dry run copies every user and only live Greatstone memberships, with the fixed fields', { skip }, async () => {
  const store = memoryStore({ payload: envelope('dry-run') });
  const { result, lines } = await tick(store);
  assert.equal(result.status, 'dry-run-ok', JSON.stringify(result));
  const { users, memberships, snapshotAt } = result.counts.identitySnapshot;
  assert.deepEqual([users, memberships], [5, 1]);
  assert.ok(Number.isFinite(Date.parse(snapshotAt)));

  const snapshot = await store.get(SNAPSHOT_KEY(payloadHash('identity-snapshot', DATA)));
  assert.equal(snapshot.snapshotAt, snapshotAt);
  assert.equal(snapshot.users.length, 5);
  for (const row of snapshot.users) assert.deepEqual(Object.keys(row), SNAPSHOT_FIELDS.users);
  assert.deepEqual(snapshot.memberships.map((m) => Object.keys(m)), [SNAPSHOT_FIELDS.memberships]);
  const [m] = snapshot.memberships;
  assert.deepEqual([m.org_id, m.customer_id, m.auth_subject, m.role, m.customer_name],
    [GREATSTONE_ORG_ID, C(1), U(1), 'admin', 'Live Client']);

  // no row value reaches the result or the log
  const visible = JSON.stringify(result) + lines.join('\n') + JSON.stringify(await store.get('results/latest'));
  for (const value of ['example.test', 'Linked One', 'Live Client', U(1)]) assert.ok(!visible.includes(value), value);
});

test('apply is refused: the mode is read-only', { skip }, async () => {
  const store = memoryStore({ payload: envelope('dry-run') });
  await tick(store);
  await store.setJSON('payload', envelope('apply'));
  const { result } = await tick(store);
  assert.deepEqual([result.status, result.reason], ['failed', 'identity-snapshot-read-only']);
});

test('the transaction is read-only', { skip }, async () => {
  const writing = () => ({
    connect: async () => {
      const client = await pool.connect();
      const query = client.query.bind(client);
      client.query = async (sql, params) => {
        const out = await query(sql, params);
        if (/^SELECT current_user/.test(sql)) await query(`UPDATE better_auth."user" SET "name" = 'x'`);
        return out;
      };
      return client;
    },
    end: async () => {},
  });
  const store = memoryStore({ payload: envelope('dry-run') });
  const { result } = await tick(store, { open: writing });
  assert.deepEqual([result.status, result.reason, result.code], ['failed', 'database-error', '25006']);
  assert.equal(store.map.size, 2); // results only, no snapshot blob
});

test('any other payload field or ticket shape is refused', () => {
  assert.throws(() => validateIdentitySnapshot({ ticket: 'GRE-7124', extra: 1 }), /identity-snapshot-fields/);
  assert.throws(() => validateIdentitySnapshot({ ticket: 'select 1' }), /identity-snapshot-ticket/);
  assert.throws(() => validateIdentitySnapshot([]), /identity-snapshot-fields/);
  assert.deepEqual(validateIdentitySnapshot(DATA), DATA);
});

test('the mode is refused on every other site before the pool opens', async () => {
  for (const site of Object.keys(SITES).filter((s) => s !== STAGING)) {
    const { result } = await tick(memoryStore({ payload: envelope('dry-run') }), {
      site, open: () => { throw new Error('pool opened'); },
    });
    assert.deepEqual([result.status, result.reason], ['failed', 'mode-not-allowed'], site);
  }
});
