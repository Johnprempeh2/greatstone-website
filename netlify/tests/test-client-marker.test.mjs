import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MIGRATIONS, startPostgres, skip } from './lib/postgres.mjs';

test('test-client marker migrates, rolls back, and reapplies without losing the reserved identity', { skip }, async () => {
  const db = startPostgres('test-client-marker');
  const run = (sql) => {
    const result = db.psql(sql);
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  };
  try {
    await db.migrate('080');
    run(`INSERT INTO organisations (id, slug, name) VALUES
      ('11111111-1111-4111-8111-111111111111', 'fixture', 'Fixture');
      INSERT INTO customers (id, org_id, slug, name) VALUES
      ('050a4d9d-ecb2-4e61-ad24-8b35cf8cbbc2', '11111111-1111-4111-8111-111111111111', 'reserved', 'Reserved');`);
    const migration = join(MIGRATIONS, '081_test_client_marker');
    run(readFileSync(join(migration, 'migration.sql'), 'utf8'));
    assert.equal(run('SELECT is_test_client FROM customers;'), 't');
    run(readFileSync(join(migration, 'rollback.sql'), 'utf8'));
    assert.equal(run(`SELECT count(*) FROM information_schema.columns
      WHERE table_name = 'customers' AND column_name = 'is_test_client';`), '0');
    run(readFileSync(join(migration, 'migration.sql'), 'utf8'));
    assert.equal(run('SELECT is_test_client FROM customers;'), 't');
  } finally {
    db.stop();
  }
});
