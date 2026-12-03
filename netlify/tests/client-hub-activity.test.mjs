// GRE-2674. The client hub's upload and shared-file view join the activity outbox in the action's transaction.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createPrivateKey, randomBytes, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { startPostgres, skip } from './lib/postgres.mjs';
import { canonicalQuery, canonicalString, parseBridgeKeys } from '../functions/lib/admin-bridge-auth.mjs';
import { makeAdminBridgeHandler } from '../functions/admin-bridge.mjs';
import { makeDeepDiveDocumentHandler } from '../functions/deep-dive-document.mjs';

const vector = JSON.parse(readFileSync(new URL('../../contracts/gs-bridge-v1/vectors.json', import.meta.url))).key;
const privateKey = createPrivateKey({
  key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), Buffer.from(vector.seedHex, 'hex')]),
  format: 'der', type: 'pkcs8',
});
const ORG = '11111111-1111-4111-8111-111111111111';
const TENANT = '22222222-2222-4222-8222-222222222222';
const CUSTOMER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OTHER_CUSTOMER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const USER = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const OTHER_USER = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const ITEM = '33333333-3333-4333-8333-333333333333';
const REQUEST = '44444444-4444-4444-8444-444444444444';
const FILE = '55555555-5555-4555-8555-555555555555';
const COLLECTED = '66666666-6666-4666-8666-666666666666';
const snapshot = { schema: 'gs-deep-dive-sync-v1', tenantId: TENANT, tenantName: 'Private engagement',
  generatedAt: '2026-12-01T00:00:00Z', items: [{ id: ITEM, type: 'deep_dive_stream', key: 'stream', title: 'Private stream',
    summary: null, status: 'active', fields: {}, parentId: null, updatedAt: '2026-12-01T00:00:00Z' }],
  files: [{ id: FILE, itemId: ITEM, title: 'Private file title', status: 'held' }],
  documentRequests: [{ id: REQUEST, title: 'Private request title', note: null, itemIds: [ITEM], status: 'open',
    receivedAt: null, createdAt: '2026-12-01T00:00:00Z' }], deliverables: [] };
let db, pool, bridge, documents;
const blobs = new Map();
let failCommitAfter = null; // the next claims transaction that runs a matching query fails at COMMIT

function signed(path) {
  const url = new URL(path, 'https://staging.example.test');
  const time = Math.floor(Date.now() / 1000);
  const nonce = randomBytes(16).toString('base64url');
  const actor = 'agent:hub-activity-test';
  const canonical = canonicalString({ method: 'GET', host: url.host, path: url.pathname,
    query: canonicalQuery(url.searchParams), time, nonce, actor, run: null,
    bodySha256: createHash('sha256').update('').digest('hex') });
  return new Request(url, { headers: { 'x-gs-bridge-key': vector.kid, 'x-gs-bridge-time': String(time),
    'x-gs-bridge-nonce': nonce, 'x-gs-bridge-actor': actor,
    'x-gs-bridge-signature': sign(null, Buffer.from(canonical), privateKey).toString('base64url') } });
}
const pull = async (cursor) => (await bridge(signed(`/api/admin/v1/activity-events?cursor=${cursor}&limit=100`))).json();
const hubEvents = async () => (await pool.query(`SELECT kind,organisation_id,subject_id,label FROM client_activity_outbox
  WHERE kind IN ('document.uploaded','deep_dive.shared_item_viewed') ORDER BY sequence`)).rows;
const open = (token, id) => documents(new Request(`https://site.example.invalid/api/deep-dive-document?id=${id}`,
  { headers: { authorization: `Bearer ${token}` } }));
const upload = (token, name, bytes) => documents(new Request(
  `https://site.example.invalid/api/deep-dive-document?requestId=${REQUEST}`, { method: 'POST', body: bytes,
    headers: { authorization: `Bearer ${token}`, 'x-file-name-encoded': Buffer.from(name).toString('base64url') } }));

