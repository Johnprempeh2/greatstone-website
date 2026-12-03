// GSAM admin bridge (GRE-2323; commerce, write and refund requests GRE-2354): the staff admin API GSAM calls outward.
//   GET /api/admin/v1/health
//   GET /api/admin/v1/schema            fixed table-existence flags only
//   GET /api/admin/v1/<resource>            list: ?customer=&updatedSince=&cursor=&limit= (customer only where a row has one)
//   GET /api/admin/v1/<resource>/<id>       one row (imports/<id> pages its rows with ?limit=&cursor=)
//   GET /api/admin/v1/fx | /payments?from=&to=
//   GET /api/admin/v1/users?ids=<id,...>    client users by Better Auth id (GRE-2631); create is
//                                           POST /customers/<id>/users (write key)
//   POST/PATCH/DELETE                       the typed write routes (write key) and refund requests (refund_request
//                                           key), in lib/admin-bridge-write.mjs
//   PUT /api/admin/v1/vendors/<id>/activation-steps   a product range's activation steps (write key, GRE-3981)
//   GET /api/admin/v1/access/staff | /access/portal-approvers | /access/clients/<id>/members
//                                           people and access (GRE-4082); the changes are write routes, people only
//   POST/PATCH /api/admin/v1/portal-documents[/<id>[/<action>]]   portal documents (write key, GRE-4081)
//   orders, enquiries, customers, engagements, licences, customer-tiers, portal-acceptances/<id>/resend
//                                           commerce settings (write key, GRE-4782; docs/GSAM-BRIDGE-COMMERCE-SETTINGS.md)
//   GET /api/admin/v1/quotes/<id>/po-document | orders/<id>/po-document   the buyer's PO file, streamed (read key, 073)
//   GET /api/admin/v1/enquiries/fd-<id>/agent-package                     a front door lead's agent package .zip (073)
//   POST /api/admin/v1/invite-requests/<id>/decision                      approve or decline a seat request (write key)
// Every request is signed (lib/admin-bridge-auth.mjs). With GSAM_BRIDGE_KEYS empty every call is refused, so the
// function is safe to deploy before a key exists. A failure returns { error: { code } } only (a write conflict adds
// the current row); the detail goes to the site log, never to the caller.
import { getStore } from '@netlify/blobs';
import { getPool } from './lib/db.mjs';
import { BridgeAuthError, SCHEME, parseAllowedIps, parseBridgeKeys, verifyBridgeRequest } from './lib/admin-bridge-auth.mjs';
import { BridgeRequestError, RESOURCE_NAMES, asBridgeReader, bridgeAccess, bridgeActivityEvents, bridgeFx, bridgeGet, bridgeImport, bridgeList,
  bridgeLeadPackage, bridgePayments, bridgePoDocument, bridgeUsers, listOptions, takesCustomer } from './lib/admin-bridge-store.mjs';
import { buildAgentPackage, packageFolder } from './lib/shared/front-door-package.mjs';
import { zipFiles } from '../../src/lib/package-zip.mjs';
import { WRITE_STATUS, asBridgeWriter, licenceMailer, runRoute, writeRoute } from './lib/admin-bridge-write.mjs';
import { orderFollowUp } from './lib/order-follow-up.mjs';
import { validateSnapshot, validateOrgSnapshot } from './lib/deep-dive-client.mjs';
import { interviewReadRoute, interviewWriteRoute } from './lib/interview/bridge.mjs';
import { interviewMailer, startSynthesisRun } from './lib/interview/side-effects.mjs';
import { SITE_CONTRACT } from '../../next-proof/site-contract.mjs';

const HEADERS = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
const PREFIX = '/api/admin/v1/';
const MAX_BODY_BYTES = 64 * 1024;
const MAX_SNAPSHOT_BYTES = 2 * 1024 * 1024;
// a portal document holds up to 60 sections of html
const MAX_PORTAL_BYTES = 1024 * 1024;
const PORTAL_WRITE = /^\/api\/admin\/v1\/portal-documents(\/[0-9a-f-]{36})?$/i;
const STATUS = {
  bad_key: 401, expired: 401, bad_signature: 401, replay: 401,
  capability_denied: 403, ip_denied: 403, not_found: 404, bad_request: 400, unavailable: 503, ...WRITE_STATUS,
};
const fail = (code) => Response.json({ error: { code } }, { status: STATUS[code] || 503, headers: HEADERS });

