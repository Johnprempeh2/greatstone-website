// GRE-2645: put Greatstone Test Client back into one known state, and touch nothing else.
//
//   TEST_CLIENT_SITE=gre3833-next-db-staging SITE_ID=<that site's id> TEST_CLIENT_DB_URL=<owner url> \
//   TEST_CLIENT_PASSWORD=<16+ chars> TEST_CLIENT_STRIPE_KEY=<sk_test_ or rk_test_ key> node scripts/reset-test-client.mjs --confirm=greatstone-test-client
//
// Safeguards, all fail closed (tested in reset-test-client.test.mjs):
//   1. the target must be an allowed site, named and id-matched; staging only (live resets go through the owner
//      importer: npm run test-client:reset -- --target live, GRE-7595)
//   2. a dedicated database variable and a typed confirmation, so a loaded shell cannot run it by accident
//   3. before any write: the reserved customer, every contract email and every contract user id must belong to the
//      test client alone, and every member of the test client must have a reserved .invalid address
//   4. one transaction; a fingerprint of every other customer's rows is taken before and after, and any change
//      rolls the whole reset back
//   5. Stripe test keys only, checked before any write; Stripe objects are found again by metadata, never duplicated
// Some client tables are append-only (published documents, approvals, activity), so the reset converges to the
// known state instead of deleting them.
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { hashPassword } from 'better-auth/crypto';
import { fixture, assertTestClientContract } from './test-client-contract.mjs';
import { assertStripeTestKey, ensureStripeTestBilling } from './test-client-stripe.mjs';

export const ORG = '11111111-1111-4111-8111-111111111111';
export const CONFIRM = '--confirm=greatstone-test-client';
// Staging only: on live only a deploy has the write role, so live uses the owner importer's window (GRE-7595).
export const SITES = Object.freeze({
  'gre3833-next-db-staging': '6689e558-855b-40b1-be45-c530531fed45',
});
export const IDS = Object.freeze({
  round: '73015966-b86b-4022-92ac-cff10ae72802',
  root: '74efb63c-72bd-4209-9773-078e48191416',
  alpha: 'b6f14732-a99f-4367-af80-e6d04205431a',
  beta: 'aed3ebe2-e9d2-4291-97de-76e87dbe1e8c',
  tenant: 'f37461c5-fe82-489a-aaea-71e5d0d12479',
  stage: '781b0497-b98e-42f6-a9f4-fbc7bdf7051e',
  request: '6ce5b913-548e-4e6d-ba0c-26635ff855cc',
  deliverable: '0beda5b3-f42a-4e29-a3b7-90a54707515a',
});
export const TITLES = Object.freeze({
  draft: 'Deep Dive report (TEST DATA, draft)',
  published: 'Deep Dive summary (TEST DATA, published)',
});
const REFERENCES = { quote: 'Q-TEST-0001', order: 'GS-TEST-0001', invoice: 'INV-TEST-0001' };
const TOTAL_MINOR = 120000;

export function checkTarget(env, argv) {
  if (!argv.includes(CONFIRM)) throw new Error(`Refused: pass ${CONFIRM}`);
  const site = env.TEST_CLIENT_SITE;
  if (!Object.hasOwn(SITES, site || '')) {
    throw new Error(`Refused: ${site || 'no site'} is not an allowed target (staging only; for live run npm run test-client:reset -- --target live)`);
  }
  if (env.SITE_ID !== SITES[site]) throw new Error(`Refused: SITE_ID does not match ${site}`);
  if (!env.TEST_CLIENT_DB_URL) throw new Error('Refused: set TEST_CLIENT_DB_URL to the target database');
  if ((env.TEST_CLIENT_PASSWORD || '').length < 16) throw new Error('Refused: TEST_CLIENT_PASSWORD needs 16 or more characters');
  assertStripeTestKey(env.TEST_CLIENT_STRIPE_KEY);
  return { site, url: env.TEST_CLIENT_DB_URL, password: env.TEST_CLIENT_PASSWORD, stripeKey: env.TEST_CLIENT_STRIPE_KEY };
}

const contract = assertTestClientContract(fixture);
const customerId = contract.customer.id;
const staff = contract.staff;
const clients = contract.teams.flatMap((team) => team.clients.map((client) => ({ ...client, team: team.key })));
const people = [...staff, ...clients];