before(async () => {
  if (skip) return;
  db = startPostgres('hub-activity');
  await db.migrate();
  pool = new pg.Pool({ connectionString: db.url });
  bridge = makeAdminBridgeHandler({ pool: () => pool,
    keys: parseBridgeKeys(JSON.stringify([{ kid: vector.kid, capability: 'read', publicKey: vector.publicKey }])),
    log: () => {} });
  // Requests never use owner queries (GRE-1797). A test switch can make the next claims transaction fail at COMMIT.
  const requestPool = { query: async () => { throw new Error('owner query on a request'); },
    connect: async () => {
      const client = await pool.connect();
      const query = client.query.bind(client);
      let matched = false;
      client.query = (sql, ...rest) => {
        if (failCommitAfter?.test(sql)) matched = true;
        if (sql === 'COMMIT' && matched) { failCommitAfter = null; return Promise.reject(new Error('commit failed')); }
        return query(sql, ...rest);
      };
      const release = client.release.bind(client);
      client.release = (...args) => { client.query = query; return release(...args); };
      return client;
    } };
  documents = makeDeepDiveDocumentHandler({ pool: () => requestPool,
    verify: async (token) => ({ id: token === 'one' ? USER : OTHER_USER, email_confirmed_at: '2026-12-01' }),
    store: () => ({ set: async (key, bytes) => blobs.set(key, bytes), get: async (key) => blobs.get(key),
      delete: async (key) => blobs.delete(key) }), log: () => {} });
  await pool.query("INSERT INTO organisations(id,slug,name) VALUES ($1,'greatstone','Greatstone')", [ORG]);
  await pool.query(`INSERT INTO customers(id,org_id,slug,name) VALUES ($1,$3,'one','Private A'),($2,$3,'two','Private B')`,
    [CUSTOMER, OTHER_CUSTOMER, ORG]);
  await pool.query(`INSERT INTO customer_users(org_id,customer_id,email,auth_subject) VALUES
    ($1,$2,'one@example.invalid',$4),($1,$3,'two@example.invalid',$5)`, [ORG, CUSTOMER, OTHER_CUSTOMER, USER, OTHER_USER]);
  await pool.query('INSERT INTO deep_dive_tenant_links(tenant_id,customer_id,org_id) VALUES ($1,$2,$3)', [TENANT, CUSTOMER, ORG]);
  await pool.query('INSERT INTO deep_dive_snapshots(tenant_id,org_id,snapshot) VALUES ($1,$2,$3::jsonb)',
    [TENANT, ORG, JSON.stringify(snapshot)]);
  await pool.query(`INSERT INTO deep_dive_documents(id,tenant_id,customer_id,source_id,kind,file_name,mime,byte_size,blob_key)
    VALUES ($1,$2,$3,$4,'collected','private-collected.pdf','application/pdf',8,'collected/key')`, [COLLECTED, TENANT, CUSTOMER, FILE]);
  blobs.set('collected/key', Buffer.from('%PDF-1.7'));
});
after(async () => { await pool?.end(); db?.stop(); });

test('a hub upload emits document.uploaded for the request, with no file name or person data', { skip }, async () => {
  assert.equal((await upload('one', 'private-evidence.pdf', Buffer.from('%PDF-1.7'))).status, 201);
  assert.deepEqual(await hubEvents(), [{ kind: 'document.uploaded', organisation_id: CUSTOMER, subject_id: REQUEST,
    label: 'Document uploaded' }]);
  // GSAM's own collected file is not a client upload
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM client_activity_outbox WHERE subject_id=$1", [FILE])).rows[0].n, 0);
  // a repeat upload for the same request stores nothing new and emits nothing
  assert.equal((await upload('one', 'again.pdf', Buffer.from('%PDF-1.7'))).status, 200);
  assert.equal((await hubEvents()).length, 1);
});

test('opening a shared file emits one view per organisation, item and UTC day; the list and other files do not', { skip }, async () => {
  const list = await documents(new Request('https://site.example.invalid/api/deep-dive-document',
    { headers: { authorization: 'Bearer one' } }));
  assert.equal(list.status, 200);
  const own = (await list.json()).data.find((row) => row.kind === 'client');
  assert.equal((await open('one', own.id)).status, 200, 'the client\'s own upload is not a shared item');
  assert.equal((await hubEvents()).length, 1, 'listing documents and opening an own upload are not views');
  assert.equal((await open('two', COLLECTED)).status, 404, 'another organisation cannot open or record it');
  const first = await open('one', COLLECTED);
  assert.equal(first.status, 200);
  assert.equal(await first.text(), '%PDF-1.7');
  assert.equal((await open('one', COLLECTED)).status, 200, 'a repeat view still downloads');
  const views = (await hubEvents()).filter((row) => row.kind === 'deep_dive.shared_item_viewed');
  assert.deepEqual(views, [{ kind: 'deep_dive.shared_item_viewed', organisation_id: CUSTOMER, subject_id: FILE,
    label: 'Shared item viewed' }]);
  // a view from an earlier UTC day does not block today's (the outbox is append-only, so the table owner
  // ages the row with the guard trigger off for that one statement)
  db.psql(`ALTER TABLE client_activity_outbox DISABLE TRIGGER client_activity_no_change;
    UPDATE client_activity_outbox SET occurred_at=occurred_at - interval '1 day' WHERE kind='deep_dive.shared_item_viewed';
    ALTER TABLE client_activity_outbox ENABLE TRIGGER client_activity_no_change;`);
  assert.equal((await open('one', COLLECTED)).status, 200);
  assert.equal((await hubEvents()).filter((row) => row.kind === 'deep_dive.shared_item_viewed').length, 2);
  // the function acts only for the caller's own organisation, whatever id it is given
  const other = await pool.connect();
  try {
    await other.query('BEGIN');
    await other.query('SET LOCAL ROLE authenticated');
    await other.query("SELECT set_config('request.jwt.claims', $1, true)",
      [JSON.stringify({ role: 'authenticated', sub: OTHER_USER, email_verified: true })]);
    assert.equal((await other.query('SELECT deep_dive_shared_item_viewed($1) AS ok', [COLLECTED])).rows[0].ok, false);
    await assert.rejects(other.query("SELECT client_activity_emit($1,$2,'deep_dive.shared_item_viewed','x','x')",
      [ORG, OTHER_CUSTOMER]), /permission denied/);
  } finally { await other.query('ROLLBACK'); other.release(); }
});