function parts(pathname) {
  if (!pathname.startsWith(PREFIX)) return null;
  try { return pathname.slice(PREFIX.length).split('/').map(decodeURIComponent); } catch { return null; }
}

// A file the bridge streams (073): the buyer's PO file, or a front door lead's agent package. Read key.
function fileRoute(p) {
  if (p.length !== 3) return null;
  if ((p[0] === 'quotes' || p[0] === 'orders') && p[2] === 'po-document') return { resource: p[0], id: p[1], file: 'po' };
  if (p[0] === 'enquiries' && p[2] === 'agent-package') return { resource: 'enquiries', id: p[1], file: 'package' };
  return null;
}

const asList = (x) => (Array.isArray(x) ? x : []);
/** The file's answer once the read is audited and committed. The PO bytes come straight from the private store. */
async function fileAnswer(found, blobStore) {
  if (found.kind === 'package') {
    const r = found.row;
    const files = r.agent_package || buildAgentPackage({ intake: { industry: r.industry, company: r.company_name,
      words: asList(r.brand_words), teamSize: r.team_size }, agents: asList(r.agents) });
    if (!files) return null;
    const folder = packageFolder(r.company_name);
    return new Response(zipFiles(files, folder), { headers: { ...HEADERS, 'content-type': 'application/zip',
      'content-disposition': `attachment; filename="${folder}.zip"` } });
  }
  const stream = await blobStore('po-documents').get(found.row.path, { type: 'stream' });
  if (!stream) return null;
  const name = safeName(found.row.name || found.row.path.split('/').pop());
  return new Response(stream, { headers: { ...HEADERS, 'content-type': 'application/octet-stream',
    'content-disposition': `attachment; filename="${name}"` } });
}
const safeName = (name) => String(name || 'purchase-order').replace(/[^\w.-]+/g, '_').replace(/^\.+/, '').slice(-120) || 'purchase-order';

function readRoute(p) {
  if (p.length === 1 && (p[0] === 'health' || p[0] === 'schema' || p[0] === 'users')) return { resource: p[0] };
  if (p.length === 1 && p[0] === 'activity-events') return { resource: 'activity-events' };
  if (p[0] === 'access') {
    if (p.length === 2 && (p[1] === 'staff' || p[1] === 'portal-approvers')) return { resource: `access-${p[1]}` };
    if (p.length === 4 && p[1] === 'clients' && p[3] === 'members' && p[2]) return { resource: 'access-members', id: p[2] };
    return null;
  }
  if (!RESOURCE_NAMES.includes(p[0])) return null;
  if (p.length === 1) return { resource: p[0] };
  if (p.length === 2 && p[1] && p[0] !== 'fx' && p[0] !== 'payments') return { resource: p[0], id: p[1] };
  return null;
}

/** test or live from the prefix of the site's Stripe key; the key itself never leaves this function. */
export function stripeMode(key = process.env.STRIPE_SECRET_KEY) {
  if (/^(sk|rk)_test_/.test(key || '')) return 'test';
  if (/^(sk|rk)_live_/.test(key || '')) return 'live';
  return 'unset';
}