// Everything outside the test client, in a stable order. Any difference after the reset means it reached too far.
const FINGERPRINT = `SELECT md5(string_agg(t, '|' ORDER BY t)) AS digest FROM (
    SELECT 'c' || x::text AS t FROM customers x WHERE x.id <> $1
    UNION ALL SELECT 'cu' || x::text FROM customer_users x WHERE x.customer_id <> $1
    UNION ALL SELECT 'u' || x::text FROM users x WHERE NOT (x.email = ANY($2::citext[]))
    UNION ALL SELECT 'ba' || x::text FROM better_auth."user" x WHERE NOT (x.id = ANY($3::text[]))
    UNION ALL SELECT 'q' || x::text FROM quotes x WHERE x.customer_id IS DISTINCT FROM $1
    UNION ALL SELECT 'o' || x::text FROM orders x WHERE x.customer_id IS DISTINCT FROM $1
    UNION ALL SELECT 'pd' || x::text FROM portal_documents x WHERE x.customer_id <> $1
    UNION ALL SELECT 'pa' || x::text FROM portal_approvers x WHERE NOT (x.auth_user_id::text = ANY($3::text[]))
    UNION ALL SELECT 'ds' || x::text FROM deep_dive_org_snapshots x WHERE x.customer_id <> $1
    UNION ALL SELECT 'dl' || x::text FROM deep_dive_tenant_links x WHERE x.customer_id <> $1
    UNION ALL SELECT 'da' || x::text FROM deep_dive_answers x WHERE x.customer_id <> $1
    UNION ALL SELECT 'ie' || x::text FROM interview.engagement x WHERE x.customer_id <> $1
    UNION ALL SELECT 'ip' || x::text FROM interview.employee x WHERE x.customer_id <> $1
  ) rows`;

async function fingerprint(client) {
  const { rows } = await client.query(FINGERPRINT,
    [customerId, staff.map((s) => s.email), people.map((p) => p.id)]);
  return rows[0].digest;
}

// Refuse, before any write, anything that would make the reset touch a real client or a real person.
export async function preflight(client) {
  const fail = (why) => { throw new Error(`Refused: ${why}`); };
  const one = async (sql, params) => (await client.query(sql, params)).rows;
  if (!(await one('SELECT 1 FROM organisations WHERE id = $1', [ORG])).length) fail('the site tenant is missing');
  if (!(await one(`SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'customers' AND column_name = 'is_test_client'`)).length) {
    fail('migration 082 (test client marker) is not applied');
  }
  for (const c of await one('SELECT id, org_id, slug, is_test_client FROM customers WHERE id = $1 OR (org_id = $2 AND slug = $3)',
    [customerId, ORG, contract.customer.slug])) {
    if (c.id !== customerId || c.org_id !== ORG || c.slug !== contract.customer.slug || !c.is_test_client) {
      fail(`customer ${c.id} clashes with the reserved test client`);
    }
  }
  const emails = people.map((p) => p.email);
  const ids = people.map((p) => p.id);
  const clashes = await one(`
    SELECT 'website account ' || id AS what FROM better_auth."user"
      WHERE (email = ANY($1::text[]) OR id = ANY($2::text[]))
        AND (id, email) NOT IN (SELECT * FROM unnest($2::text[], $1::text[]))
    UNION ALL SELECT 'client membership ' || id FROM customer_users
      WHERE (email = ANY($1::citext[]) OR auth_subject = ANY($2::text[])) AND customer_id <> $3
    UNION ALL SELECT 'client membership with a real address ' || id FROM customer_users
      WHERE customer_id = $3 AND email::text NOT LIKE '%@greatstone-test.invalid'
    UNION ALL SELECT 'staff account ' || id FROM users
      WHERE (email = ANY($1::citext[]) OR auth_subject = ANY($2::text[]))
        AND (org_id <> $4 OR NOT (email = ANY($5::citext[])))`,
  [emails, ids, customerId, ORG, staff.map((s) => s.email)]);
  if (clashes.length) fail(`${clashes.map((c) => c.what).join(', ')} is outside the test client`);
}

