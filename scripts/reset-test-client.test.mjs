import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { startPostgres, skip } from '../netlify/tests/lib/postgres.mjs';
import { validateOrgSnapshot } from '../netlify/functions/lib/deep-dive-client.mjs';
import { fixture } from './test-client-contract.mjs';
import { CONFIRM, IDS, ORG, SITES, TITLES, checkTarget, resetTestClient } from './reset-test-client.mjs';
import { ensureStripeTestBilling } from './test-client-stripe.mjs';

const STAGING = 'gre3833-next-db-staging';
const env = { TEST_CLIENT_SITE: STAGING, SITE_ID: SITES[STAGING], TEST_CLIENT_DB_URL: 'postgres://x', TEST_CLIENT_PASSWORD: 'a'.repeat(16),
  TEST_CLIENT_STRIPE_KEY: 'sk_test_51Fake' };
const LIVE_KEY = 'sk_live_51SecretValue';

// A small in-memory Stripe test mode: enough of customers, invoices and payments for the reset, counting every write.
function fakeStripe() {
  const state = { customers: [], invoices: [], writes: [], n: 0 };
  const id = (prefix) => `${prefix}_fake${++state.n}`;
  const fetchImpl = async (url, init) => {
    const u = new URL(url);
    const path = u.pathname.replace('/v1/', '');
    const params = Object.fromEntries(new URLSearchParams(init.method === 'POST' ? init.body : u.search));
    const meta = Object.fromEntries(Object.entries(params).filter(([k]) => k.startsWith('metadata[')).map(([k, v]) => [k.slice(9, -1), v]));
    const ok = (body) => ({ ok: true, status: 200, json: async () => ({ livemode: false, ...body }) });
    if (init.method === 'POST') state.writes.push(path);
    if (init.method === 'GET' && path === 'customers') return ok({ data: state.customers.filter((c) => c.email === params.email) });
    if (init.method === 'GET' && path === 'invoices') return ok({ data: state.invoices.filter((i) => i.customer === params.customer) });
    if (path === 'customers') { const c = { id: id('cus'), email: params.email, metadata: meta }; state.customers.push(c); return ok(c); }
    if (path === 'invoices') {
      const i = { id: id('in'), customer: params.customer, status: 'draft', total: 0, payment_intent: null, metadata: meta };
      state.invoices.push(i); return ok(i);
    }
    const inv = (match) => state.invoices.find((i) => i.id === match);
    if (path === 'invoiceitems') { inv(params.invoice).total += Number(params.amount); return ok({ id: id('ii') }); }
    if (path === 'payment_methods/pm_card_visa/attach') return ok({ id: id('pm') });
    let m;
    if ((m = path.match(/^invoices\/(.+)\/finalize$/))) { inv(m[1]).status = 'open'; return ok(inv(m[1])); }
    if ((m = path.match(/^invoices\/(.+)\/pay$/))) { Object.assign(inv(m[1]), { status: 'paid', payment_intent: id('pi') }); return ok(inv(m[1])); }
    return { ok: false, status: 404, json: async () => ({ error: { type: 'invalid_request_error' } }) };
  };
  return { state, fetchImpl };
}
const BUYER = { customerId: fixture.customer.id, email: 'buyer@greatstone-test.invalid', name: 'Greatstone Test Client' };
const INVOICE = { reference: 'INV-TEST-0001', amountMinor: 120000, currency: 'gbp', description: 'Deep Dive (TEST DATA)' };
const TEST = fixture.customer.id;
const REAL = 'c0000000-0000-4000-8000-000000000001';
const PASSWORD = 'test-client-password-1';

test('the target check fails closed: confirmation, staging site and id, database and password are all required', () => {
  assert.equal(checkTarget(env, [CONFIRM]).site, STAGING);
  assert.throws(() => checkTarget(env, []), /confirm/);
  assert.throws(() => checkTarget(env, ['--confirm=yes']), /confirm/);
  assert.throws(() => checkTarget({ ...env, TEST_CLIENT_SITE: 'greatstone-home', SITE_ID: '3b1e97e6-e184-4251-badd-deed532be3ab' }, [CONFIRM]),
    /staging only; for live run npm run test-client:reset -- --target live/);
  assert.throws(() => checkTarget({ ...env, TEST_CLIENT_SITE: undefined }, [CONFIRM]), /not an allowed target/);
  assert.throws(() => checkTarget({ ...env, TEST_CLIENT_SITE: 'toString' }, [CONFIRM]), /not an allowed target/);
  assert.throws(() => checkTarget({ ...env, SITE_ID: '3b1e97e6-e184-4251-badd-deed532be3ab' }, [CONFIRM]), /SITE_ID/);
  assert.throws(() => checkTarget({ ...env, TEST_CLIENT_DB_URL: '' }, [CONFIRM]), /TEST_CLIENT_DB_URL/);
  assert.throws(() => checkTarget({ ...env, TEST_CLIENT_PASSWORD: 'short' }, [CONFIRM]), /PASSWORD/);
  assert.equal(checkTarget({ ...env, TEST_CLIENT_STRIPE_KEY: 'rk_test_51Fake' }, [CONFIRM]).stripeKey, 'rk_test_51Fake');
  for (const key of [undefined, '', LIVE_KEY, 'rk_live_51SecretValue', 'pk_test_51Fake', 'sk_test_']) {
    const error = (() => { try { checkTarget({ ...env, TEST_CLIENT_STRIPE_KEY: key }, [CONFIRM]); } catch (e) { return e; } })();
    assert.match(error?.message || '', /TEST_CLIENT_STRIPE_KEY must be a Stripe test key/);
    if (key?.length > 8) assert.ok(!error.message.includes(key.slice(8)), 'the key is never printed');
  }
  assert.deepEqual(Object.keys(SITES), [STAGING], 'live goes through the owner importer, not a direct database url');
});

