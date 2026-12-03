import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { startPostgres, skip } from '../netlify/tests/lib/postgres.mjs';
import { validateOrgSnapshot } from '../netlify/functions/lib/deep-dive-client.mjs';
import { fixture } from './test-client-contract.mjs';
import { CONFIRM, IDS, ORG, SITES, TITLES, checkTarget, resetTestClient } from './reset-test-client.mjs';

const STAGING = 'gre3833-next-db-staging';
const env = { TEST_CLIENT_SITE: STAGING, SITE_ID: SITES[STAGING], TEST_CLIENT_DB_URL: 'postgres://x', TEST_CLIENT_PASSWORD: 'a'.repeat(16) };
const TEST = fixture.customer.id;
const REAL = 'c0000000-0000-4000-8000-000000000001';
const PASSWORD = 'test-client-password-1';

test('the target check fails closed: confirmation, staging site and id, database and password are all required', () => {
  assert.equal(checkTarget(env, [CONFIRM]).site, STAGING);
  assert.throws(() => checkTarget(env, []), /confirm/);
  assert.throws(() => checkTarget(env, ['--confirm=yes']), /confirm/);
  assert.throws(() => checkTarget({ ...env, TEST_CLIENT_SITE: 'greatstone-home', SITE_ID: '3b1e97e6-e184-4251-badd-deed532be3ab' }, [CONFIRM]),
    /go-live card/);
  assert.throws(() => checkTarget({ ...env, TEST_CLIENT_SITE: undefined }, [CONFIRM]), /not an allowed target/);
  assert.throws(() => checkTarget({ ...env, TEST_CLIENT_SITE: 'toString' }, [CONFIRM]), /not an allowed target/);
  assert.throws(() => checkTarget({ ...env, SITE_ID: '3b1e97e6-e184-4251-badd-deed532be3ab' }, [CONFIRM]), /SITE_ID/);
  assert.throws(() => checkTarget({ ...env, TEST_CLIENT_DB_URL: '' }, [CONFIRM]), /TEST_CLIENT_DB_URL/);
  assert.throws(() => checkTarget({ ...env, TEST_CLIENT_PASSWORD: 'short' }, [CONFIRM]), /PASSWORD/);
  assert.deepEqual(Object.keys(SITES), [STAGING], 'live is added only after John\'s go-live card');
});

let db;
let pool;
const sql = (text) => {
  const r = db.psql(text);
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim();
};
const reset = async () => {
  const client = await pool.connect();
  try { return await resetTestClient({ client, password: PASSWORD }); } finally { client.release(); }
};
// every real row the reset must leave alone
const realRows = () => sql(`SELECT md5(string_agg(t, '|' ORDER BY t)) FROM (
  SELECT x::text t FROM customers x WHERE id <> '${TEST}' UNION ALL SELECT x::text FROM customer_users x WHERE customer_id <> '${TEST}'
  UNION ALL SELECT x::text FROM orders x WHERE customer_id IS DISTINCT FROM '${TEST}'
  UNION ALL SELECT x::text FROM quotes x WHERE customer_id IS DISTINCT FROM '${TEST}'
  UNION ALL SELECT x::text FROM better_auth."user" x WHERE email NOT LIKE '%.invalid') r;`);

before(async () => {
  if (skip) return;
  db = startPostgres('reset-test-client');
  await db.migrate();
  sql(`INSERT INTO organisations (id, slug, name) VALUES ('${ORG}', 'greatstone', 'Greatstone') ON CONFLICT DO NOTHING;
    INSERT INTO customers (id, org_id, slug, name) VALUES ('${REAL}', '${ORG}', 'real-co', 'Real Co');
    INSERT INTO customer_users (org_id, customer_id, email, full_name) VALUES ('${ORG}', '${REAL}', 'buyer@real.example', 'Real Buyer');
    INSERT INTO orders (org_id, reference, customer_id, status, total_minor, subtotal_minor, currency)
      VALUES ('${ORG}', 'O-REAL', '${REAL}', 'confirmed', 500, 500, 'GBP');
    INSERT INTO quotes (org_id, reference, customer_id, contact_email) VALUES ('${ORG}', 'Q-REAL', '${REAL}', 'buyer@real.example');`);
  pool = new pg.Pool({ connectionString: db.url, max: 2 });
});
after(async () => { await pool?.end(); db?.stop(); });

test('a refused reset writes nothing: a contract email on a real client', { skip }, async () => {
  const email = fixture.teams[1].clients[2].email;
  sql(`INSERT INTO customer_users (org_id, customer_id, email, full_name) VALUES ('${ORG}', '${REAL}', '${email}', 'Clash');`);
  await assert.rejects(reset(), /client membership .* is outside the test client/);
  assert.equal(sql(`SELECT count(*) FROM customers WHERE id = '${TEST}';`), '0');
  assert.equal(sql(`SELECT count(*) FROM better_auth."user" WHERE email LIKE '%.invalid';`), '0');
  sql(`DELETE FROM customer_users WHERE email = '${email}';`);
});