async function seedPeople(client, hash) {
  await client.query(`INSERT INTO customers (id, org_id, slug, name, domain, notes, metadata, is_test_client)
    VALUES ($1, $2, $3, $4, $5, 'TEST DATA: reset by scripts/reset-test-client.mjs (GRE-2645).', '{"test_client": true}', true)
    ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, domain = EXCLUDED.domain, notes = EXCLUDED.notes,
      metadata = EXCLUDED.metadata, is_test_client = true, deleted_at = NULL`,
  [customerId, ORG, contract.customer.slug, contract.customer.name, contract.customer.domain]);
  for (const p of people) {
    await client.query(`INSERT INTO better_auth."user" (id, name, email, "emailVerified") VALUES ($1, $2, $3, true)
      ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, "emailVerified" = true, "updatedAt" = now()`, [p.id, p.name, p.email]);
    await client.query('DELETE FROM better_auth."session" WHERE "userId" = $1', [p.id]);
    await client.query(`DELETE FROM better_auth."account" WHERE "userId" = $1`, [p.id]);
    await client.query(`INSERT INTO better_auth."account" (id, "accountId", "providerId", "userId", password)
      VALUES ($1, $2, 'credential', $2, $3)`, [randomUUID(), p.id, hash]);
  }
  for (const s of staff) {
    await client.query(`INSERT INTO users (org_id, email, full_name, role, auth_subject, is_active)
      VALUES ($1, $2, $3, $4, $5, true)
      ON CONFLICT (org_id, email) DO UPDATE SET full_name = EXCLUDED.full_name, role = EXCLUDED.role,
        auth_subject = EXCLUDED.auth_subject, is_active = true, deleted_at = NULL`, [ORG, s.email, s.name, s.role, s.id]);
  }
  for (const c of clients) {
    await client.query(`INSERT INTO customer_users (org_id, customer_id, email, full_name, role, auth_subject, is_primary)
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      ON CONFLICT (org_id, customer_id, email) DO UPDATE SET full_name = EXCLUDED.full_name, role = EXCLUDED.role,
        auth_subject = EXCLUDED.auth_subject, is_primary = EXCLUDED.is_primary, deleted_at = NULL`,
    [ORG, customerId, c.email, c.name, c.role, c.id, c === clients[0]]);
  }
}

// One open team round: Alpha and Beta are its teams, the six client users are invited and nobody has started.
async function seedRound(client) {
  await client.query('DELETE FROM interview.engagement WHERE customer_id = $1', [customerId]);
  await client.query(`INSERT INTO interview.engagement (id, client_name, status, customer_id, org_id, mode, seat_total,
      target_minutes, allowed_email_domains)
    VALUES ($1, $2, 'draft', $3, $4, 'team', 6, 20, ARRAY[$5])`,
  [IDS.round, contract.customer.name, customerId, ORG, contract.customer.domain]);
  await client.query(`INSERT INTO interview.org_unit (id, engagement_id, parent_id, name, kind) VALUES
    ($1, $4, NULL, $5, 'organisation'), ($2, $4, $1, $6, 'team'), ($3, $4, $1, $7, 'team')`,
  [IDS.root, IDS.alpha, IDS.beta, IDS.round, contract.customer.name, contract.teams[0].name, contract.teams[1].name]);
  const { rows: [pack] } = await client.query(`INSERT INTO interview.context_pack (engagement_id, version, content, status, approved_by)
    VALUES ($1, 1, $2, 'approved', 'scripts/reset-test-client.mjs') RETURNING id`, [IDS.round, JSON.stringify({
    company_background: 'Greatstone Test Client is test data for checking the website. It is not a real company.',
    scope: 'A short test interview about how the team works.',
  })]);
  await client.query(`UPDATE interview.engagement SET status = 'active', context_pack_id = $2, context_pack_version = 1,
    default_unit_id = $3 WHERE id = $1`, [IDS.round, pack.id, IDS.alpha]);
  for (const c of clients) {
    await client.query(`INSERT INTO interview.employee (engagement_id, unit_id, name, email, portal_role, status)
      VALUES ($1, $2, $3, $4, $5, 'invited')`,
    [IDS.round, c.team === 'alpha' ? IDS.alpha : IDS.beta, c.name, c.email, c.role === 'admin' ? 'client_admin' : 'employee']);
  }
}

