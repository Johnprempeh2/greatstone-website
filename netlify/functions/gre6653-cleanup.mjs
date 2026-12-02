// TEMPORARY (GRE-6653, Everest's decision 2 Dec): the GRE-6638 test clean-up on gre3833 staging only. Remove it once
// the round counts are read. POST deletes the three hard-coded test users (sessions, accounts and two-factor rows go
// by cascade); GET only counts. No input parameters. It refuses on any site but gre3833-next-db-staging, and without
// the one-time GRE6653_CLEANUP_SECRET (set on the staging site only). Answers carry ids and counts, never personal data.
import { timingSafeEqual } from 'node:crypto';
import { getPool } from './lib/db.mjs';
import { claimsFor, runStatement } from './lib/interview/db.mjs';

export const STAGING_SITE_ID = '6689e558-855b-40b1-be45-c530531fed45';
export const USER_IDS = Object.freeze([
  'e933d848-1175-486f-81c3-586027db5c1e',
  '3a1b491d-3042-4af4-b711-f2acc16463cd',
  '50072f0c-9846-42f5-8b8e-fbec472123ff',
]);
export const ROUND_ID = '0ebbad81-2d32-408a-9285-324126b66901';

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function secretMatches(given, expected) {
  if (!expected || !given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** The round's interviewee counts, the same queries as the bridge round view (roundView in lib/interview/bridge.mjs). */
async function roundCounts(pool) {
  const system = claimsFor('system');
  const round = await runStatement(pool, system, 'SELECT count(*)::int AS n FROM engagement WHERE id = $1', [ROUND_ID]);
  const status = await runStatement(pool, system, `SELECT e.status::text AS status, count(*)::int AS n FROM employee e
    WHERE e.engagement_id = $1 AND e.portal_role IN ('employee', 'team_leader') GROUP BY 1`, [ROUND_ID]);
  const abandoned = await runStatement(pool, system, `SELECT count(*)::int AS n FROM session s JOIN employee e ON e.id = s.employee_id
    WHERE e.engagement_id = $1 AND e.portal_role IN ('employee', 'team_leader') AND s.ended_at IS NOT NULL AND e.status = 'started'`,
  [ROUND_ID]);
  const c = Object.fromEntries(status.rows.map((r) => [r.status, r.n]));
  return {
    roundRows: round.rows[0].n,
    counts: { invited: c.invited || 0, started: c.started || 0, completed: c.completed || 0, declined: c.declined || 0,
      abandoned: abandoned.rows[0]?.n || 0 },
  };
}

async function userCounts(pool) {
  const { rows: [r] } = await pool.query(`SELECT count(*) FILTER (WHERE id = ANY($1::text[]))::int AS "testUsersLeft",
    count(*)::int AS "usersLeft" FROM better_auth."user"`, [USER_IDS]);
  return r;
}

async function deleteUsers(pool) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const deleted = {};
    for (const id of USER_IDS) {
      const { rowCount } = await client.query('DELETE FROM better_auth."user" WHERE id = $1', [id]);
      deleted[id] = rowCount;
    }
    await client.query('COMMIT');
    return deleted;
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* connection gone */ }
    throw error;
  } finally {
    client.release();
  }
}

export async function handle(req, context, { pool = getPool(), env = process.env } = {}) {
  if (context?.site?.id !== STAGING_SITE_ID) return json(403, { error: 'staging only' });
  if (!secretMatches(req.headers.get('x-cleanup-secret'), env.GRE6653_CLEANUP_SECRET)) return json(401, { error: 'unauthorised' });
  if (!pool) return json(503, { error: 'no database' });
  if (req.method === 'GET') return json(200, { ...await userCounts(pool), round: await roundCounts(pool) });
  if (req.method !== 'POST') return json(405, { error: 'method not allowed' });
  const deleted = await deleteUsers(pool);
  return json(200, { deleted, total: Object.values(deleted).reduce((a, b) => a + b, 0), ...await userCounts(pool),
    round: await roundCounts(pool) });
}

export default (req, context) => handle(req, context);
export const config = { path: '/api/gre6653-cleanup' };
