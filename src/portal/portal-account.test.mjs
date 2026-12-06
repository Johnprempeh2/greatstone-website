import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadPortalAccount, nextPortalAccount } from './portal-account.mjs';

test('GRE-7592: the portal page reads the account through the guarded check, with a retry state', () => {
  const portal = readFileSync(new URL('./Portal.jsx', import.meta.url), 'utf8');
  assert.match(portal, /loadPortalAccount\(/);
  assert.match(portal, /account\.error\) return .*<LoadFailed onRetry=/);
  assert.doesNotMatch(portal, /getSession\(\)\.then|getCustomerProfile\(\)\.then/, 'an unguarded read leaves "Checking…" up for good');
});

const session = { id: 's', user: { email: 'client-alpha-one@greatstone-test.invalid' } };
const profile = { customer: { id: 'c', name: 'Greatstone Test Client' } };
const noWait = async () => {};
const sequence = (...steps) => { let i = 0; return () => { const step = steps[Math.min(i++, steps.length - 1)]; return typeof step === 'function' ? step() : step; }; };

test('GRE-7592: a session check that fails on arrival is tried again and the document opens', async () => {
  const checkSession = sequence(() => Promise.reject(new TypeError('Failed to fetch')), { session });
  const account = await loadPortalAccount({ checkSession, loadProfile: async () => ({ data: profile }), wait: noWait });
  assert.deepEqual(account, { session, profile });
});

test('GRE-7592: a session check that never answers ends in a retry state, not "Checking…" for good', async () => {
  let calls = 0;
  const account = await loadPortalAccount({ checkSession: () => { calls += 1; return new Promise(() => {}); },
    loadProfile: async () => ({ data: profile }), wait: noWait, timeoutMs: 5 });
  assert.deepEqual(account, { error: true });
  assert.equal(calls, 3);
});

test('a rate-limited or failed check is not read as signed out', async () => {
  const checkSession = sequence({ session: null, error: { status: 429 } }, { session: null, error: { status: 502 } }, { session });
  const account = await loadPortalAccount({ checkSession, loadProfile: async () => ({ data: profile }), wait: noWait });
  assert.deepEqual(account, { session, profile });
});

test('a failed profile read is tried again, not shown as "not a client account"', async () => {
  const loadProfile = sequence({ data: null, error: { message: 'Account service unavailable.' } }, { data: profile });
  const account = await loadPortalAccount({ checkSession: async () => ({ session }), loadProfile, wait: noWait });
  assert.deepEqual(account, { session, profile });
});

test('signed out and not-a-client answers are taken at once', async () => {
  let profileCalls = 0;
  assert.deepEqual(await loadPortalAccount({ checkSession: async () => ({ session: null }),
    loadProfile: async () => { profileCalls += 1; return { data: profile }; }, wait: noWait }), { session: null });
  assert.equal(profileCalls, 0);
  assert.deepEqual(await loadPortalAccount({ checkSession: async () => ({ session }), loadProfile: async () => ({ data: null }),
    wait: noWait }), { session, profile: null });
});

test('retries wait 1 s then 4 s, and give up after three tries', async () => {
  const waits = [];
  const account = await loadPortalAccount({ checkSession: async () => ({ error: { status: 503 } }),
    loadProfile: async () => ({ data: profile }), wait: async (ms) => { waits.push(ms); } });
  assert.deepEqual(account, { error: true });
  assert.deepEqual(waits, [1000, 4000]);
});

test('a failed background re-check keeps the account on screen', () => {
  const shown = { session, profile };
  assert.equal(nextPortalAccount(shown, { error: true }), shown);
  assert.deepEqual(nextPortalAccount(undefined, { error: true }), { error: true });
  assert.deepEqual(nextPortalAccount(shown, { session: null }), { session: null });
});