// What GSAM shares with the client: Shared items only (Internal items never leave GSAM), an open document
// request and a published deliverable. GRE-2646 makes GSAM push the same view.
export function deepDiveSnapshot(now = new Date().toISOString()) {
  const item = (id, key, title, type = 'deep_dive_stream') => ({ id, type, key, title, summary: 'TEST DATA', status: 'active',
    fields: {}, parentId: type === 'deep_dive' ? null : 'test-dd', updatedAt: now });
  return {
    schema: 'gs-deep-dive-sync-v2', organisationId: customerId, tenantId: IDS.tenant,
    tenantName: contract.customer.name, generatedAt: now,
    engagementStage: { stageId: IDS.stage, key: 'deep-dive', name: 'Deep dive', kind: 'working', updatedAt: now },
    engagementStageMissing: null,
    items: [item('test-dd', 'DD-TEST', 'Test Deep Dive (TEST DATA)', 'deep_dive'),
      item('test-shared-1', 'DD-TEST-1', 'Shared item: how work arrives (TEST DATA)'),
      item('test-shared-2', 'DD-TEST-2', 'Shared item: where time goes (TEST DATA)')],
    files: [],
    documentRequests: [{ id: IDS.request, title: 'Please send your current process map (TEST DATA)', note: null,
      itemIds: ['test-shared-1'], status: 'open', receivedAt: null, createdAt: now }],
    deliverables: [{ id: IDS.deliverable, title: TITLES.published, version: 1, status: 'published', publishedAt: now, acceptedAt: null }],
    findings: [], opportunities: [], kpis: [],
  };
}

async function seedDeepDive(client) {
  await client.query('DELETE FROM deep_dive_answers WHERE customer_id = $1', [customerId]);
  await client.query(`INSERT INTO deep_dive_tenant_links (tenant_id, customer_id, org_id) VALUES ($1, $2, $3)
    ON CONFLICT (tenant_id) DO NOTHING`, [IDS.tenant, customerId, ORG]);
  await client.query(`INSERT INTO deep_dive_org_snapshots (customer_id, org_id, snapshot) VALUES ($1, $2, $3)
    ON CONFLICT (customer_id) DO UPDATE SET snapshot = EXCLUDED.snapshot`,
  [customerId, ORG, JSON.stringify(deepDiveSnapshot())]);
}

// Portal documents cannot be deleted, so keep one draft and one published deliverable, adding them when missing.
// Test Staff One approves for the length of this transaction only.
async function seedDeliverables(client) {
  const doc = (status, title) => client.query(`SELECT id FROM portal_documents
    WHERE customer_id = $1 AND kind = 'deep_dive' AND title = $2 AND status = $3 LIMIT 1`, [customerId, title, status]);
  const insert = async (title) => (await client.query(`INSERT INTO portal_documents
      (org_id, customer_id, kind, title, summary, body, action, created_by)
    VALUES ($1, $2, 'deep_dive', $3, 'TEST DATA for checking the client hub.',
      '{"sections":[{"id":"s1","title":"Test","html":"<p>TEST DATA. Not a real deliverable.</p>"}]}', 'none', $4)
    RETURNING id`, [ORG, customerId, title, staff[0].id])).rows[0].id;
  if (!(await doc('draft', TITLES.draft)).rows.length) await insert(TITLES.draft);
  if ((await doc('published', TITLES.published)).rows.length) return;
  const id = await insert(TITLES.published);
  await client.query("UPDATE portal_documents SET status = 'pending_approval' WHERE id = $1", [id]);
  const { rows: [{ content_sha256: sha }] } = await client.query('SELECT content_sha256 FROM portal_documents WHERE id = $1', [id]);
  const { rowCount: added } = await client.query(`INSERT INTO portal_approvers (auth_user_id, label)
    VALUES ($1, 'Test client reset (GRE-2645)') ON CONFLICT (auth_user_id) DO NOTHING`, [staff[0].id]);
  await client.query("SELECT set_config('request.jwt.claims', $1, true)",
    [JSON.stringify({ sub: staff[0].id, email: staff[0].email, email_verified: true })]);
  await client.query('SELECT portal_approve_and_publish($1::uuid, $2::text, $3::text)', [id, sha, 'GRE-2645 test client reset']);
  await client.query("SELECT set_config('request.jwt.claims', '', true)");
  if (added) await client.query('DELETE FROM portal_approvers WHERE auth_user_id = $1', [staff[0].id]);
}

