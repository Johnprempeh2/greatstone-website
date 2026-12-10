#!/usr/bin/env node
// Staging on the PC (John, 6 Dec 2026): "can staging be just hosted on the GSAM PC, but visible through all the
// devices? That way when I click deploy it is only one deploy that goes to live."
//
// Runs greatstoneint.com on GSAM's PC from main with the approved content, for free, so the Netlify staging uploads
// (15 credits each) stop and Deploy is one build straight to live of exactly what this copy shows. It keeps itself in
// step: every minute it checks main and GSAM's approved content.
// - New commit on main: builds it beside the running copy, then swaps (the old copy keeps serving if a build fails).
// - New approved content: writes it to the release folder and drops the cached pages, so it shows at once. A change
//   to which pages exist also rebuilds, because redirects and page lists are fixed at build time.
//
// Serve it on the tailnet with `tailscale serve --bg --https=5180 http://127.0.0.1:5181`, and set GSAM's
// GSAM_WEBSITE_STAGING_URL to https://<pc>.ts.net:5180.
//
// Environment (all required unless a default is shown):
//   STAGING_ROOT       folder for the clone, builds and content   (default ~/GSAM/website-staging)
//   STAGING_PORT       local port of the site                     (default 5181)
//   GSAM_API_URL       GSAM's API on the PC                       (default http://127.0.0.1:3100/api)
//   GSAM_KEY_FILE      file holding a GSAM board key with website:view
//   GSAM_COMPANY_ID, GSAM_WEBSITE_SITE_ID   greatstoneint.com's site in GSAM
//   STAGING_REPO_URL   the website repository                     (default https://github.com/Johnprempeh2/greatstone-website.git)
//   STAGING_ONCE=1     one pass, then exit (for a check)
//
// Every 30 minutes it also runs the Refresh Insights watch (scripts/insights-refresh-watch.mjs, GRE-8066) from the
// build it serves, with the same GSAM key; INSIGHTS_ALERT_ISSUE names the Everest task that gets its comment.
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.env.STAGING_ROOT || join(homedir(), 'GSAM', 'website-staging');
const port = Number(process.env.STAGING_PORT || 5181);
const api = (process.env.GSAM_API_URL || 'http://127.0.0.1:3100/api').replace(/\/$/, '');
const repoUrl = process.env.STAGING_REPO_URL || 'https://github.com/Johnprempeh2/greatstone-website.git';
const companyId = process.env.GSAM_COMPANY_ID;
const siteId = process.env.GSAM_WEBSITE_SITE_ID;
const keyFile = process.env.GSAM_KEY_FILE;
const every = 60_000;

const repo = join(root, 'repo');
const builds = join(root, 'builds');
const content = join(root, 'content');
const statePath = join(root, 'state.json');
const log = (...parts) => console.log(new Date().toISOString(), ...parts);

function run(bin, args, cwd, env = process.env) {
  const result = spawnSync(bin, args, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 });
  if (result.status !== 0) throw new Error(`${bin} ${args.join(' ')} failed (exit ${result.status}): ${(result.stderr || result.stdout || '').slice(-2000)}`);
  return result.stdout.trim();
}

async function readState() {
  try { return JSON.parse(await readFile(statePath, 'utf8')); } catch { return {}; }
}
async function saveState(state) {
  await writeFile(`${statePath}.tmp`, JSON.stringify(state, null, 2));
  await rename(`${statePath}.tmp`, statePath);
}