export function makeAdminBridgeHandler({
  pool = getPool,
  keys = parseBridgeKeys(process.env.GSAM_BRIDGE_KEYS, console.error),
  allowedIps = parseAllowedIps(process.env.GSAM_BRIDGE_ALLOWED_IPS),
  now = () => Date.now(),
  log = console.error,
  stripe = () => stripeMode(),
  mail = interviewMailer(),
  startSynthesis = startSynthesisRun,
  licenceMail = licenceMailer(),
  followUp = orderFollowUp({ log }),
  blobStore = (name) => getStore(name),
} = {}) {
  return async (req) => {
    const isSnapshot = req.method === 'PUT' &&
      /^\/api\/admin\/v1\/deep-dive\/(tenants|organisations)\/[0-9a-f-]{36}$/i.test(new URL(req.url).pathname);
    const isPortal = (req.method === 'POST' || req.method === 'PATCH') && PORTAL_WRITE.test(new URL(req.url).pathname);
    const maxBytes = isSnapshot ? MAX_SNAPSHOT_BYTES : isPortal ? MAX_PORTAL_BYTES : MAX_BODY_BYTES;
    if (Number(req.headers.get('content-length')) > maxBytes) return fail('bad_request');
    const body = req.method === 'GET' || req.method === 'HEAD' ? '' : await req.text();
    if (Buffer.byteLength(body) > maxBytes) return fail('bad_request');
    let call;
    try {
      call = verifyBridgeRequest({ method: req.method, url: req.url, headers: req.headers, body, keys, allowedIps,
        nowSeconds: Math.floor(now() / 1000) });
    } catch (error) {
      if (!(error instanceof BridgeAuthError)) throw error;
      log(`admin-bridge: refused (${error.code}: ${error.message}) kid=${String(req.headers.get('x-gs-bridge-key') || '-').slice(0, 64)}`);
      return fail(error.code);
    }

    const url = new URL(req.url);
    const p = parts(url.pathname);
    if (!p) return fail('not_found');
    const isRead = req.method === 'GET';
    const target = isSnapshot && p.length === 3 && p[0] === 'deep-dive' && p[1] === 'tenants'
      ? { capability: 'write', resource: 'deep-dive', run: async (client, ctx, snapshot) => {
        let checked;
        try { checked = validateSnapshot(p[2], snapshot); } catch { throw new BridgeRequestError('bad_request', 'invalid snapshot'); }
        const result = await client.query(`INSERT INTO deep_dive_snapshots (tenant_id, org_id, snapshot)
          VALUES ($1::uuid, $2::uuid, $3::jsonb)
          ON CONFLICT (tenant_id) DO UPDATE SET snapshot=EXCLUDED.snapshot,synced_at=now()
          WHERE deep_dive_snapshots.org_id=EXCLUDED.org_id`, [p[2], ctx.org, JSON.stringify(checked)]);
        if (result.rowCount !== 1) throw new BridgeRequestError('not_found', 'tenant belongs to another organisation');
        return { status: 200, body: { ok: true, tenantId: p[2] }, rowCount: 1, resourceId: p[2] };
      } }
      : isSnapshot && p.length === 3 && p[0] === 'deep-dive' && p[1] === 'organisations'
      ? { capability: 'write', resource: 'deep-dive', run: async (client, ctx, snapshot) => {
        let checked;
        try { checked = validateOrgSnapshot(p[2], snapshot); } catch { throw new BridgeRequestError('bad_request', 'invalid snapshot'); }
        // keyed by the website customer; the (customer, org) key refuses a customer of another organisation
        let result;
        try {
          result = await client.query(`INSERT INTO deep_dive_org_snapshots (customer_id, org_id, snapshot)
            VALUES ($1::uuid, $2::uuid, $3::jsonb)
            ON CONFLICT (customer_id) DO UPDATE SET snapshot=EXCLUDED.snapshot,synced_at=now()
            WHERE deep_dive_org_snapshots.org_id=EXCLUDED.org_id`, [p[2], ctx.org, JSON.stringify(checked)]);
        } catch (error) {
          if (error?.code === '23503') throw new BridgeRequestError('not_found', 'organisation not found');
          throw error;
        }
        if (result.rowCount !== 1) throw new BridgeRequestError('not_found', 'organisation not found');
        return { status: 200, body: { ok: true, organisationId: p[2] }, rowCount: 1, resourceId: p[2] };
      } }
      : isRead ? fileRoute(p) || interviewReadRoute(p) || readRoute(p) : interviewWriteRoute(req.method, p) || writeRoute(req.method, p);
    if (!target) return fail('not_found');
    // the key's capability must be the route's: a write key cannot ask for a refund, nor a refund key write
    if (!isRead && target.capability !== call.capability) {
      log(`admin-bridge: refused (capability_denied: ${call.capability} key on a ${target.capability} route) kid=${call.kid}`);
      return fail('capability_denied');
    }
    const db = pool();
    if (!db) return fail('unavailable');

    const audit = { ...call, method: req.method, path: (url.pathname + url.search).slice(0, 2048),
      resource: (target.resource || p[0]).slice(0, 40), resourceId: (isRead ? target.id : target.resourceId ?? p[1])?.slice(0, 80) ?? null };
    try {
      if (!isRead) {
        if ([...url.searchParams.keys()].length) return fail('bad_request');
        const out = await asBridgeWriter(db, { ...audit, idempotencyKey: isSnapshot ? call.nonce : call.idempotencyKey,
          current: target.current }, runRoute(target, body));
        // side effects (interview emails, the synthesis start, the licence email) only after the commit; a replay
        // queues none. An effect that answers an object adds it to this answer (not to the stored replay).
        const report = {};
        for (const effect of target.after || []) {
          try {
            const r = await effect(mail, (job) => startSynthesis({ ...job, origin: url.origin }),
              { licenceMail, orderPlaced: (orderId) => followUp.poPlaced(db, orderId) });
            if (r && typeof r === 'object') Object.assign(report, r);
          } catch (error) { log(`admin-bridge: after-commit step failed (${error?.code || error?.name || 'error'})`); }
        }
        return Response.json({ ...out.body, ...report }, { status: out.status, headers: HEADERS });
      }
      const out = await asBridgeReader(db, audit, async (client) => {
        if (target.resource === 'interview') return target.run(client, url.searchParams);
        if (target.file) {
          if ([...url.searchParams.keys()].length) throw new BridgeRequestError('bad_request', 'a file takes no parameters');
          const row = target.file === 'po' ? await bridgePoDocument(client, target.resource, target.id) : await bridgeLeadPackage(client, target.id);
          return { outcome: 'ok', rowCount: 1, body: { file: { kind: target.file, row } } };
        }
        if (target.resource === 'health') {
          if ([...url.searchParams.keys()].length) throw new BridgeRequestError('bad_request', 'health takes no parameters');
          return { outcome: 'ok', rowCount: 0, body: { ok: true, kid: call.kid, capability: call.capability,
            serverTime: new Date(now()).toISOString(), schema: SCHEME, siteContract: SITE_CONTRACT } };
        }
        if (target.resource === 'schema') {
          if ([...url.searchParams.keys()].length) throw new BridgeRequestError('bad_request', 'schema takes no parameters');
          const { rows: [tables] } = await client.query(`SELECT
            to_regclass('public.billing_lines') IS NOT NULL AS billing_lines,
            to_regclass('public.client_activity_outbox') IS NOT NULL AS client_activity_outbox`);
          return { outcome: 'ok', rowCount: 0, body: { tables } };
        }
        if (target.resource === 'fx') {
          if ([...url.searchParams.keys()].length) throw new BridgeRequestError('bad_request', 'fx takes no parameters');
          return { outcome: 'ok', rowCount: 1, body: { item: await bridgeFx(client) } };
        }
        if (target.resource === 'activity-events') {
          const page = await bridgeActivityEvents(client, url.searchParams);
          return { outcome: 'ok', rowCount: page.items.length, body: page };
        }
        if (target.resource.startsWith('access-')) {
          const page = await bridgeAccess(client, target, url.searchParams);
          return { outcome: 'ok', rowCount: page.items.length, body: page };
        }
        if (target.resource === 'users') {
          const items = await bridgeUsers(client, url.searchParams);
          return { outcome: 'ok', rowCount: items.length, body: { items } };
        }
        if (target.resource === 'payments') {
          const report = await bridgePayments(client, url.searchParams, stripe());
          return { outcome: 'ok', rowCount: report.items.length, body: report };
        }
        if (target.id && target.resource === 'imports') {
          const item = await bridgeImport(client, target.id, url.searchParams);
          return { outcome: 'ok', rowCount: 1 + item.rows.items.length, body: { item } };
        }
        if (target.id) {
          if ([...url.searchParams.keys()].length) throw new BridgeRequestError('bad_request', 'get takes no parameters');
          const item = await bridgeGet(client, target.resource, target.id);
          return { outcome: 'ok', rowCount: 1, body: { item } };
        }
        const opts = listOptions(url.searchParams, { customerFilter: takesCustomer(target.resource) });
        const page = await bridgeList(client, target.resource, opts);
        return { outcome: 'ok', rowCount: page.items.length, body: page };
      });
      if (out.file) return (await fileAnswer(out.file, blobStore)) || fail('not_found');
      return Response.json(out, { headers: HEADERS });
    } catch (error) {
      if (error instanceof BridgeRequestError) return fail(error.code);
      if (error?.code === '23505') { log(`admin-bridge: refused (replay) kid=${call.kid}`); return fail('replay'); }
      if (error?.code === 'GB001') { log(`admin-bridge: refused (expired on the database clock) kid=${call.kid}`); return fail('expired'); }
      log(`admin-bridge: request failed (${error?.code || error?.name || 'error'}) kid=${call.kid}`);
      return fail('unavailable');
    }
  };
}

export default makeAdminBridgeHandler();
export const config = { path: '/api/admin/v1/*' };
