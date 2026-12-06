import { userFromRequest, authIdentity } from './lib/better-auth.mjs';
import { getPool } from './lib/db.mjs';
import { asCustomer, customerStore } from './lib/customer-store.mjs';

const HEADERS = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: HEADERS });
const OPS = new Set(['ensure', 'profile', 'members', 'engagements', 'invite-requests', 'request-invite', 'order-keys', 'orders', 'org-orders', 'quotes', 'org-quotes', 'invoice', 'update-profile', 'update-company']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// pg returns BIGINT as text; the existing store calculations expect safe JavaScript numbers.
// pg returns timestamps as Date objects: pass them through untouched so JSON keeps the ISO string
// (walking a Date's entries turned every placed_at and created_at into {}, GRE-7593).
export function moneyNumbers(value) {
  if (value instanceof Date) return value;
  if (Array.isArray(value)) return value.map(moneyNumbers);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => {
    if (key.endsWith('_minor') && typeof item === 'string' && Number.isSafeInteger(Number(item))) return [key, Number(item)];
    return [key, moneyNumbers(item)];
  }));
  return value;
}

export function makeCustomerStoreHandler({ pool = getPool, query = customerStore, verify, log = console.error } = {}) {
  return async (req) => {
    if (req.method !== 'POST') return json({ error: 'Use POST.' }, 405);
    let body;
    try { body = await req.json(); } catch { return json({ error: 'Invalid request.' }, 400); }
    const { op, args = {} } = body || {};
    if (!OPS.has(op) || !args || typeof args !== 'object' || Array.isArray(args)) return json({ error: 'Invalid operation.' }, 400);
    if (op === 'invoice' && !UUID.test(args.orderId || '')) return json({ error: 'Invalid order.' }, 400);
    if (['ensure', 'update-profile', 'update-company'].includes(op)) {
      const fields = op === 'ensure' ? ['companyName', 'fullName'] : op === 'update-profile' ? ['fullName', 'phone'] : ['name', 'domain', 'notes'];
      if (fields.some((key) => args[key] != null && (typeof args[key] !== 'string' || args[key].length > 500)))
        return json({ error: 'Invalid profile details.' }, 400);
      if (op === 'update-company' && !String(args.name || '').trim()) return json({ error: 'Company name required.' }, 400);
    }
    if (op === 'request-invite' && (
      typeof args.email !== 'string' || args.email.length > 320 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(args.email) ||
      !['member', 'admin'].includes(args.role) ||
      ['fullName', 'note'].some((key) => args[key] != null && (typeof args[key] !== 'string' || args[key].length > 500))
    )) return json({ error: 'Invalid invitation details.' }, 400);
    try {
      const user = await userFromRequest(req, verify);
      if (!user?.id || !UUID.test(user.id)) return json({ error: 'Session expired. Sign in again.' }, 401);
      const db = pool();
      if (!db) return json({ error: 'Account service unavailable.' }, 503);
      const identity = authIdentity(user);
      const data = await asCustomer(db, identity, (client) => query(client, op, { ...args, subject: identity.id }));
      return json({ data: moneyNumbers(data) });
    } catch (error) {
      if (error?.code === '23505') return json({ error: 'A request for this email is already pending.', code: '23505' }, 409);
      log('customer-store: request failed (' + (error?.code || error?.name || 'error') + ')');
      return json({ error: 'Account service unavailable. Please try again.' }, 503);
    }
  };
}

export default makeCustomerStoreHandler();
export const config = { path: '/api/customer-store' };
