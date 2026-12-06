// GRE-7002: the payload for the owner importer's test-client-reset mode, for a site whose write role only a deploy
// has (gre3833-next-db-staging). It does the Stripe test-mode half of the reset here (found again by metadata, so a
// second run makes nothing new) and writes { passwordHash, billing } to a new file in run scratch, mode 0600.
// Step 1 of `npm run test-client:reset -- --target staging` (scripts/reset-test-client-run.mjs), which runs the
// whole reset; run that, not this file by hand.
//
// Prints the Stripe object ids only; never the password, its hash or the key.
import { realpathSync, writeFileSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { hashPassword } from 'better-auth/crypto';
import { validateTestClientReset } from '../netlify/functions/lib/owner-import.mjs';
import { ensureTestClientBilling } from './reset-test-client.mjs';
import { assertStripeTestKey } from './test-client-stripe.mjs';

export function scratchPath(value, scratch) {
  if (!scratch) throw new Error('GSAM_RUN_SCRATCH_DIR is required');
  const root = realpathSync(scratch);
  const path = resolve(value || '');
  if (!path.startsWith(root + sep)) throw new Error('--out must be inside run scratch');
  return path;
}

export async function buildTestClientResetPayload({ password, stripe }) {
  if ((password || '').length < 16) throw new Error('Refused: TEST_CLIENT_PASSWORD needs 16 or more characters');
  assertStripeTestKey(stripe?.key);
  const { customer, invoice, paymentIntent } = await ensureTestClientBilling(stripe);
  return validateTestClientReset({ passwordHash: await hashPassword(password), billing: { customer, invoice, paymentIntent } });
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  (async () => {
    const { values } = parseArgs({ options: { out: { type: 'string' } } });
    const out = scratchPath(values.out, process.env.GSAM_RUN_SCRATCH_DIR);
    const payload = await buildTestClientResetPayload({ password: process.env.TEST_CLIENT_PASSWORD,
      stripe: { key: process.env.TEST_CLIENT_STRIPE_KEY } });
    writeFileSync(out, JSON.stringify(payload), { mode: 0o600, flag: 'wx' });
    const { customer, invoice, paymentIntent } = payload.billing;
    process.stdout.write(`Payload written. Stripe test ${customer}, ${invoice}, ${paymentIntent}\n`);
  })().catch((error) => {
    process.stderr.write(`Test client reset payload failed: ${error.message}\n`);
    process.exitCode = 1;
  });
}