// A won quote, and its confirmed order with an invoice number, paid in Stripe test mode: the real test-mode
// customer, invoice and payment intent ids (the invoice id is on the quote's metadata).
async function seedCommerce(client, billing) {
  await client.query('UPDATE customers SET stripe_customer_id = $2 WHERE id = $1', [customerId, billing.customer]);
  await client.query('DELETE FROM orders WHERE customer_id = $1', [customerId]);
  await client.query('DELETE FROM quotes WHERE customer_id = $1', [customerId]);
  const buyer = (await client.query('SELECT id FROM customer_users WHERE customer_id = $1 AND email = $2',
    [customerId, clients[0].email])).rows[0].id;
  const { rows: [quote] } = await client.query(`INSERT INTO quotes (org_id, reference, customer_id, customer_user_id,
      contact_email, status, source, currency, quoted_total_minor, metadata)
    VALUES ($1, $2, $3, $4, $5, 'won', 'admin', 'GBP', $6, $7) RETURNING id`,
  [ORG, REFERENCES.quote, customerId, buyer, clients[0].email, TOTAL_MINOR,
    JSON.stringify({ test_client: true, stripe_invoice: billing.invoice })]);
  await client.query(`INSERT INTO quote_items (org_id, quote_id, offering_name, qty, captured_price_minor, currency)
    VALUES ($1, $2, 'Deep Dive (TEST DATA)', 1, $3, 'GBP')`, [ORG, quote.id, TOTAL_MINOR]);
  const { rows: [order] } = await client.query(`INSERT INTO orders (org_id, reference, quote_id, customer_id, customer_user_id,
      customer_email, status, currency, subtotal_minor, total_minor, invoice_number, stripe_payment_intent, placed_at)
    VALUES ($1, $2, $3, $4, $5, $6, 'confirmed', 'GBP', $9, $9, $7, $8, now()) RETURNING id`,
  [ORG, REFERENCES.order, quote.id, customerId, buyer, clients[0].email, REFERENCES.invoice, billing.paymentIntent, TOTAL_MINOR]);
  await client.query(`INSERT INTO order_items (org_id, order_id, offering_name, qty, unit_price_minor, line_total_minor, currency)
    VALUES ($1, $2, 'Deep Dive (TEST DATA)', 1, $3, $3, 'GBP')`, [ORG, order.id, TOTAL_MINOR]);
}

// The database half of the reset, inside a transaction the caller opened. Stripe is the caller's: billing is the
// { customer, invoice, paymentIntent } it found or made, and passwordHash is Better Auth's hashPassword output.
// The staging owner-import function runs this as netlifydb_owner (test-client-reset mode, GRE-7002).
export async function applyTestClientReset(client, { passwordHash, billing }) {
  await preflight(client);
  const before = await fingerprint(client);
  await seedPeople(client, passwordHash);
  await seedRound(client);
  await seedDeepDive(client);
  await seedDeliverables(client);
  await seedCommerce(client, billing);
  if (await fingerprint(client) !== before) throw new Error('Refused: the reset changed rows outside the test client');
  return { customerId, staff: staff.length, clients: clients.length, round: IDS.round };
}

export async function resetTestClient({ client, password, stripe }) {
  assertStripeTestKey(stripe?.key);
  let billing;
  let out;
  await client.query('BEGIN');
  try {
    await preflight(client);
    // After the database checks pass, so a refused reset writes nothing to Stripe either.
    billing = await ensureTestClientBilling(stripe);
    out = await applyTestClientReset(client, { passwordHash: await hashPassword(password), billing });
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
  return { ...out, stripe: billing };
}

export function ensureTestClientBilling(stripe) {
  return ensureStripeTestBilling({ key: stripe.key, fetchImpl: stripe.fetchImpl, buyer: {
    customerId, email: clients[0].email, name: contract.customer.name,
  }, invoice: { reference: REFERENCES.invoice, amountMinor: TOTAL_MINOR, currency: 'gbp', description: 'Deep Dive (TEST DATA)' } });
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  (async () => {
    const target = checkTarget(process.env, process.argv.slice(2));
    const client = new pg.Client({ connectionString: target.url });
    await client.connect();
    try {
      const out = await resetTestClient({ client, password: target.password, stripe: { key: target.stripeKey } });
      process.stdout.write(`Reset ${out.customerId} on ${target.site}: ${out.staff} staff, ${out.clients} client users, open round ${out.round}; `
        + `Stripe test ${out.stripe.customer}, ${out.stripe.invoice}, ${out.stripe.paymentIntent}\n`);
    } finally {
      await client.end();
    }
  })().catch((error) => {
    process.stderr.write(`Test client reset failed: ${error.message}\n`);
    process.exitCode = 1;
  });
}
