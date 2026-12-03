// A guest quote on a database whose organisation arrived after 007 (GRE-6666, migration 079_org_settings_seed).
// Staging gre3833 was migrated empty and filled afterwards, so 007's seed found no organisation and left
// org_settings empty: the catalogue showed £112 at its 1.30 fallback, and /api/request-quote answered 503 with only
// "failed (Error)" in the log. This replays that order on a throwaway real Postgres (lib/postgres.mjs): migrate to 078
// with no organisation, add the organisation and a USD-priced variant, then send a guest quote through the handler as
// anon only (lib/request-pool.mjs), before and after 079. Without the Postgres server binaries the suite is skipped.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import pg from 'pg';
import { startPostgres, skip, MIGRATIONS } from './lib/postgres.mjs';
import { requestPool } from './lib/request-pool.mjs';
import { makeRequestQuoteHandler } from '../functions/request-quote.mjs';

const ORG = '11111111-1111-4111-8111-111111111111';
const OFF = '0f000000-0000-4000-8000-000000000001';
const VAR = '0e000000-0000-4000-8000-000000000001';

let db, pool;
const owner = (sql) => {
  const r = db.psql(sql);
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim();
};
const send = async () => {
  const logs = [];
  const p = requestPool(pool, ['anon', 'authenticated']);
  const handler = makeRequestQuoteHandler({ pool: () => p, verify: async () => null, log: (line) => logs.push(line),
    store: () => { throw new Error('no PO in these tests'); } });
  const response = await handler(new Request('https://site.example.test/api/request-quote', {
    method: 'POST', headers: { 'x-nf-client-connection-ip': '203.0.113.1' },
    body: JSON.stringify({ items: [{ variantId: VAR, quantity: 1 }], poReference: 'TEST-PO',
      contact: { name: 'Test Person', email: 'buyer@example.test', company: 'Test Company' } }),
  }));
  return { response, logs, roles: [...new Set(p.used)] };
};

before(async () => {
  if (skip) return;
  db = startPostgres('quote-org-settings-seed');
  await db.migrate('078');
  // the staging order: the organisation and catalogue arrive after every migration has run
  owner(`INSERT INTO organisations (id, slug, name) VALUES ('${ORG}', 'test-org', 'Test org');
    INSERT INTO offerings (id, org_id, type, slug, name, status) VALUES ('${OFF}', '${ORG}', 'service', 'test-published', 'Test Published', 'published');
    INSERT INTO offering_variants (id, org_id, offering_id, name, base_price_minor, currency) VALUES ('${VAR}', '${ORG}', '${OFF}', 'Test Variant', 14500, 'USD');`);
  pool = new pg.Pool({ connectionString: db.url });
});

after(async () => { await pool?.end(); db?.stop(); });

test('before 079: no settings row, so the guest quote is refused and the log names the cause', { skip }, async () => {
  assert.equal(owner('SELECT count(*) FROM org_settings;'), '0');
  const { response, logs } = await send();
  assert.equal(response.status, 503);
  assert.deepEqual(logs, ['request-quote: failed (Error: FX rate unavailable)']);
  assert.equal(owner('SELECT count(*) FROM quotes;'), '0');
});

test('after 079: the guest quote saves as anon and returns its reference, at the price the catalogue shows', { skip }, async () => {
  await db.migrate();
  assert.equal(owner('SELECT usd_to_gbp_display_rate FROM org_settings;'), '1.300000');
  const { response, logs, roles } = await send();
  assert.equal(response.status, 200, `${await response.clone().text()} ${logs.join(' ')}`);
  const { id, reference } = await response.json();
  assert.match(reference, /^Q-\d{4}-\d{6}$/);
  assert.deepEqual(roles, ['anon']);
  assert.equal(owner(`SELECT reference || '|' || currency || '|' || indicative_total_minor || '|' || po_reference FROM quotes WHERE id = '${id}';`),
    `${reference}|GBP|11200|TEST-PO`); // USD 145.00 / 1.30 = £111.54, whole pound: £112, as the catalogue shows
  assert.equal(owner(`SELECT count(*) FROM quote_items WHERE quote_id = '${id}' AND captured_price_minor = 11200;`), '1');
});

test('079 changes nothing where the settings row exists: a rate staff set stays', { skip }, async () => {
  owner('UPDATE org_settings SET usd_to_gbp_display_rate = 1.25;');
  owner(readFileSync(join(MIGRATIONS, '079_org_settings_seed', 'migration.sql'), 'utf8'));
  assert.equal(owner('SELECT count(*) || \'|\' || min(usd_to_gbp_display_rate) FROM org_settings;'), '1|1.250000');
});
