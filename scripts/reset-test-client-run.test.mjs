import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { TARGETS, readAgentSecret, resetStagingTestClient } from './reset-test-client-run.mjs';

const BILLING = { customer: 'cus_fake', invoice: 'in_fake', paymentIntent: 'pi_fake' };

function harness(failAt) {
  const scratch = mkdtempSync(join(tmpdir(), 'tc-reset-'));
  const calls = { secrets: [], exec: [], payload: 0 };
  const opts = {
    env: { GSAM_RUN_SCRATCH_DIR: scratch, PATH: process.env.PATH },
    readSecret: async (key) => { calls.secrets.push(key); return `${key}-value`; },
    buildPayload: async () => { calls.payload += 1; return { passwordHash: 'h', billing: BILLING }; },
    checkout: () => {},
    exec: (cmd, args, env) => {
      const name = args.includes('submit') ? args[args.indexOf('--action') + 1] : args.at(-1) === 'deploy:rehearse' ? 'deploy' : args[1];
      calls.exec.push(name);
      assert.equal(env.NETLIFY_AUTH_TOKEN, 'netlify-pat-value');
      assert.ok(!args.some((a) => a.includes('-value')), 'no key on a command line');
      return name === failAt ? 1 : 0;
    },
    log: () => {},
  };
  return { scratch, calls, opts, done: () => rmSync(scratch, { recursive: true, force: true }) };
}

test('any target but staging is refused before a secret is read or a step runs', async () => {
  assert.deepEqual(Object.keys(TARGETS), ['staging'], 'live is added only after John\'s website go-live card');
  for (const target of [undefined, '', 'live', 'production', 'greatstone-home', 'gre3833-next-db-staging', 'toString']) {
    const h = harness();
    try {
      await assert.rejects(resetStagingTestClient({ target, ...h.opts }), /not an allowed target .*go-live card/);
      assert.deepEqual(h.calls, { secrets: [], exec: [], payload: 0 });
    } finally { h.done(); }
  }
});

test('staging runs the five steps in order, then closes the window', async () => {
  const h = harness();
  try {
    const out = await resetStagingTestClient({ target: 'staging', ...h.opts });
    assert.equal(out.site, 'gre3833-next-db-staging');
    assert.deepEqual(h.calls.secrets, ['netlify-pat', 'stripe_secret_key']);
    assert.deepEqual(h.calls.exec, ['prepare', 'deploy', 'dry-run', 'apply', 'clear']);
    assert.ok(!existsSync(join(h.scratch, 'test-client-reset.json')), 'the payload is removed');
    assert.ok(readFileSync(out.passwordFile, 'utf8').length >= 16);
  } finally { h.done(); }
});

test('the first failing step stops the run with its name, and the window is still closed', async () => {
  const h = harness('dry-run');
  try {
    await assert.rejects(resetStagingTestClient({ target: 'staging', ...h.opts }), /Step 4 \(dry run\) failed/);
    assert.deepEqual(h.calls.exec, ['prepare', 'deploy', 'dry-run', 'clear']);
    assert.ok(!existsSync(join(h.scratch, 'test-client-reset.json')));
  } finally { h.done(); }
});

test('a missing secret grant stops the run before any step', async () => {
  const h = harness();
  try {
    const readSecret = async (key) => { if (key === 'stripe_secret_key') throw new Error('Cannot read stripe_secret_key (403)'); return 'x'; };
    await assert.rejects(resetStagingTestClient({ target: 'staging', ...h.opts, readSecret }), /stripe_secret_key/);
    assert.deepEqual(h.calls.exec, []);
    assert.equal(h.calls.payload, 0);
  } finally { h.done(); }
});

test('readAgentSecret uses the agent secret path and never echoes the value on failure', async () => {
  const seen = [];
  const fetchImpl = async (url, init) => { seen.push([url, init.method, init.headers.Authorization]);
    return { ok: true, status: 200, json: async () => ({ key: 'stripe_secret_key', value: 'sk_test_x' }) }; };
  const env = { GSAM_API_URL: 'https://gsam.example:3100/api/', GSAM_API_KEY: 'agent-key' };
  assert.equal(await readAgentSecret('stripe_secret_key', { env, fetchImpl }), 'sk_test_x');
  assert.deepEqual(seen, [['https://gsam.example:3100/api/agents/me/secrets/stripe_secret_key/value', 'POST', 'Bearer agent-key']]);
  const denied = async () => ({ ok: false, status: 403, json: async () => ({}) });
  await assert.rejects(readAgentSecret('stripe_secret_key', { env, fetchImpl: denied }), /\(403\): ask Everest to grant/);
  await assert.rejects(readAgentSecret('netlify-pat', { env: {} }), /inside a GSAM agent run/);
});