test('a view or upload that fails to commit leaves no event and no sequence', { skip }, async () => {
  db.psql(`ALTER TABLE client_activity_outbox DISABLE TRIGGER client_activity_no_change;
    UPDATE client_activity_outbox SET occurred_at=occurred_at - interval '2 day' WHERE kind='deep_dive.shared_item_viewed';
    ALTER TABLE client_activity_outbox ENABLE TRIGGER client_activity_no_change;`);
  const before = await hubEvents();
  const sequence = (await pool.query('SELECT last_sequence FROM client_activity_sequence')).rows[0].last_sequence;
  failCommitAfter = /deep_dive_shared_item_viewed/;
  assert.equal((await open('one', COLLECTED)).status, 503);
  blobs.delete('collected/key');
  assert.equal((await open('one', COLLECTED)).status, 503, 'a missing file is not a view');
  blobs.set('collected/key', Buffer.from('%PDF-1.7'));
  await pool.query("DELETE FROM deep_dive_documents WHERE kind='client'");
  failCommitAfter = /deep_dive_client_document_add/;
  assert.equal((await upload('one', 'retry.pdf', Buffer.from('%PDF-1.7'))).status, 503);
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM deep_dive_documents WHERE kind='client'")).rows[0].n, 0);
  assert.deepEqual(await hubEvents(), before);
  assert.equal((await pool.query('SELECT last_sequence FROM client_activity_sequence')).rows[0].last_sequence, sequence);
});

test('concurrent repeat views of one item record one event', { skip }, async () => {
  db.psql(`ALTER TABLE client_activity_outbox DISABLE TRIGGER client_activity_no_change;
    UPDATE client_activity_outbox SET occurred_at=occurred_at - interval '3 day' WHERE kind='deep_dive.shared_item_viewed';
    ALTER TABLE client_activity_outbox ENABLE TRIGGER client_activity_no_change;`);
  const count = async () => (await hubEvents()).filter((row) => row.kind === 'deep_dive.shared_item_viewed').length;
  const before = await count();
  const statuses = await Promise.all(Array.from({ length: 5 }, () => open('one', COLLECTED).then((r) => r.status)));
  assert.deepEqual(statuses, [200, 200, 200, 200, 200]);
  assert.equal(await count(), before + 1);
});

test('the signed cursor pull returns hub events by sequence, with ids and labels only', { skip }, async () => {
  const items = [];
  let cursor = '0';
  for (;;) {
    const page = await pull(cursor);
    if (!page.items.length) { assert.equal(page.nextCursor, cursor); break; }
    items.push(...page.items);
    cursor = page.nextCursor;
  }
  const hub = items.filter((item) => ['document.uploaded', 'deep_dive.shared_item_viewed'].includes(item.kind));
  assert.deepEqual(hub.map((item) => [item.kind, item.subjectId]), [['document.uploaded', REQUEST],
    ['deep_dive.shared_item_viewed', FILE], ['deep_dive.shared_item_viewed', FILE], ['deep_dive.shared_item_viewed', FILE]]);
  assert(hub.every((item) => item.organisationId === CUSTOMER));
  assert(items.every((item, i) => i === 0 || BigInt(item.sequence) > BigInt(items[i - 1].sequence)));
  assert.doesNotMatch(JSON.stringify(items), /private|example\.invalid|PDF/i);
  const replay = await pull(hub[0].sequence - 1);
  assert.equal(replay.items[0].id, hub[0].id);
});

test('rollback stops new hub events and keeps the ones already recorded', { skip }, async () => {
  const before = (await hubEvents()).length;
  const rolled = db.psql(readFileSync(new URL('../database/migrations/081_client_hub_activity/rollback.sql', import.meta.url), 'utf8'));
  assert.equal(rolled.status, 0, rolled.stderr);
  assert.equal((await hubEvents()).length, before);
  await pool.query(`INSERT INTO deep_dive_documents(tenant_id,customer_id,source_id,kind,file_name,mime,byte_size,blob_key)
    VALUES ($1,$2,$3,'client','after.pdf','application/pdf',8,'after/key')`, [TENANT, CUSTOMER, ITEM]);
  assert.equal((await hubEvents()).length, before);
  const again = db.psql(readFileSync(new URL('../database/migrations/081_client_hub_activity/migration.sql', import.meta.url), 'utf8'));
  assert.equal(again.status, 0, again.stderr);
});
