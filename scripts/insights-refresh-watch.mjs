#!/usr/bin/env node
// Refresh Insights needs the gsam-pc runner. When the runner is offline the job waits 24 h, GitHub cancels it and
// nobody is told; the snapshot went stale from 7 Dec that way (GRE-8066, register row 504 B; row 381 warns only at
// deploy time). This read-only check reads the newest Refresh Insights runs with `gh` and posts one comment on an
// Everest task when no run has succeeded for 26 h or a run has been queued for over 2 h. One comment per stale
// episode: it stays quiet until a run succeeds again and the queue is clear.
//
// The PC staging runner (tools/staging-on-pc.mjs) calls it every 30 minutes. By hand: `npm run insights:watch`.
// Environment:
//   GSAM_API_URL          GSAM's API on the PC                       (default http://127.0.0.1:3100/api)
//   GSAM_KEY_FILE         file holding a GSAM key that may comment on the alert task
//   INSIGHTS_ALERT_ISSUE  the Everest task that gets the comment      (default GRE-483, the improvement register)
//   INSIGHTS_WATCH_STATE  file that remembers the open episode        (default ~/GSAM/website-staging/insights-watch.json)
import { spawnSync } from 'node:child_process';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = 'Johnprempeh2/greatstone-website';
export const WORKFLOW = 'refresh-insights.yml';
export const SUCCESS_MAX_HOURS = 26;
export const QUEUED_MAX_HOURS = 2;
const HOUR = 3_600_000;
const WAITING = new Set(['queued', 'waiting', 'pending', 'requested']);

const hours = (ms) => `${Math.floor(ms / HOUR)} h`;

/** What is wrong with the newest runs at `now`: an empty list means healthy. */
export function assessRuns(runs, now = new Date()) {
  const problems = [];
  const at = (run, field) => Date.parse(run[field] || run.createdAt);
  const success = runs.filter((run) => run.conclusion === 'success').sort((a, b) => at(b, 'updatedAt') - at(a, 'updatedAt'))[0];
  if (!success) {
    problems.push(`no successful run among the newest ${runs.length}`);
  } else if (now - at(success, 'updatedAt') > SUCCESS_MAX_HOURS * HOUR) {
    problems.push(`last success was run ${success.databaseId}, ${hours(now - at(success, 'updatedAt'))} ago (over ${SUCCESS_MAX_HOURS} h)`);
  }
  for (const run of runs.filter((r) => WAITING.has(r.status)).sort((a, b) => at(a, 'createdAt') - at(b, 'createdAt'))) {
    const age = now - at(run, 'createdAt');
    if (age > QUEUED_MAX_HOURS * HOUR) problems.push(`run ${run.databaseId} has been queued for ${hours(age)} (over ${QUEUED_MAX_HOURS} h)`);
  }
  return problems;
}

/** Whether to post, and the state to keep. An episode opens at the first problem and closes when healthy again. */
export function decide(problems, state = {}, now = new Date()) {
  if (!problems.length) return { post: false, state: {} };
  if (state.alertedAt) return { post: false, state };
  return { post: true, state: { alertedAt: now.toISOString(), problems } };
}

export function alertBody(problems) {
  return [
    '**Refresh Insights has stalled** (GRE-8066, row 504 B).',
    ...problems.map((p) => `- ${p}`),
    '',
    `The job needs the \`gsam-pc\` self-hosted runner; it is probably offline. Runs: https://github.com/${REPO}/actions/workflows/${WORKFLOW}`,
    'One comment per episode: the next one comes only after a run succeeds again and goes stale again.',
  ].join('\n');
}

/** One check. `listRuns` and `postComment` are injected so the test needs no GitHub or GSAM. */
export async function watchInsightsRefresh({ listRuns, postComment, readState, writeState, now = new Date(), log = () => {} }) {
  let runs;
  try { runs = await listRuns(); } catch (error) { log(`insights watch: could not read runs (${error.message}); no change`); return { posted: false }; }
  const problems = assessRuns(runs, now);
  const before = await readState();
  const { post, state } = decide(problems, before, now);
  if (post) {
    try { await postComment(alertBody(problems)); } catch (error) { log(`insights watch: comment failed (${error.message}); will try again next check`); return { posted: false, problems }; }
    log(`insights watch: alerted: ${problems.join('; ')}`);
  }
  if (JSON.stringify(state) !== JSON.stringify(before)) await writeState(state);
  return { posted: post, problems };
}

export function ghListRuns(limit = 20) {
  const result = spawnSync('gh', ['run', 'list', '-R', REPO, '--workflow', WORKFLOW, '--limit', String(limit),
    '--json', 'databaseId,status,conclusion,createdAt,updatedAt'], { encoding: 'utf8', timeout: 60_000 });
  if (result.status !== 0) throw new Error(`gh run list failed: ${(result.stderr || result.error?.message || '').trim().slice(0, 300)}`);
  return JSON.parse(result.stdout);
}

export async function runFromEnv(env = process.env, log = console.log) {
  const api = (env.GSAM_API_URL || 'http://127.0.0.1:3100/api').replace(/\/$/, '');
  const issue = env.INSIGHTS_ALERT_ISSUE || 'GRE-483';
  const statePath = env.INSIGHTS_WATCH_STATE || join(homedir(), 'GSAM', 'website-staging', 'insights-watch.json');
  if (!env.GSAM_KEY_FILE) throw new Error('GSAM_KEY_FILE is required');
  return watchInsightsRefresh({
    listRuns: () => ghListRuns(),
    postComment: async (body) => {
      const key = (await readFile(env.GSAM_KEY_FILE, 'utf8')).trim();
      const res = await fetch(`${api}/issues/${encodeURIComponent(issue)}/comments`, {
        method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify({ body }), signal: AbortSignal.timeout(30_000),
      });
      if (!res.ok) throw new Error(`GSAM answered ${res.status}`);
    },
    readState: async () => { try { return JSON.parse(await readFile(statePath, 'utf8')); } catch { return {}; } },
    writeState: async (state) => { await writeFile(`${statePath}.tmp`, JSON.stringify(state, null, 2)); await rename(`${statePath}.tmp`, statePath); },
    log,
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runFromEnv().then(({ problems = [] }) => console.log(problems.length ? `stale: ${problems.join('; ')}` : 'Refresh Insights is healthy'))
    .catch((error) => { console.error(error.message); process.exitCode = 1; });
}