async function gsam(path, type = 'json') {
  const key = (await readFile(keyFile, 'utf8')).trim();
  const response = await fetch(`${api}/companies/${companyId}/website/sites/${siteId}${path}`, {
    headers: { authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(120_000),
  });
  if (!response.ok) throw new Error(`GSAM ${path} answered ${response.status}`);
  return type === 'json' ? response.json() : Buffer.from(await response.arrayBuffer());
}

const pagePaths = (file) => JSON.stringify((JSON.parse(file).pages || []).map((page) => page.slug).sort());

/** Writes the approved content as the release the site reads; true when it changed. */
async function syncContent(state) {
  const preview = await gsam('/staging-release');
  const failed = (preview.checks || []).filter((check) => !check.ok);
  if (failed.length) log('content checks not passed (staging still shows it):', failed.map((c) => c.message).join(' '));
  if (preview.sha256 === state.contentSha256) return { changed: false, pagesChanged: false };
  if (createHash('sha256').update(preview.file).digest('hex') !== preview.sha256) throw new Error('GSAM sent a release that does not match its sha256');
  await mkdir(join(content, 'releases'), { recursive: true });
  await mkdir(join(content, 'media'), { recursive: true });
  for (const item of preview.media) {
    const target = join(content, item.key);
    if (existsSync(target)) continue;
    const name = item.key.replace(/^media\//, '');
    await writeFile(`${target}.tmp`, await gsam(`/media/${encodeURIComponent(name)}`, 'bytes'));
    await rename(`${target}.tmp`, target);
  }
  const key = `releases/${preview.number}.json`;
  await writeFile(join(content, `${key}.tmp`), preview.file);
  await rename(join(content, `${key}.tmp`), join(content, key));
  // The fence only has to be positive and grow; the site refuses a pointer without one.
  const fence = (state.fence || 0) + 1;
  const current = { schema: 1, release: preview.number, key, sha256: preview.sha256, switchedAt: new Date().toISOString(), fence };
  await writeFile(join(content, 'current.json.tmp'), JSON.stringify(current));
  await rename(join(content, 'current.json.tmp'), join(content, 'current.json'));
  const paths = pagePaths(preview.file);
  const pagesChanged = paths !== state.pagePaths;
  Object.assign(state, { contentSha256: preview.sha256, fence, pagePaths: paths, siteId: preview.siteId, contentAt: current.switchedAt });
  log(`content release ${preview.number} written (${preview.sha256.slice(0, 12)})`);
  return { changed: true, pagesChanged };
}

function siteEnv(state) {
  return {
    ...process.env,
    NODE_ENV: 'production',
    GSAM_RELEASE_DIR: content,
    GSAM_SITE_ID: state.siteId,
    GSAM_SITE_NOINDEX: '1',
    GSAM_STAGING_REFRESH_KEY: state.refreshKey,
    NEXT_TELEMETRY_DISABLED: '1',
    PORT: String(port),
  };
}

async function build(sha, state) {
  const dir = join(builds, sha);
  await rm(dir, { recursive: true, force: true });
  run('git', ['worktree', 'prune'], repo);
  run('git', ['worktree', 'add', '--detach', dir, sha], repo);
  log(`building ${sha.slice(0, 7)}`);
  run('npm', ['ci', '--no-audit', '--no-fund', '--loglevel=error'], dir, siteEnv(state));
  run('npm', ['run', 'build:next'], dir, siteEnv(state));
  return dir;
}

let server = null;
function startServer(dir, state) {
  return new Promise((resolve, reject) => {
    const child = spawn(join(dir, 'node_modules', '.bin', 'next'), ['start', '-p', String(port), '-H', '127.0.0.1'], { cwd: dir, env: siteEnv(state), stdio: ['ignore', 'inherit', 'inherit'] });
    child.once('error', reject);
    child.once('exit', (code) => { if (server === child) { server = null; log(`site stopped (exit ${code})`); } });
    server = child;
    // Ready when it answers.
    const started = Date.now();
    const poll = async () => {
      try {
        const res = await fetch(`http://127.0.0.1:${port}/_release`, { signal: AbortSignal.timeout(5000) });
        if (res.ok) return resolve(child);
      } catch {}
      if (Date.now() - started > 120_000) return reject(new Error('the site did not answer within 2 minutes'));
      setTimeout(poll, 1000);
    };
    setTimeout(poll, 1000);
  });
}
async function stopServer() {
  const child = server;
  if (!child) return;
  server = null;
  child.kill('SIGTERM');
  await new Promise((resolve) => { child.once('exit', resolve); setTimeout(resolve, 10_000); });
}

async function refreshPages(state) {
  const res = await fetch(`http://127.0.0.1:${port}/_release`, { method: 'POST', headers: { 'x-gsam-staging-key': state.refreshKey }, signal: AbortSignal.timeout(10_000) });
  if (!res.ok) log(`page refresh answered ${res.status}`);
}

async function prune(keep) {
  for (const name of await readdir(builds).catch(() => [])) {
    if (!keep.includes(name)) await rm(join(builds, name), { recursive: true, force: true });
  }
  run('git', ['worktree', 'prune'], repo);
}

async function pass(state) {
  if (!existsSync(join(repo, '.git'))) run('git', ['clone', '--filter=blob:none', repoUrl, repo], root);
  run('git', ['fetch', '--quiet', 'origin', 'main'], repo);
  const main = run('git', ['rev-parse', 'origin/main'], repo);
  const { changed, pagesChanged } = await syncContent(state);
  await saveState(state);
  const wanted = main !== state.builtSha || pagesChanged || !existsSync(join(builds, state.builtSha || 'none'));
  if (wanted && main !== state.failedSha) {
    try {
      const dir = await build(main, state);
      const previous = state.builtSha;
      await stopServer();
      try {
        await startServer(dir, state);
      } catch (error) {
        log(`new build would not start (${error.message}); putting ${previous?.slice(0, 7)} back`);
        await stopServer();
        if (previous && existsSync(join(builds, previous))) await startServer(join(builds, previous), state);
        throw error;
      }
      Object.assign(state, { builtSha: main, builtAt: new Date().toISOString(), failedSha: null, failure: null });
      await saveState(state);
      await prune([main, previous].filter(Boolean));
      log(`staging now serves ${main.slice(0, 7)}`);
      return;
    } catch (error) {
      Object.assign(state, { failedSha: main, failure: error.message.slice(0, 2000) });
      await saveState(state);
      log(`build of ${main.slice(0, 7)} failed; staging keeps ${state.builtSha?.slice(0, 7) || 'nothing'}: ${error.message.slice(0, 500)}`);
    }
  }
  if (!server && state.builtSha && existsSync(join(builds, state.builtSha))) await startServer(join(builds, state.builtSha), state);
  if (changed && server) await refreshPages(state);
}

// GRE-8066: Refresh Insights waits on this PC's runner; say so on an Everest task when it stalls. Loaded from the
// served build so the check follows main; a build from before it existed simply skips.
const insightsEvery = 30 * 60_000;
let insightsCheckedAt = 0;
async function watchInsights(state) {
  if (Date.now() - insightsCheckedAt < insightsEvery) return;
  const script = join(builds, state.builtSha || 'none', 'scripts', 'insights-refresh-watch.mjs');
  if (!existsSync(script)) return;
  insightsCheckedAt = Date.now();
  const { runFromEnv } = await import(pathToFileURL(script).href);
  await runFromEnv({ ...process.env, GSAM_API_URL: api, GSAM_KEY_FILE: keyFile, INSIGHTS_WATCH_STATE: join(root, 'insights-watch.json') }, log);
}

async function main() {
  for (const [name, value] of Object.entries({ GSAM_KEY_FILE: keyFile, GSAM_COMPANY_ID: companyId, GSAM_WEBSITE_SITE_ID: siteId }))
    if (!value) throw new Error(`${name} is required`);
  await mkdir(builds, { recursive: true });
  const state = await readState();
  if (!state.refreshKey) { state.refreshKey = randomBytes(32).toString('hex'); await saveState(state); }
  const stop = async () => { await stopServer(); process.exit(0); };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
  for (;;) {
    try { await pass(state); } catch (error) { log(`pass failed: ${error.message}`); }
    try { await watchInsights(state); } catch (error) { log(`insights watch failed: ${error.message}`); }
    if (process.env.STAGING_ONCE === '1') { await stopServer(); return; }
    await new Promise((resolve) => setTimeout(resolve, every));
  }
}

main().catch((error) => { console.error(error.message); process.exitCode = 1; });