test('a refused reset writes nothing: the reserved slug on another customer', { skip }, async () => {
  sql(`INSERT INTO customers (id, org_id, slug, name) VALUES ('c0000000-0000-4000-8000-000000000009', '${ORG}', 'greatstone-test-client', 'Imposter');`);
  await assert.rejects(reset(), /clashes with the reserved test client/);
  assert.equal(sql(`SELECT count(*) FROM customers WHERE id = '${TEST}';`), '0');
  sql(`DELETE FROM customers WHERE id = 'c0000000-0000-4000-8000-000000000009';`);
});

test('the reset seeds the whole test client, twice the same, and leaves every real row as it was', { skip }, async () => {
  const realBefore = realRows();
  for (let run = 0; run < 2; run++) {
    const out = await reset();
    assert.deepEqual(out, { customerId: TEST, staff: 3, clients: 6, round: IDS.round });
  }
  assert.equal(realRows(), realBefore);
  assert.equal(sql(`SELECT is_test_client FROM customers WHERE id = '${TEST}';`), 't');
  assert.equal(sql(`SELECT count(*) FROM better_auth."user" WHERE email LIKE '%@greatstone-test.invalid' AND "emailVerified";`), '9');
  assert.equal(sql(`SELECT count(*) FROM better_auth."account" a JOIN better_auth."user" u ON u.id = a."userId"
    WHERE u.email LIKE '%.invalid' AND a."providerId" = 'credential';`), '9');
  assert.equal(sql(`SELECT string_agg(role::text, ',' ORDER BY role) FROM users WHERE email LIKE '%.invalid';`), 'admin,editor,viewer');
  assert.equal(sql(`SELECT count(*) FROM customer_users WHERE customer_id = '${TEST}' AND auth_subject IS NOT NULL;`), '6');
  assert.equal(sql(`SELECT status || ',' || mode FROM interview.engagement WHERE customer_id = '${TEST}';`), 'active,team');
  assert.equal(sql(`SELECT string_agg(u.name || ':' || n, ',' ORDER BY u.name) FROM (SELECT unit_id, count(*) n
    FROM interview.employee WHERE engagement_id = '${IDS.round}' AND status = 'invited' AND user_id IS NULL GROUP BY unit_id) e
    JOIN interview.org_unit u ON u.id = e.unit_id;`), 'Test Team Alpha:3,Test Team Beta:3');
  const snapshot = JSON.parse(sql(`SELECT snapshot FROM deep_dive_org_snapshots WHERE customer_id = '${TEST}';`));
  assert.doesNotThrow(() => validateOrgSnapshot(TEST, snapshot));
  assert.deepEqual(snapshot.documentRequests.map((r) => r.status), ['open']);
  assert.equal(sql(`SELECT string_agg(status::text || ':' || title, ',' ORDER BY status) FROM portal_documents WHERE customer_id = '${TEST}';`),
    `draft:${TITLES.draft},published:${TITLES.published}`);
  assert.equal(sql('SELECT count(*) FROM portal_approvers;'), '0', 'the test approver lasts only for the reset');
  assert.equal(sql(`SELECT q.status || ',' || o.status || ',' || o.invoice_number || ',' || o.paid_by_stripe
    FROM orders o JOIN quotes q ON q.id = o.quote_id WHERE o.customer_id = '${TEST}';`), 'won,confirmed,INV-TEST-0001,true');
});

test('a reset that reaches outside the test client rolls back', { skip }, async () => {
  sql(`CREATE FUNCTION pg_temp_leak() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN UPDATE customers SET notes = 'touched' WHERE id = '${REAL}'; RETURN NEW; END $$;
    CREATE TRIGGER leak AFTER INSERT ON quotes FOR EACH ROW EXECUTE FUNCTION pg_temp_leak();`);
  try {
    const quoteBefore = sql(`SELECT id FROM quotes WHERE customer_id = '${TEST}';`);
    await assert.rejects(reset(), /changed rows outside the test client/);
    assert.equal(sql(`SELECT notes IS NULL FROM customers WHERE id = '${REAL}';`), 't');
    assert.equal(sql(`SELECT id FROM quotes WHERE customer_id = '${TEST}';`), quoteBefore);
  } finally {
    sql('DROP TRIGGER leak ON quotes; DROP FUNCTION pg_temp_leak();');
  }
});

test('a real address added to the test client stops the reset instead of resetting a real person', { skip }, async () => {
  sql(`INSERT INTO customer_users (org_id, customer_id, email, full_name) VALUES ('${ORG}', '${TEST}', 'someone@real.example', 'Real Person');`);
  try {
    await assert.rejects(reset(), /real address/);
  } finally {
    sql(`DELETE FROM customer_users WHERE email = 'someone@real.example';`);
  }
});
