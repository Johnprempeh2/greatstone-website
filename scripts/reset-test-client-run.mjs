// GRE-7594: reset Greatstone Test Client on staging in one command, from a clean checkout detached at origin/main,
// inside a GSAM agent run on the PC:
//
//   npm run test-client:reset -- --target staging
//
// It reads `netlify-pat` and `stripe_secret_key` through the agent secret path (any agent granted both can run it),
// then runs the five steps of the GRE-2651 runbook in order and stops at the first failure:
//   1. payload   the Stripe test-mode half and a password hash, into run scratch (reset-test-client-payload.mjs)
//   2. prepare   snapshot the database and open the owner-import window (owner-import-run.mjs prepare)
//   3. deploy    a fresh upload, so the window reaches the functions (deploy:rehearse always uploads)
//   4. dry run   owner-import-run.mjs submit --action dry-run
//   5. apply     owner-import-run.mjs submit --action apply
// Once prepare has run, the window is always closed again (clear), whether the reset worked or not.
//
// Live (greatstone-home, GRE-7595) is rare: only when staging cannot show the problem. Only John's Deploy button deploys
// it, so the run is split in two around that deploy:
//
//   npm run test-client:reset -- --target live --phase prepare   (snapshot, open a 45-minute window; then ask Everest
//                                                                 on an Everest task for John's Deploy)
//   npm run test-client:reset -- --target live --phase apply     (after John's Deploy: payload, dry run, apply, clear)
//
// A failed prepare is cleared at once. Apply always clears, so a window that closed before apply ran is cleared too;
// then start again with prepare.
// The test client password is TEST_CLIENT_PASSWORD when set, otherwise a new one; it is written to run scratch
// (mode 0600) for sign-ins in the same run and is never printed. Keys never go on a command line.
import { randomBytes } from 'node:crypto';
import { existsSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import { buildTestClientResetPayload, scratchPath } from './reset-test-client-payload.mjs';

// Live from GRE-7595, after John's website go-live card; its window reaches the functions only through John's Deploy.
export const TARGETS = Object.freeze({ staging: 'gre3833-next-db-staging', live: 'greatstone-home' });
export const LIVE_PHASES = Object.freeze(['prepare', 'apply']);
export const LIVE_MINUTES = '45';

export function resolveTarget(name, phase) {
  if (!Object.hasOwn(TARGETS, name || '')) {
    throw new Error(`Refused: ${name || 'no target'} is not an allowed target. Use --target staging or --target live`);
  }
  if (name === 'live' ? !LIVE_PHASES.includes(phase) : phase !== undefined) {
    throw new Error(name === 'live' ? 'Refused: live needs --phase prepare or --phase apply (John deploys in between)'
      : 'Refused: --phase is for --target live only');
  }
  return TARGETS[name];
}

// The normal agent secret path: POST /api/agents/me/secrets/<key>/value with the run's own agent key.
export async function readAgentSecret(key, { env = process.env, fetchImpl = fetch } = {}) {
  if (!env.GSAM_API_URL || !env.GSAM_API_KEY) throw new Error(`Cannot read ${key}: run this inside a GSAM agent run`);
  const base = env.GSAM_API_URL.replace(/\/+$/, '').replace(/\/api$/, '');
  const response = await fetchImpl(`${base}/api/agents/me/secrets/${encodeURIComponent(key)}/value`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.GSAM_API_KEY}`, ...(env.GSAM_RUN_ID ? { 'X-Paperclip-Run-Id': env.GSAM_RUN_ID } : {}) },
  });
  const body = response.ok ? await response.json().catch(() => null) : null;
  if (!body?.value) throw new Error(`Cannot read ${key} (${response.status}): ask Everest to grant this agent the ${key} secret`);
  return body.value;
}

function run(cmd, args, env) {
  return spawnSync(cmd, args, { stdio: 'inherit', env }).status;
}

function git(args) {
  const out = spawnSync('git', args, { encoding: 'utf8' });
  return out.status === 0 ? out.stdout.trim() : null;
}

// deploy-site.mjs refuses anything else, so check before a window is opened rather than at step 3.
export function checkCheckout(gitImpl = git) {
  if (gitImpl(['status', '--porcelain']) !== '') throw new Error('Refused: the checkout must be clean');
  const head = gitImpl(['rev-parse', 'HEAD']);
  const main = gitImpl(['ls-remote', 'origin', 'refs/heads/main'])?.split(/\s/)[0];
  if (!head || head !== main) throw new Error('Refused: run from a checkout detached at origin main (git fetch, then git checkout --detach origin/main)');
}

export async function runTestClientReset({
  target, phase, env = process.env, readSecret = (key) => readAgentSecret(key, { env }), exec = run,
  buildPayload = buildTestClientResetPayload, checkout = checkCheckout, log = (line) => process.stdout.write(`${line}\n`),
}) {
  const site = resolveTarget(target, phase);
  checkout();
  const scratch = env.GSAM_RUN_SCRATCH_DIR;
  const payloadFile = scratchPath(join(scratch || '', 'test-client-reset.json'), scratch);
  const passwordFile = scratchPath(join(scratch, 'test-client-password'), scratch);
  if (existsSync(payloadFile)) throw new Error(`Refused: ${payloadFile} already exists; remove it first`);
  // Every credential before any step, so a missing grant stops the run before anything is written.
  const netlifyToken = await readSecret('netlify-pat');
  const stripeKey = await readSecret('stripe_secret_key');
  const password = env.TEST_CLIENT_PASSWORD || randomBytes(18).toString('base64url');
  const child = { ...env, NETLIFY_AUTH_TOKEN: netlifyToken };
  const owner = ['scripts/owner-import-run.mjs'];
  const clear = () => {
    if (exec('node', [...owner, 'clear', '--site', site], child) !== 0) {
      log(`Warning: clear failed; run node scripts/owner-import-run.mjs clear --site ${site}`);
    }
  };
  const steps = phase === 'prepare' ? 1 : phase === 'apply' ? 3 : 5;
  const step = async (n, name, fn) => {
    log(`Step ${n} of ${steps}: ${name}`);
    let ok;
    try { ok = await fn(); } catch (error) { throw new Error(`Step ${n} (${name}) failed: ${error.message}`); }
    if (ok === false) throw new Error(`Step ${n} (${name}) failed; see its output above. Later steps did not run.`);
  };
  const submit = (action) => exec('node', [...owner, 'submit', '--site', site, '--mode', 'test-client-reset',
    '--action', action, '--input', payloadFile], child) === 0;
  const payloadStep = (n) => step(n, 'payload', async () => {
    const payload = await buildPayload({ password, stripe: { key: stripeKey } });
    writeFileSync(payloadFile, JSON.stringify(payload), { mode: 0o600, flag: 'wx' });
    writeFileSync(passwordFile, password, { mode: 0o600 });
    const { customer, invoice, paymentIntent } = payload.billing;
    log(`Stripe test ${customer}, ${invoice}, ${paymentIntent}`);
  });
  const done = () => log(`Test client reset on ${site}. Password for the 9 .invalid accounts: ${passwordFile}`);

  if (phase === 'prepare') {
    try {
      await step(1, 'prepare', () => exec('node', [...owner, 'prepare', '--site', site, '--minutes', LIVE_MINUTES], child) === 0);
    } catch (error) {
      clear(); // prepare may fail after the window is set; clear is safe either way
      throw error;
    }
    log(`Window open on ${site} for ${LIVE_MINUTES} minutes. Next: ask Everest on an Everest task for John's Deploy, `
      + 'then run --target live --phase apply inside the window.');
    return { site, passwordFile: null };
  }
  if (phase === 'apply') {
    try {
      await payloadStep(1);
      await step(2, 'dry run', () => submit('dry-run'));
      await step(3, 'apply', () => submit('apply'));
      done();
    } finally {
      rmSync(payloadFile, { force: true });
      clear();
    }
    return { site, passwordFile };
  }

  let opened = false;
  try {
    await payloadStep(1);
    await step(2, 'prepare', () => {
      opened = true; // prepare may fail after the window is set; clear is safe either way
      return exec('node', [...owner, 'prepare', '--site', site, '--minutes', '50'], child) === 0;
    });
    await step(3, 'deploy', () => exec('npm', ['run', 'deploy:rehearse'], child) === 0);
    await step(4, 'dry run', () => submit('dry-run'));
    await step(5, 'apply', () => submit('apply'));
    done();
  } finally {
    rmSync(payloadFile, { force: true });
    if (opened) clear();
  }
  return { site, passwordFile };
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  (async () => {
    const { values } = parseArgs({ options: { target: { type: 'string' }, phase: { type: 'string' } } });
    await runTestClientReset({ target: values.target, phase: values.phase });
  })().catch((error) => {
    process.stderr.write(`Test client reset stopped: ${error.message}\n`);
    process.exitCode = 1;
  });
}