test('a live Stripe key is refused before any database or Stripe call', async () => {
  const queries = [];
  const stripe = fakeStripe();
  const client = { query: async (text) => { queries.push(text); return { rows: [] }; } };
  const error = await resetTestClient({ client, password: PASSWORD, stripe: { key: LIVE_KEY, fetchImpl: stripe.fetchImpl } })
    .then(() => null, (e) => e);
  assert.match(error?.message || '', /must be a Stripe test key/);
  assert.ok(!error.message.includes('SecretValue'), 'the key is never printed');
  assert.deepEqual(queries, []);
  assert.deepEqual(stripe.state.writes, []);
});

test('Stripe test billing: a customer, a paid invoice and its payment intent, found again on the second run', async () => {
  const stripe = fakeStripe();
  const first = await ensureStripeTestBilling({ key: 'sk_test_51Fake', fetchImpl: stripe.fetchImpl, buyer: BUYER, invoice: INVOICE });
  assert.match(first.customer, /^cus_/);
  assert.match(first.invoice, /^in_/);
  assert.match(first.paymentIntent, /^pi_/);
  assert.deepEqual(stripe.state.writes, ['customers', 'invoices', 'invoiceitems', `invoices/${first.invoice}/finalize`,
    'payment_methods/pm_card_visa/attach', `invoices/${first.invoice}/pay`]);
  const second = await ensureStripeTestBilling({ key: 'sk_test_51Fake', fetchImpl: stripe.fetchImpl, buyer: BUYER, invoice: INVOICE });
  assert.deepEqual(second, first);
  assert.equal(stripe.state.writes.length, 6, 'the second run writes nothing to Stripe');
});

test('Stripe test billing finishes a half-made invoice instead of making another', async () => {
  const stripe = fakeStripe();
  const halfway = (url, init) => (url.includes('/finalize') ? Promise.reject(new Error('network down')) : stripe.fetchImpl(url, init));
  await assert.rejects(ensureStripeTestBilling({ key: 'sk_test_51Fake', fetchImpl: halfway, buyer: BUYER, invoice: INVOICE }), /network down/);
  const out = await ensureStripeTestBilling({ key: 'sk_test_51Fake', fetchImpl: stripe.fetchImpl, buyer: BUYER, invoice: INVOICE });
  assert.equal(stripe.state.customers.length, 1);
  assert.equal(stripe.state.invoices.length, 1);
  assert.equal(stripe.state.writes.filter((w) => w === 'invoiceitems').length, 1);
  assert.equal(stripe.state.invoices[0].total, 120000);
  assert.match(out.paymentIntent, /^pi_/);
});

test('Stripe test billing refuses an answer from live mode', async () => {
  const live = async () => ({ ok: true, status: 200, json: async () => ({ livemode: true, data: [] }) });
  await assert.rejects(ensureStripeTestBilling({ key: 'sk_test_51Fake', fetchImpl: live, buyer: BUYER, invoice: INVOICE }), /live mode/);
});

let db;
let stripe;
let pool;
const sql = (text) => {
  const r = db.psql(text);
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim();
};
const reset = async () => {
  const client = await pool.connect();
  try {
    return await resetTestClient({ client, password: PASSWORD, stripe: { key: 'sk_test_51Fake', fetchImpl: stripe.fetchImpl } });
  } finally { client.release(); }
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
  stripe = fakeStripe();
});
after(async () => { await pool?.end(); db?.stop(); });

test('a refused reset writes nothing: a contract email on a real client', { skip }, async () => {
  const email = fixture.teams[1].clients[2].email;
  sql(`INSERT INTO customer_users (org_id, customer_id, email, full_name) VALUES ('${ORG}', '${REAL}', '${email}', 'Clash');`);
  await assert.rejects(reset(), /client membership .* is outside the test client/);
  assert.deepEqual(stripe.state.writes, [], 'a refused reset writes nothing to Stripe');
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
  const outs = [];
  for (let run = 0; run < 2; run++) {
    const { stripe: billing, ...out } = await reset();
    assert.deepEqual(out, { customerId: TEST, staff: 3, clients: 6, round: IDS.round });
    outs.push(billing);
  }
  assert.deepEqual(outs[1], outs[0], 'the second reset reuses the same Stripe objects');
  assert.equal(stripe.state.customers.length, 1);
  assert.equal(stripe.state.invoices.length, 1);
  assert.equal(sql(`SELECT c.stripe_customer_id || ',' || (q.metadata->>'stripe_invoice') || ',' || o.stripe_payment_intent
    FROM orders o JOIN quotes q ON q.id = o.quote_id JOIN customers c ON c.id = o.customer_id WHERE o.customer_id = '${TEST}';`),
  `${outs[0].customer},${outs[0].invoice},${outs[0].paymentIntent}`);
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
