// GRE-7589: the test client (client-alpha-one@greatstone-test.invalid) never reaches Resend from any send path.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SKIPPED_TEST_RECIPIENT, isTestRecipient, dropTestRecipients } from './test-recipients.mjs';
import { sendEmail } from './front-door-leads.mjs';
import { resendSend } from './portal-receipt.mjs';
import { interviewMailer } from '../interview/side-effects.mjs';
import { licenceMailer } from '../admin-bridge-write.mjs';
import { sendAuthMail } from '../better-auth.mjs';

const TEST_CLIENT = 'client-alpha-one@greatstone-test.invalid';
const ENV = { RESEND_API_KEY: 're_test', RESEND_FROM: 'Greatstone <hello@example.com>' };

// A fake fetch that counts calls and answers like Resend.
function fakeResend() {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body) });
    return { ok: true, status: 200, json: async () => ({ id: 'email_1' }) };
  };
  return { calls, fetchImpl };
}

// For send paths that use the global fetch (sendEmail's default), swap it for the fake during fn.
async function withGlobalFetch(fn) {
  const fake = fakeResend();
  const real = globalThis.fetch;
  globalThis.fetch = fake.fetchImpl;
  try { await fn(); } finally { globalThis.fetch = real; }
  return fake.calls;
}

test('isTestRecipient matches only domains ending in .invalid', () => {
  for (const a of [TEST_CLIENT, 'A@X.INVALID', 'Alpha <alpha@greatstone-test.invalid>', 'x@sub.test.invalid.', 'x@invalid'])
    assert.equal(isTestRecipient(a), true, a);
  for (const a of ['ops@greatstoneint.com', 'x@invalid.com', 'x@notinvalid', 'invalid@example.com', '', null, 'no-at-sign.invalid'])
    assert.equal(isTestRecipient(a), false, String(a));
});

test('dropTestRecipients keeps the real ones in the same shape, or null', () => {
  assert.deepEqual(dropTestRecipients([TEST_CLIENT, 'ops@example.com']), ['ops@example.com']);
  assert.equal(dropTestRecipients([TEST_CLIENT]), null);
  assert.equal(dropTestRecipients(TEST_CLIENT), null);
  assert.equal(dropTestRecipients('ops@example.com'), 'ops@example.com');
});

test('sendEmail makes zero Resend calls for the test client and says skipped_test_recipient', async () => {
  const { calls, fetchImpl } = fakeResend();
  assert.deepEqual(await sendEmail({ apiKey: 're_test', to: TEST_CLIENT, subject: 's', text: 't', fetchImpl }),
    { sent: false, skipped: SKIPPED_TEST_RECIPIENT });
  assert.deepEqual(await sendEmail({ apiKey: 're_test', to: [TEST_CLIENT], subject: 's', text: 't', fetchImpl }),
    { sent: false, skipped: SKIPPED_TEST_RECIPIENT });
  assert.equal(calls.length, 0);
});

test('sendEmail drops the test client from a mixed list and still sends to the real address', async () => {
  const { calls, fetchImpl } = fakeResend();
  assert.deepEqual(await sendEmail({ apiKey: 're_test', to: [TEST_CLIENT, 'ops@example.com'], subject: 's', text: 't', fetchImpl }), { sent: true });
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].body.to, ['ops@example.com']);
});

test('resendSend (portal receipts) makes zero Resend calls for the test client', async () => {
  const { calls, fetchImpl } = fakeResend();
  assert.deepEqual(await resendSend({ apiKey: 'k', from: 'f@example.com', to: [TEST_CLIENT], subject: 's', text: 't', fetchImpl }),
    { ok: true, id: null, skipped: SKIPPED_TEST_RECIPIENT });
  assert.equal(calls.length, 0);
  assert.equal((await resendSend({ apiKey: 'k', from: 'f@example.com', to: ['signer@example.com'], subject: 's', text: 't', fetchImpl })).ok, true);
  assert.equal(calls.length, 1);
});

test('interview invite, licence email and password reset make zero Resend calls for the test client', async () => {
  let licence;
  const calls = await withGlobalFetch(async () => {
    assert.equal(await interviewMailer(ENV)({ to: TEST_CLIENT, subject: 'Invite', text: 't' }), false);
    licence = await licenceMailer(ENV)({ to: TEST_CLIENT, reference: 'GS-1', items: [], vendors: [] });
    const saved = { ...process.env };
    Object.assign(process.env, ENV);
    try { await sendAuthMail(TEST_CLIENT, 'Reset your password', 'https://example.com/reset'); } // resolves, no throw
    finally { for (const k of Object.keys(ENV)) if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
  });
  assert.equal(licence, SKIPPED_TEST_RECIPIENT);
  assert.equal(calls.length, 0);
});
