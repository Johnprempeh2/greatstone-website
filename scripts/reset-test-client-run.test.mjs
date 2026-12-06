import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { TARGETS, readAgentSecret, runTestClientReset } from './reset-test-client-run.mjs';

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

test('any target but staging or live is refused before a secret is read or a step runs', async () => {
  assert.deepEqual(TARGETS, { staging: 'gre3833-next-db-staging', live: 'greatstone-home' });
  for (const target of [undefined, '', 'production', 'greatstone-home', 'gre3833-next-db-staging', 'toString']) {
    const h = harness();
    try {
      await assert.rejects(runTestClientReset({ target, ...h.opts }), /not an allowed target/);
      assert.deepEqual(h.calls, { secrets: [], exec: [], payload: 0 });
    } finally { h.done(); }
  }
});

test('live needs a phase and staging takes none, refused before a secret is read or a step runs', async () => {
  for (const [target, phase, error] of [['live', undefined, /--phase prepare or --phase apply/],
    ['live', 'deploy', /--phase prepare or --phase apply/], ['live', 'all', /--phase prepare or --phase apply/],
    ['staging', 'prepare', /for --target live only/]]) {
    const h = harness();
    try {
      await assert.rejects(runTestClientReset({ target, phase, ...h.opts }), error);
      assert.deepEqual(h.calls, { secrets: [], exec: [], payload: 0 });
    } finally { h.done(); }
  }
});

test('live prepare opens a 45-minute window and leaves it open for John\'s Deploy; it never deploys', async () => {
  const h = harness();
  const args = [];
  try {
    const exec = (cmd, a, env) => { args.push(a); return h.opts.exec(cmd, a, env); };
    const out = await runTestClientReset({ target: 'live', phase: 'prepare', ...h.opts, exec });
    assert.equal(out.site, 'greatstone-home');
    assert.deepEqual(h.calls.secrets, ['netlify-pat', 'stripe_secret_key'], 'every grant is checked before the window opens');
    assert.deepEqual(h.calls.exec, ['prepare']);
    assert.equal(h.calls.payload, 0);
    assert.deepEqual(args[0].slice(-4), ['--site', 'greatstone-home', '--minutes', '45']);
  } finally { h.done(); }
});

test('a failed live prepare is cleared at once', async () => {
  const h = harness('prepare');
  try {
    await assert.rejects(runTestClientReset({ target: 'live', phase: 'prepare', ...h.opts }), /Step 1 \(prepare\) failed/);
    assert.deepEqual(h.calls.exec, ['prepare', 'clear']);
  } finally { h.done(); }
});

test('live apply runs payload, dry run and apply, then clears; it never prepares or deploys', async () => {
  const h = harness();
  try {
    const out = await runTestClientReset({ target: 'live', phase: 'apply', ...h.opts });
    assert.equal(out.site, 'greatstone-home');
    assert.deepEqual(h.calls.exec, ['dry-run', 'apply', 'clear']);
    assert.ok(!existsSync(join(h.scratch, 'test-client-reset.json')), 'the payload is removed');
    assert.ok(readFileSync(out.passwordFile, 'utf8').length >= 16);
  } finally { h.done(); }
});

test('a live apply that fails (for example a window that already closed) still clears', async () => {
  const h = harness('dry-run');
  try {
    await assert.rejects(runTestClientReset({ target: 'live', phase: 'apply', ...h.opts }), /Step 2 \(dry run\) failed/);
    assert.deepEqual(h.calls.exec, ['dry-run', 'clear']);
    assert.ok(!existsSync(join(h.scratch, 'test-client-reset.json')));
  } finally { h.done(); }
});

test('staging runs the five steps in order, then closes the window', async () => {
  const h = harness();
  try {
    const out = await runTestClientReset({ target: 'staging', ...h.opts });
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
    await assert.rejects(runTestClientReset({ target: 'staging', ...h.opts }), /Step 4 \(dry run\) failed/);
    assert.deepEqual(h.calls.exec, ['prepare', 'deploy', 'dry-run', 'clear']);
    assert.ok(!existsSync(join(h.scratch, 'test-client-reset.json')));
  } finally { h.done(); }
});

test('a missing secret grant stops the run before any step', async () => {
  const h = harness();
  try {
    const readSecret = async (key) => { if (key === 'stripe_secret_key') throw new Error('Cannot read stripe_secret_key (403)'); return 'x'; };
    await assert.rejects(runTestClientReset({ target: 'staging', ...h.opts, readSecret }), /stripe_secret_key/);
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
