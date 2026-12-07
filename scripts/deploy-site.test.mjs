import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { spawnSync, spawn } from 'node:child_process';
import { generateKeyPairSync, sign, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import htmlSample from '../next-proof/fixtures/html-release-sample.json' with { type: 'json' };
import { SITE_CONTRACT } from '../next-proof/site-contract.mjs';

const script = new URL('./deploy-site.mjs', import.meta.url).pathname;
const site = 'gre1795-website-db-staging';

function git(cwd, ...args) {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}

// GSAM's deploy signing key, as GSAM makes it: Ed25519, the public half shown as the raw key in base64url.
const signer = generateKeyPairSync('ed25519');
const publicKey = signer.publicKey.export({ format: 'jwk' }).x;
/** A ticket as GSAM signs it; `key` signs with another key (a forger's). */
function ticket(fields = {}, key = signer.privateKey) {
  const body = Buffer.from(JSON.stringify({ v: 1, action: 'deploy', mode: 'staging', site: 'greatstone-home', id: randomUUID(),
    exp: Date.now() + 10 * 60 * 1000, by: 'UGJwnXKO0P0yBvVh4krv4LH3EThDwrRP', ...fields })).toString('base64url');
  return `${body}.${sign(null, Buffer.from(body), key).toString('base64url')}`;
}

async function fixture(t) {
  const cwd = await mkdtemp(join(tmpdir(), 'deploy-test-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  await mkdir(join(cwd, 'bin'));
  await mkdir(join(cwd, 'src'));
  await mkdir(join(cwd, 'scripts'));
  await mkdir(join(cwd, 'contracts'));
  await writeFile(join(cwd, '.gitignore'), 'bin/\nnetlify-args.txt\n');
  git(cwd, 'init', '-q', '-b', 'main');
  git(cwd, 'config', 'user.email', 'test@example.invalid');
  git(cwd, 'config', 'user.name', 'Test');
  await writeFile(join(cwd, 'src', 'app.js'), 'original');
  await writeFile(join(cwd, 'contracts', 'check.mjs'), `if (process.argv[2] !== '--site-speaks' || process.argv[3] !== '${SITE_CONTRACT}' || process.env.CONTRACT_CHECK_FAIL === '1') process.exitCode = 1;\n`);
  // Stand-ins for the editor alias step (GRE-2804): the prepared copy carries src and scripts
  // from this checkout, and the alias upload logs its site and the engine commit it must report.
  await mkdir(join(cwd, 'next-proof', 'scripts'), { recursive: true });
  await writeFile(join(cwd, 'next-proof', 'scripts', 'prepare-netlify.mjs'), `import { cpSync } from 'node:fs';
import { resolve } from 'node:path';
const root = resolve(import.meta.dirname, '../..');
for (const name of ['src', 'scripts']) cpSync(resolve(root, name), resolve(process.argv[2], name), { recursive: true });
if (!process.argv[3]) cpSync(resolve(root, 'next-proof/netlify.toml'), resolve(process.argv[2], 'netlify.toml'));
`);
  await writeFile(join(cwd, 'next-proof', 'netlify.toml'), '[build.environment]\n  NEXT_CATALOGUE_REQUIRED = "1"\n');
  await writeFile(join(cwd, 'scripts', 'deploy-editor-alias.mjs'), `import { appendFileSync, copyFileSync, existsSync } from 'node:fs';
appendFileSync(process.env.DEPLOY_LOG, \`alias \${process.argv[2]} \${process.env.GSAM_ENGINE_COMMIT}\\n\`);
if (existsSync('next-proof/data/release.json')) copyFileSync('next-proof/data/release.json', process.env.DEPLOY_LOG + '.baked.json');
if (process.env.ALIAS_FAIL === '1') process.exitCode = 1;
`);
  git(cwd, 'add', '.gitignore', 'src/app.js', 'contracts/check.mjs', 'next-proof/scripts/prepare-netlify.mjs', 'next-proof/netlify.toml', 'scripts/deploy-editor-alias.mjs');
  git(cwd, 'commit', '-qm', 'base');
  const base = git(cwd, 'rev-parse', 'HEAD');
  git(cwd, 'checkout', '-qb', 'test-pr');
  const log = join(cwd, 'netlify-args.txt');
  await writeFile(join(cwd, 'bin', 'gh'), '#!/bin/sh\nprintf "%s" "$FAKE_PR_JSON"\n', { mode: 0o755 });
  // TREE_LOG records which source tree npm and the upload ran in (config refresh tests).
  // Like the real CLI, `netlify build` in an unlinked checkout fails unless NETLIFY_SITE_ID names the site (GRE-4199).
  await writeFile(join(cwd, 'bin', 'netlify'), '#!/bin/sh\nprintf "%s\\n" "$*" >> "$DEPLOY_LOG"\n[ "$1" != build ] || [ -n "$NETLIFY_SITE_ID" ] || [ -f .netlify/state.json ] || { echo "Error: Could not find the project ID" >&2; exit 4; }\n[ "$1" != build ] || printf "build site %s\\n" "$NETLIFY_SITE_ID" >> "$DEPLOY_LOG"\n[ "$1" != build ] || [ -z "$NETLIFY_BUILD_FAIL" ] || exit 9\n[ -z "$TREE_LOG" ] || printf "netlify in %s\\n" "$(cat src/app.js)" >> "$TREE_LOG"\n[ -z "$TOML_LOG" ] || [ "$1" != deploy ] || cat netlify.toml >> "$TOML_LOG"\nsleep "${DEPLOY_SLEEP:-0}"\ncase "$*" in *--json*) printf \'{"deploy_id":"draft-1","deploy_url":"%s/draft"}\\n\' "$NETLIFY_TEST_API_URL";; esac\n', { mode: 0o755 });
  await writeFile(join(cwd, 'bin', 'npm'), '#!/bin/sh\n[ -z "$TREE_LOG" ] || printf "npm %s in %s\\n" "$1" "$(cat src/app.js)" >> "$TREE_LOG"\n', { mode: 0o755 });
  let comments = [];
  let interactions = [];
  let deploys = [];
  const served = [site];
  const restores = [];
  const failing = new Set();
  // The functions the new deploy lists (GRE-6350): Next's server handler unless a test drops it.
  const functions = [{ n: '___netlify-server-handler' }, { n: 'catalogue' }];
  // Public site deploys a Roll back can name (GET /sites/<id>/deploys/<id>).
  const publicDeploys = new Map([['aaaaaaaaaaaaaaaaaaaaaaaa', { state: 'ready', context: 'production' }]]);
  // Staging as the pre-Deploy gate sees it (GRE-4707): the pages it answers, the release it serves, its shop.
  const staging = { failing: new Map(), redirects: new Set(), release: '4', emptyShop: false };
  // What the new deploy answers for the noindex check (GRE-7227): a staging build sends both.
  const noindex = { tag: 'noindex, nofollow', robots: 'User-agent: *\nDisallow: /\n' };
  const shopPage = (empty) => empty ? '<h3>Catalogue unavailable</h3>' : '<a class="st-card" href="/product/sample-product">';
  const server = createServer((req, res) => {
    res.setHeader('Content-Type', 'application/json');
    // The public promote (Next cutover step 4): the live deploy, publish and restore calls, and the upload's pages.
    if (req.url.startsWith('/draft')) {
      const path = req.url.slice('/draft'.length);
      res.statusCode = failing.has(path) ? 500 : 200;
      if (noindex.tag) res.setHeader('X-Robots-Tag', noindex.tag);
      res.end(path === '/shop' ? shopPage(failing.has('/shop (empty)')) : path === '/robots.txt' ? noindex.robots : '{}');
      return;
    }
    if (req.url.startsWith('/staging/')) {
      const path = req.url.slice('/staging'.length);
      if (staging.redirects.has(path)) { res.statusCode = 308; res.setHeader('Location', `/staging${path}/`); res.end(); return; }
      res.statusCode = staging.failing.get(path) || 200;
      if (path === '/_release') res.setHeader('x-gsam-release', staging.release);
      res.end(path === '/shop' ? shopPage(staging.emptyShop) : '{}');
      return;
    }
    if (/^\/api\/v1\/deploys\/[^/]+$/.test(req.url)) {
      res.end(JSON.stringify({ available_functions: functions }));
      return;
    }
    const restore = /^\/api\/v1\/sites\/[^/]+\/deploys\/([^/]+)\/restore$/.exec(req.url);
    if (restore && req.method === 'POST') {
      restores.push(restore[1]);
      res.end('{}');
      return;
    }
    const one = /^\/api\/v1\/sites\/(3b1e97e6-e184-4251-badd-deed532be3ab)\/deploys\/([^/]+)$/.exec(req.url);
    if (one) {
      const found = publicDeploys.get(one[2]);
      res.statusCode = found ? 200 : 404;
      res.end(JSON.stringify(found ? { id: one[2], site_id: one[1], title: `gsam-source:prod:${'b'.repeat(40)}`, ...found } : {}));
      return;
    }
    if (/^\/api\/v1\/sites\/(?:3b1e97e6-e184-4251-badd-deed532be3ab|6689e558-855b-40b1-be45-c530531fed45)$/.test(req.url)) {
      res.end(JSON.stringify({ published_deploy: { id: 'live-before' } }));
      return;
    }
    if (req.url.includes('/api/v1/sites/') && !served.some((name) => req.url.includes(`${name}.netlify.app/deploys`))) {
      res.statusCode = 404;
      res.end('{}');
      return;
    }
    res.end(JSON.stringify(req.url.includes('/comments') ? comments : req.url.includes('/interactions') ? interactions : deploys));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const url = `http://127.0.0.1:${server.address().port}`;
  const { NETLIFY_SITE_ID: _linked, ...parentEnv } = process.env;
  const env = {
    ...parentEnv, PATH: `${join(cwd, 'bin')}:${process.env.PATH}`,
    NODE_ENV: 'test', NETLIFY_AUTH_TOKEN: 'test-token', NETLIFY_TEST_API_URL: url,
    GSAM_API_URL: url, GSAM_API_KEY: 'test-key', GSAM_TASK_ID: 'test-task', DEPLOY_LOG: log,
    SHARED_LOCK_FILE: join(cwd, 'bin', 'shared-lock.json'),
    GSAM_DEPLOY_PUBLIC_KEY: publicKey,
  };
  function commit(path, content) {
    return mkdir(dirname(join(cwd, path)), { recursive: true })
      .then(() => writeFile(join(cwd, path), content)).then(() => {
      git(cwd, 'add', path); git(cwd, 'commit', '-qm', 'change');
      env.FAKE_PR_JSON = JSON.stringify({ number: 12, state: 'OPEN', isDraft: false,
        headRefOid: git(cwd, 'rev-parse', 'HEAD'), baseRefOid: base, labels: [{ name: 'preview' }] });
    });
  }
  async function run(mode = 'preview', targetSite = site) {
    const child = spawn(process.execPath, [script, mode, targetSite, '12'], { cwd, env });
    let stdout = '', stderr = '';
    child.stdout.on('data', (part) => { stdout += part; });
    child.stderr.on('data', (part) => { stderr += part; });
    const status = await new Promise((resolve) => child.on('exit', resolve));
    return { status, stdout, stderr };
  }
  return { cwd, base, env, log, commit, run, ticket, publicDeploys,
    setComments: (value) => { comments = value; }, setInteractions: (value) => { interactions = value; },
    setDeploys: (value) => { deploys = value; }, servePublicSite: () => { served.push('greatstone-home'); },
    serve: (name) => { served.push(name); }, restores, failing, staging, functions, noindex };
}

function stagingCard(sha, changes = {}, cardSite = site) {
  return { kind: 'request_confirmation', status: 'accepted', requestedResolverPolicy: 'human_only',
    effectiveResolverPolicy: 'human_only',
    resolvedByUserId: 'UGJwnXKO0P0yBvVh4krv4LH3EThDwrRP', resolvedByAgentId: null,
    idempotencyKey: `confirmation:GRE-2064:staging-deploy:${sha}`,
    payload: { detailsMarkdown: `Approve production deploy: ${cardSite} ${sha}` }, ...changes };
}

test('contract mismatch stops an otherwise approved upload before Netlify runs', async (t) => {
  const f = await fixture(t);
  await f.commit('src/app.js', 'new site code');
  f.env.CONTRACT_CHECK_FAIL = '1';
  const refused = await f.run();
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /contracts\/check\.mjs failed/);
  await assert.rejects(readFile(f.log));
  delete f.env.CONTRACT_CHECK_FAIL;
  const accepted = await f.run();
  assert.equal(accepted.status, 0, accepted.stderr);
  assert.match(await readFile(f.log, 'utf8'), /deploy --site/);
});

test('every upload runs npm ci in an export of the commit, not the working checkout (GRE-4105)', async (t) => {
  const f = await fixture(t);
  await f.commit('src/app.js', 'committed code');
  await writeFile(join(f.cwd, 'src', 'app.js'), 'uncommitted edit');
  git(f.cwd, 'update-index', '--assume-unchanged', 'src/app.js');
  f.env.TREE_LOG = join(f.cwd, 'bin', 'tree.txt');
  const result = await f.run();
  assert.equal(result.status, 0, result.stderr);
  assert.equal(await readFile(f.env.TREE_LOG, 'utf8'), 'npm ci in committed code\nnetlify in committed code\n');
});

test('accepted human-only staging card permits exact SHA and guard-only drift', async (t) => {
  const f = await fixture(t);
  git(f.cwd, 'checkout', '-q', 'main');
  f.setInteractions([stagingCard(f.base)]);
  let result = await f.run('prod');
  assert.equal(result.status, 0, result.stderr);
  await f.commit('scripts/deploy-site.mjs', 'guard');
  result = await f.run('prod');
  assert.equal(result.status, 0, result.stderr);
});

test('accepted revised staging card permits its approved SHA', async (t) => {
  const f = await fixture(t);
  git(f.cwd, 'checkout', '-q', 'main');
  f.setInteractions([stagingCard(f.base, {
    idempotencyKey: `confirmation:GRE-2064:staging-deploy:${f.base}:v2`,
  })]);
  const result = await f.run('prod');
  assert.equal(result.status, 0, result.stderr);
});

test('staging card rejects unaccepted, wrong site/SHA, agent resolution, and protected drift', async (t) => {
  const f = await fixture(t);
  git(f.cwd, 'checkout', '-q', 'main');
  const cases = [
    stagingCard(f.base, { status: 'rejected' }),
    stagingCard(f.base, { payload: { detailsMarkdown: `Approve production deploy: greatstone-home ${f.base}` } }),
    stagingCard('a'.repeat(40)),
    stagingCard(f.base, { resolvedByUserId: null, resolvedByAgentId: 'agent-id' }),
    stagingCard(f.base, { requestedResolverPolicy: 'anyone' }),
  ];
  for (const card of cases) {
    f.setInteractions([card]);
    const result = await f.run('prod');
    assert.equal(result.status, 1, JSON.stringify(card));
    assert.match(result.stderr, /production refused/);
  }
  f.setInteractions([stagingCard(f.base)]);
  await f.commit('netlify/functions/lib/admin-bridge-store.mjs', 'changed');
  const result = await f.run('prod');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /production refused/);
});

test('staging card covers a later main with front-end-only drift', async (t) => {
  const f = await fixture(t);
  git(f.cwd, 'checkout', '-q', 'main');
  f.setInteractions([stagingCard(f.base)]);
  await f.commit('src/app.js', 'nav');
  await f.commit('app/ProofBlocks.jsx', 'blocks');
  await f.commit('public/_redirects', '/old /new 301');
  await f.commit('docs/screenshots/GRE-1/home.png', 'png');
  const result = await f.run('prod');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, new RegExp(`Staging card for ${f.base} covers`));
  assert.match(await readFile(f.log, 'utf8'), /--prod/);
});

test('staging card never covers drift into migrations, functions, auth or build config', async (t) => {
  const protectedPaths = [
    'netlify/database/migrations/054_x/migration.sql', 'netlify/functions/auth.mjs',
    'netlify/edge-functions/gate.mjs', 'supabase/migrations/1_x.sql', 'db/seed.sql',
    'app/media/[file]/route.js', 'app/api/hook.js', 'middleware.js', 'netlify.toml',
    'package.json', 'package-lock.json', 'next.config.mjs', 'vite.config.js', '.env.production',
    'public/_headers', 'scripts/list-edge-secrets.mjs', 'src/cms/auth.js', 'src/store/adminAuth.mjs',
    'src/store/PasswordInput.jsx', 'src/lib/login.js',
  ];
  for (const path of protectedPaths) {
    const f = await fixture(t);
    git(f.cwd, 'checkout', '-q', 'main');
    f.setInteractions([stagingCard(f.base)]);
    await f.commit('src/app.js', 'front-end');
    await f.commit(path, 'protected');
    const result = await f.run('prod');
    assert.equal(result.status, 1, path);
    assert.match(result.stderr, /production refused/, path);
  }
});

async function assertProtectedDriftRefused(t, path) {
  const f = await fixture(t);
  git(f.cwd, 'checkout', '-q', 'main');
  f.setInteractions([stagingCard(f.base)]);
  await f.commit('src/app.js', 'front-end');
  await f.commit(path, 'protected');
  const result = await f.run('prod');
  assert.equal(result.status, 1, path);
  assert.match(result.stderr, /production refused/, path);
}

test('staging card never covers drift into CI config', async (t) => {
  await assertProtectedDriftRefused(t, '.github/workflows/ci.yml');
});

test('staging card never covers drift into a TypeScript Next config', async (t) => {
  await assertProtectedDriftRefused(t, 'next.config.ts');
});

test('staging card never covers drift into a nested Netlify config', async (t) => {
  await assertProtectedDriftRefused(t, 'next-proof/netlify.editor.toml');
});

test('front-end drift never lets a staging card reach the public site', async (t) => {
  const f = await fixture(t);
  git(f.cwd, 'checkout', '-q', 'main');
  f.setInteractions([stagingCard(f.base)]);
  await f.commit('src/app.js', 'front-end');
  const result = await f.run('prod', 'greatstone-home');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /deploy ticket refused: no ticket/);
});

test('a staging card never authorises the public site', async (t) => {
  const f = await fixture(t);
  git(f.cwd, 'checkout', '-q', 'main');
  f.setInteractions([stagingCard(f.base)]);
  const result = await f.run('prod', 'greatstone-home');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /deploy ticket refused: no ticket/);
});

function weeklyCard(sha, changes = {}) {
  return stagingCard(sha, { idempotencyKey: `confirmation:GRE-2641:weekly-release:${sha}`,
    payload: { detailsMarkdown: `Approve production deploy: greatstone-home ${sha}\nApprove production deploy: ${site} ${sha}` },
    ...changes });
}

test('a weekly release card still covers a staging site, never the public site', async (t) => {
  const f = await fixture(t);
  git(f.cwd, 'checkout', '-q', 'main');
  f.setInteractions([weeklyCard(f.base)]);
  await stageContent(f, 4, { live: true });
  let result = await f.run('prod', 'greatstone-home');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /deploy ticket refused: no ticket/);
  result = await f.run('prod');
  assert.equal(result.status, 0, result.stderr);
});

test('the old cut-over card and approval comment no longer reach the public site', async (t) => {
  const f = await publicTrain(t, { withTicket: false });
  f.setInteractions([stagingCard(f.base, { idempotencyKey: `confirmation:GRE-2567:cutover:${f.base}`,
    payload: { detailsMarkdown: `Approve cut-over: greatstone-home ${f.base}` } })]);
  f.setComments([{ authorType: 'user', body: `Approve production deploy: greatstone-home ${f.base}` }]);
  const result = await f.run('prod', 'greatstone-home');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /deploy ticket refused: no ticket/);
  await assert.rejects(readFile(f.log));
});

// The lean Deploy (11 Nov): the public site takes only a ticket GSAM signed for staging's exact commit and release.
async function publicTrain(t, { withTicket = true } = {}) {
  const f = await fixture(t);
  git(f.cwd, 'checkout', '-q', 'main');
  f.servePublicSite();
  f.serve('gre3833-next-db-staging');
  f.setDeploys([{ state: 'ready', title: `gsam-source:staging:${f.base}` }]);
  f.env.TREE_LOG = join(f.cwd, 'bin', 'tree.txt');
  const { current } = await stageContent(f, 4, { live: true });
  f.staged = current;
  f.deployTicket = (fields = {}, key) => ticket({ sha: f.base, release: current.release, sha256: current.sha256, ...fields }, key);
  if (withTicket) f.env.GSAM_DEPLOY_TICKET = f.deployTicket();
  return f;
}

test('a good ticket deploys the public site once; the same ticket is refused the second time', async (t) => {
  const f = await publicTrain(t);
  let result = await f.run('prod', 'greatstone-home');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Deploy ticket [0-9a-f-]{36} accepted/);
  // The editor alias bakes staging's release, so GSAM's draft overlays what the public site serves (8 Nov).
  assert.match(result.stdout, /Editor alias bakes staging's Content release 4/);
  // GRE-4720: it bakes the parsed snapshot, not the raw schema 2 file the editor build refuses.
  const baked = JSON.parse(await readFile(`${f.log}.baked.json`, 'utf8'));
  assert.deepEqual([baked.release.number, baked.releaseSchema, baked.gsamSnapshot], [4, 2, true]);
  await rm(f.log);
  await rm(`${f.log}.baked.json`, { force: true });
  result = await f.run('prod', 'greatstone-home');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /deploy ticket refused: it has been used already/);
  await assert.rejects(readFile(f.log));
});

test('an unsigned, forged, expired, long-lived or mismatched ticket is refused before anything uploads', async (t) => {
  const f = await publicTrain(t);
  const forger = generateKeyPairSync('ed25519').privateKey;
  const good = f.deployTicket();
  const [body] = good.split('.');
  const cases = [
    ['', /no ticket/],
    [body, /malformed/],
    [`${body}.${Buffer.from('nope').toString('base64url')}`, /bad signature/],
    [f.deployTicket({}, forger), /bad signature/],
    [f.deployTicket({ exp: Date.now() - 1000 }), /expired/],
    [f.deployTicket({ exp: Date.now() + 2 * 60 * 60 * 1000 }), /lives longer than 15 minutes/],
    [f.deployTicket({ sha: 'c'.repeat(40) }), /it names commit c{40}/],
    [f.deployTicket({ release: 3 }), /staging's content release changed/],
    [f.deployTicket({ sha256: '0'.repeat(64) }), /staging's content release changed/],
    [f.deployTicket({ action: 'rollback' }), /it is not a Deploy of greatstone-home/],
    [f.deployTicket({ site: 'gre3833-next-db-staging' }), /it is not a Deploy of greatstone-home/],
  ];
  for (const [value, reason] of cases) {
    f.env.GSAM_DEPLOY_TICKET = value;
    const result = await f.run('prod', 'greatstone-home');
    assert.equal(result.status, 1, `${reason}\n${result.stderr}`);
    assert.match(result.stderr, new RegExp(`deploy ticket refused: ${reason.source}`));
  }
  await assert.rejects(readFile(f.log));
  // Tampering with a good ticket's payload breaks its signature.
  const tampered = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body, 'base64url')), sha: 'd'.repeat(40) })).toString('base64url');
  f.env.GSAM_DEPLOY_TICKET = `${tampered}.${good.split('.')[1]}`;
  assert.match((await f.run('prod', 'greatstone-home')).stderr, /deploy ticket refused: bad signature/);
});

test('a ticket is refused when staging has moved on to another commit', async (t) => {
  const f = await publicTrain(t);
  f.setDeploys([{ state: 'ready', title: `gsam-source:staging:${'e'.repeat(40)}` }]);
  const result = await f.run('prod', 'greatstone-home');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /staging no longer serves/);
  await assert.rejects(readFile(f.log));
});

test('the workflow step reads the action and commit from a good ticket only', async (t) => {
  const f = await publicTrain(t);
  const cli = new URL('./deploy-ticket.mjs', import.meta.url).pathname;
  const runCli = (value) => spawnSync(process.execPath, [cli], { encoding: 'utf8', env: { ...f.env, GSAM_DEPLOY_TICKET: value } });
  let out = runCli(f.env.GSAM_DEPLOY_TICKET);
  assert.equal(out.status, 0, out.stderr);
  assert.equal(out.stdout, `action=deploy\nmode=staging\nsha=${f.base}\n`);
  out = runCli(f.deployTicket({}, generateKeyPairSync('ed25519').privateKey));
  assert.equal(out.status, 1);
  assert.equal(out.stdout, '');
  assert.match(out.stderr, /bad signature/);
});

// Roll back (11 Nov): put the earlier live deploy back with the content pointer it served, then check the site.
test('a rollback ticket restores the earlier deploy and its content pointer, once', async (t) => {
  const f = await publicTrain(t);
  // A Deploy records what was live before it: deploy live-before, serving content release 4.
  let result = await f.run('prod', 'greatstone-home');
  assert.equal(result.status, 0, result.stderr);
  const recorded = (await publicStore(f))['live-history/live-before.json'];
  assert.deepEqual(JSON.parse(Buffer.from(recorded, 'base64')), f.staged);
  const target = 'aaaaaaaaaaaaaaaaaaaaaaaa';
  const store = await publicStore(f);
  store[`live-history/${target}.json`] = recorded;
  delete store.current;
  await writeFile(join(f.cwd, 'bin', 'greatstone-home.json'), JSON.stringify(store));
  f.env.GSAM_DEPLOY_TICKET = ticket({ action: 'rollback', deployId: target });
  result = await f.run('rollback', 'greatstone-home');
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(f.restores, [target]);
  assert.deepEqual(JSON.parse(Buffer.from((await publicStore(f)).current, 'base64')), f.staged);
  assert.match(result.stdout, /Rolled back to a{24}: 7 pages and 4 APIs answered 200/);
  result = await f.run('rollback', 'greatstone-home');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /it has been used already/);
  assert.deepEqual(f.restores, [target]);
});

test('a rollback is refused without a rollback ticket, for an unknown deploy, or the deploy already live', async (t) => {
  const f = await publicTrain(t);
  const cases = [
    [f.deployTicket(), /not a Roll back of greatstone-home/],
    [ticket({ action: 'rollback', deployId: 'aaaa' }), /not a Roll back of greatstone-home/],
    [ticket({ action: 'rollback', deployId: 'f'.repeat(24) }), /404/],
    [ticket({ action: 'rollback', deployId: 'aaaaaaaaaaaaaaaaaaaaaaaa' }, generateKeyPairSync('ed25519').privateKey), /bad signature/],
  ];
  f.publicDeploys.set('live-before'.padEnd(24, '0'), { state: 'ready', context: 'production' });
  for (const [value, reason] of cases) {
    f.env.GSAM_DEPLOY_TICKET = value;
    const result = await f.run('rollback', 'greatstone-home');
    assert.equal(result.status, 1, `${reason}\n${result.stderr}`);
    assert.match(result.stderr, reason);
  }
  f.publicDeploys.set('b'.repeat(24), { state: 'error', context: 'production' });
  f.env.GSAM_DEPLOY_TICKET = ticket({ action: 'rollback', deployId: 'b'.repeat(24) });
  assert.match((await f.run('rollback', 'greatstone-home')).stderr, /not a ready production deploy/);
  assert.deepEqual(f.restores, []);
});

const weeklyTrain = publicTrain;

test('the weekly train deploys the public site, then the editor alias from the same commit', async (t) => {
  const f = await weeklyTrain(t);
  const result = await f.run('prod', 'greatstone-home');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(await readFile(f.log, 'utf8'),
    `deploy --site 3b1e97e6-e184-4251-badd-deed532be3ab --message gsam-source:prod:${f.base} --prod --json\n` +
    'build --context branch:gsam-editor\nbuild site 3b1e97e6-e184-4251-badd-deed532be3ab\n' +
    `alias 3b1e97e6-e184-4251-badd-deed532be3ab ${f.base}\n`);
  // The public upload installs in an export of the commit; the editor installs and builds in its prepared copy.
  assert.equal(await readFile(f.env.TREE_LOG, 'utf8'), 'npm ci in original\nnetlify in original\nnpm ci in original\nnetlify in original\n');
  for (const step of ['prepare', 'install', 'build', 'upload and check'])
    assert.match(result.stdout, new RegExp(`Editor alias step "${step}" at ${f.base}`));
});

test('the editor alias still ships when the public upload is skipped', async (t) => {
  const f = await weeklyTrain(t);
  f.setDeploys([{ state: 'ready', title: `gsam-source:prod:${f.base}` }, { state: 'ready', title: `gsam-source:staging:${f.base}` }]);
  const result = await f.run('prod', 'greatstone-home');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Skipped greatstone-home: no changes/);
  assert.equal(await readFile(f.log, 'utf8'),
    'build --context branch:gsam-editor\nbuild site 3b1e97e6-e184-4251-badd-deed532be3ab\n' +
    `alias 3b1e97e6-e184-4251-badd-deed532be3ab ${f.base}\n`);
});

// GRE-4199: a prod train from a fresh clone has no .netlify/state.json, and `netlify build` has no
// --site flag, so the build step must name the site through NETLIFY_SITE_ID, overriding any stray value.
test('the editor alias builds from a fresh, unlinked clone', async (t) => {
  const f = await weeklyTrain(t);
  f.env.NETLIFY_SITE_ID = '00000000-0000-0000-0000-000000000000';
  const result = await f.run('prod', 'greatstone-home');
  assert.equal(result.status, 0, result.stderr);
  assert.doesNotMatch(result.stderr, /Could not find the project ID/);
  assert.match(await readFile(f.log, 'utf8'),
    new RegExp(`^build site 3b1e97e6-e184-4251-badd-deed532be3ab\\nalias 3b1e97e6-e184-4251-badd-deed532be3ab ${f.base}$`, 'm'));
});

test('a failed editor alias step fails the train and names the step', async (t) => {
  let f = await weeklyTrain(t);
  f.env.ALIAS_FAIL = '1';
  let result = await f.run('prod', 'greatstone-home');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /greatstone-home production is live; only the editor alias failed, at step "upload and check" \(exit 1\)/);
  assert.match(await readFile(f.log, 'utf8'), /--prod --json\n/);

  f = await weeklyTrain(t);
  f.env.NETLIFY_BUILD_FAIL = '1';
  result = await f.run('prod', 'greatstone-home');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /greatstone-home production is live; only the editor alias failed, at step "build" \(exit 9\)/);
  assert.doesNotMatch(await readFile(f.log, 'utf8'), /^alias /m);
});

// 6 Dec: the workflow rebuilds the editor alias in its own job, so a failed rebuild cannot fail a Deploy that worked.
test('with EDITOR_ALIAS_JOB the public Deploy leaves the editor alias to its own job', async (t) => {
  const f = await publicTrain(t);
  f.env.EDITOR_ALIAS_JOB = '1';
  const result = await f.run('prod', 'greatstone-home');
  assert.equal(result.status, 0, result.stderr);
  assert.doesNotMatch(result.stdout, /Editor alias step/);
  assert.doesNotMatch(await readFile(f.log, 'utf8'), /branch:gsam-editor|^alias /m);
});

test('the editor job rebuilds only the alias, baking the release the public site serves', async (t) => {
  const f = await publicTrain(t);
  const { createHash } = await import('node:crypto');
  const file = Buffer.from(JSON.stringify({ ...htmlSample, release: 7, collections: goodCatalogue }));
  const current = { schema: 1, release: 7, key: 'releases/7.json', sha256: createHash('sha256').update(file).digest('hex'), switchedAt: '2026-12-06T17:00:00.000Z', fence: 4 };
  await writeFile(join(f.cwd, 'bin', 'greatstone-home.json'), JSON.stringify({
    current: Buffer.from(JSON.stringify(current)).toString('base64'), [current.key]: file.toString('base64') }));
  const result = await f.run('editor', 'greatstone-home');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Editor alias bakes live's Content release 7/);
  assert.equal(await readFile(f.log, 'utf8'),
    'build --context branch:gsam-editor\nbuild site 3b1e97e6-e184-4251-badd-deed532be3ab\n' +
    `alias 3b1e97e6-e184-4251-badd-deed532be3ab ${f.base}\n`);
  assert.equal((await f.run('editor', 'gre3833-next-db-staging')).status, 1);
});

test('staging production and previews never touch the editor alias', async (t) => {
  const f = await fixture(t);
  git(f.cwd, 'checkout', '-q', 'main');
  f.setInteractions([weeklyCard(f.base)]);
  const result = await f.run('prod');
  assert.equal(result.status, 0, result.stderr);
  assert.doesNotMatch(result.stdout, /Editor alias step/);
  assert.doesNotMatch(await readFile(f.log, 'utf8'), /branch:gsam-editor|^alias /m);
});

test('docs-only skips; site changes deploy only with preview gate', async (t) => {
  const f = await fixture(t);
  await f.commit('README.md', 'docs');
  let result = await f.run();
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Skipped.*docs, tests or CI only/);
  await assert.rejects(readFile(f.log));
  await f.commit('src/app.js', 'changed');
  f.env.FAKE_PR_JSON = JSON.stringify({ ...JSON.parse(f.env.FAKE_PR_JSON), isDraft: true });
  result = await f.run();
  assert.equal(result.status, 1);
  assert.match(result.stderr, /open, ready PR/);
  f.env.FAKE_PR_JSON = JSON.stringify({ ...JSON.parse(f.env.FAKE_PR_JSON), labels: [] });
  f.env.FAKE_PR_JSON = JSON.stringify({ ...JSON.parse(f.env.FAKE_PR_JSON), isDraft: false });
  result = await f.run();
  assert.equal(result.status, 1);
  assert.match(result.stderr, /preview refused/);
  f.setComments([{ authorAgentId: '8950d7f0-4d3b-40b0-93d8-b67aead0a2f7', body: 'Preview ready for PR #12' }]);
  result = await f.run();
  assert.equal(result.status, 0, result.stderr);
  assert.match(await readFile(f.log, 'utf8'), /^deploy --site 8c1135a6-6f8e-43f4-b9b2-3c4d5b6a36cb --message gsam-source:preview:12:[0-9a-f]{40}\n$/);
});

test('another board user cannot mark an unlabelled PR ready for preview', async (t) => {
  const f = await fixture(t);
  await f.commit('src/app.js', 'changed');
  f.env.FAKE_PR_JSON = JSON.stringify({ ...JSON.parse(f.env.FAKE_PR_JSON), labels: [] });
  f.setComments([{ authorType: 'user', authorUserId: 'another-board-user', body: 'Preview ready for PR #12' }]);
  const refused = await f.run();
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /preview refused/);
  await assert.rejects(readFile(f.log));

  f.setComments([{ authorType: 'user', authorUserId: 'UGJwnXKO0P0yBvVh4krv4LH3EThDwrRP', body: 'Preview ready for PR #12' }]);
  const approved = await f.run();
  assert.equal(approved.status, 0, approved.stderr);
  assert.match(await readFile(f.log, 'utf8'), /gsam-source:preview:12:/);
});

test('unapproved production is refused before upload', async (t) => {
  const f = await fixture(t);
  git(f.cwd, 'checkout', '-q', 'main');
  const result = await f.run('prod');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /production refused/);
  await assert.rejects(readFile(f.log));
  f.setComments([{ authorType: 'user', body: `Approve production deploy: ${site} ${f.base}` }]);
  const approved = await f.run('prod');
  assert.equal(approved.status, 0, approved.stderr);
  assert.match(await readFile(f.log, 'utf8'), /^deploy --site 8c1135a6-6f8e-43f4-b9b2-3c4d5b6a36cb --message gsam-source:prod:[0-9a-f]{40} --prod\n$/);
});

test('newer run supersedes an in-flight run for the same site', async (t) => {
  const f = await fixture(t);
  await f.commit('src/app.js', 'changed');
  f.env.DEPLOY_SLEEP = '2';
  const first = spawn(process.execPath, [script, 'preview', site, '12'], { cwd: f.cwd, env: f.env });
  const firstExit = new Promise((resolve) => first.on('exit', resolve));
  let firstOutput = '';
  first.stdout.on('data', (part) => { firstOutput += part; });
  for (let i = 0; i < 150 && !firstOutput.includes('Deploying'); i++)
    await new Promise((resolve) => setTimeout(resolve, 20));
  assert.match(firstOutput, /Deploying/);
  const second = await f.run();
  assert.equal(second.status, 0, second.stderr);
  assert.match(second.stdout, /Superseded stale run/);
  const firstCode = await firstExit;
  assert.notEqual(firstCode, 0);
});

test('a stale lock with a reused PID does not stop an unrelated process', async (t) => {
  const f = await fixture(t);
  await f.commit('src/app.js', 'changed');
  const dir = join(f.cwd, '.git', 'gsam-deploy-locks', `${site}-preview-12`);
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, 'owner.json'), JSON.stringify({ pid: process.pid, identity: 'old deploy-site.mjs process', own: 'old' }));
  const result = await f.run();
  assert.equal(result.status, 0, result.stderr);
  assert.doesNotMatch(result.stdout, /Superseded stale run/);
});

test('a preview from another PR is not the change baseline', async (t) => {
  const f = await fixture(t);
  await f.commit('src/app.js', 'changed');
  const sha = git(f.cwd, 'rev-parse', 'HEAD');
  f.setDeploys([{ state: 'ready', title: `gsam-source:preview:99:${sha}` }]);
  const result = await f.run();
  assert.equal(result.status, 0, result.stderr);
  assert.match(await readFile(f.log, 'utf8'), /gsam-source:preview:12:/);
});

test('preview does not stop an approved production upload', async (t) => {
  const f = await fixture(t);
  f.env.DEPLOY_SLEEP = '2';
  f.setComments([{ authorType: 'user', body: `Approve production deploy: ${site} ${f.base}` }]);
  git(f.cwd, 'checkout', '-q', 'main');
  const prod = spawn(process.execPath, [script, 'prod', site], { cwd: f.cwd, env: f.env });
  let output = '';
  prod.stdout.on('data', (part) => { output += part; });
  const done = new Promise((resolve) => prod.on('exit', resolve));
  for (let i = 0; i < 150 && !output.includes('Deploying'); i++)
    await new Promise((resolve) => setTimeout(resolve, 20));
  assert.match(output, /Deploying/);
  git(f.cwd, 'checkout', '-q', 'test-pr');
  await f.commit('src/app.js', 'changed');
  const preview = await f.run();
  assert.equal(preview.status, 0, preview.stderr);
  assert.equal(await done, 0);
});

async function runIn(f, args, cwd = f.cwd) {
  const child = spawn(process.execPath, [script, ...args], { cwd, env: f.env });
  let stdout = '', stderr = '';
  child.stdout.on('data', (part) => { stdout += part; });
  child.stderr.on('data', (part) => { stderr += part; });
  const status = await new Promise((resolve) => child.on('exit', resolve));
  return { status, stdout, stderr };
}

async function startDeploy(f, args, cwd = f.cwd) {
  const child = spawn(process.execPath, [script, ...args], { cwd, env: f.env });
  let output = '';
  child.stdout.on('data', (part) => { output += part; });
  child.stderr.on('data', (part) => { output += part; });
  const exit = new Promise((resolve) => child.on('exit', resolve));
  for (let i = 0; i < 150 && !output.includes('Deploying'); i++)
    await new Promise((resolve) => setTimeout(resolve, 20));
  assert.match(output, /Deploying/);
  return { exit, output: () => output };
}

test('a newer run in another worktree supersedes the same PR preview', async (t) => {
  const f = await fixture(t);
  await f.commit('src/app.js', 'changed');
  f.env.DEPLOY_SLEEP = '2';
  const first = await startDeploy(f, ['preview', site, '12']);
  const other = join(await mkdtemp(join(tmpdir(), 'deploy-wt-')), 'wt');
  t.after(() => rm(other, { recursive: true, force: true }));
  git(f.cwd, 'worktree', 'add', '-q', '--detach', other, 'HEAD');
  const second = await runIn(f, ['preview', site, '12'], other);
  assert.equal(second.status, 0, second.stderr);
  assert.match(second.stdout, /Superseded stale run/);
  assert.notEqual(await first.exit, 0);
});

test('previews for different PRs do not stop each other', async (t) => {
  const f = await fixture(t);
  await f.commit('src/app.js', 'changed');
  f.env.DEPLOY_SLEEP = '2';
  const first = await startDeploy(f, ['preview', site, '12']);
  f.env.FAKE_PR_JSON = JSON.stringify({ ...JSON.parse(f.env.FAKE_PR_JSON), number: 13 });
  const second = await runIn(f, ['preview', site, '13']);
  assert.equal(second.status, 0, second.stderr);
  assert.doesNotMatch(second.stdout, /Superseded stale run/);
  assert.equal(await first.exit, 0, first.output());
});

test('production from a detached HEAD needs exactly origin main', async (t) => {
  const f = await fixture(t);
  const remote = await mkdtemp(join(tmpdir(), 'deploy-remote-'));
  t.after(() => rm(remote, { recursive: true, force: true }));
  git(f.cwd, 'init', '-q', '--bare', remote);
  git(f.cwd, 'remote', 'add', 'origin', remote);
  git(f.cwd, 'push', '-q', 'origin', 'main');
  f.setComments([{ authorType: 'user', body: `Approve production deploy: ${site} ${f.base}` }]);
  git(f.cwd, 'checkout', '-q', '--detach', 'main');
  const approved = await f.run('prod');
  assert.equal(approved.status, 0, approved.stderr);
  await f.commit('src/app.js', 'changed');
  git(f.cwd, 'checkout', '-q', '--detach', 'HEAD');
  const refused = await f.run('prod');
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /production requires main/);
});

// gre1795 left the staging sites (12 Nov), so a config refresh is exercised on gre3833.
const refreshSite = 'gre3833-next-db-staging';
async function refreshFixture(t) {
  const f = await fixture(t);
  const remote = await mkdtemp(join(tmpdir(), 'deploy-remote-'));
  t.after(() => rm(remote, { recursive: true, force: true }));
  git(f.cwd, 'init', '-q', '--bare', remote);
  git(f.cwd, 'remote', 'add', 'origin', remote);
  git(f.cwd, 'checkout', '-q', 'main');
  f.serve(refreshSite);
  f.env.TREE_LOG = join(f.cwd, 'bin', 'tree.txt');
  f.setDeploys([{ state: 'ready', title: `gsam-source:prod:${f.base}` }]);
  f.setInteractions([stagingCard(f.base, {}, refreshSite)]);
  // main moves on with site code after the approved upload; a refresh must not ship it.
  await f.commit('src/app.js', 'newer main code');
  git(f.cwd, 'push', '-q', 'origin', 'main');
  return f;
}

test('config refresh re-uploads the live approved commit tree from origin main', async (t) => {
  const f = await refreshFixture(t);
  const result = await f.run('refresh', refreshSite);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, new RegExp(`re-uploading live commit ${f.base}`));
  assert.equal(await readFile(f.log, 'utf8'),
    `deploy --site 6689e558-855b-40b1-be45-c530531fed45 --message gsam-source:prod:${f.base} --prod\n`);
  assert.equal(await readFile(f.env.TREE_LOG, 'utf8'), 'npm ci in original\nnetlify in original\n');
});

test('config refresh never targets the public site or the retired gre1795', async (t) => {
  const f = await refreshFixture(t);
  for (const other of ['greatstone-home', 'gre1795-website-db-staging']) {
    const result = await f.run('refresh', other);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /config refresh is only for a staging site/);
  }
  await assert.rejects(readFile(f.log));
});

test('config refresh refuses without the exact accepted card for the live commit', async (t) => {
  const f = await refreshFixture(t);
  const guardOnly = git(f.cwd, 'rev-parse', 'HEAD');
  const cases = [
    [],
    [stagingCard(f.base, { status: 'pending' }, refreshSite)],
    [stagingCard(f.base, { resolvedByUserId: null, resolvedByAgentId: 'agent-id' }, refreshSite)],
    [stagingCard(f.base, { effectiveResolverPolicy: 'anyone' }, refreshSite)],
    [stagingCard(f.base, { payload: { detailsMarkdown: `Approve production deploy: greatstone-home ${f.base}` } }, refreshSite)],
    [stagingCard(guardOnly, {}, refreshSite)],
  ];
  for (const cards of cases) {
    f.setInteractions(cards);
    const result = await f.run('refresh', refreshSite);
    assert.equal(result.status, 1, JSON.stringify(cards));
    assert.match(result.stderr, /config refresh refused: this task needs an accepted human-only staging card/);
  }
  // A card for an older commit does not stretch to a live commit reached by guard-only drift.
  git(f.cwd, 'reset', '-q', '--hard', f.base);
  await f.commit('scripts/deploy-site.mjs', 'guard');
  git(f.cwd, 'push', '-q', '--force', 'origin', 'main');
  const drifted = git(f.cwd, 'rev-parse', 'HEAD');
  f.setDeploys([{ state: 'ready', title: `gsam-source:prod:${drifted}` }]);
  f.setInteractions([stagingCard(f.base, {}, refreshSite)]);
  const result = await f.run('refresh', refreshSite);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /config refresh refused: this task needs an accepted human-only staging card/);
  await assert.rejects(readFile(f.log));
});

test('config refresh refuses off origin main, a dirty checkout, or no live upload', async (t) => {
  const f = await refreshFixture(t);
  await writeFile(join(f.cwd, 'src', 'app.js'), 'uncommitted');
  let result = await f.run('refresh', refreshSite);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /clean checkout/);
  git(f.cwd, 'checkout', '-q', '--', 'src/app.js');

  await f.commit('src/app.js', 'local only');
  result = await f.run('refresh', refreshSite);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /config refresh requires a checkout at exactly origin main/);
  git(f.cwd, 'reset', '-q', '--hard', 'HEAD~1');

  f.setDeploys([{ state: 'error', title: `gsam-source:prod:${f.base}` },
    { state: 'ready', title: `gsam-source:preview:12:${f.base}` }]);
  result = await f.run('refresh', refreshSite);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /has no guarded production upload to refresh/);

  f.setDeploys([{ state: 'ready', title: `gsam-source:prod:${'a'.repeat(40)}` }]);
  f.setInteractions([stagingCard('a'.repeat(40), {}, refreshSite)]);
  result = await f.run('refresh', refreshSite);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /is not on main/);
  await assert.rejects(readFile(f.log));
});

// GRE-4202: Greatstone website staging (gre3833) is the one staging site, and it serves the Next copy.
const nextStaging = 'gre3833-next-db-staging';

async function nextStagingFixture(t) {
  const f = await fixture(t);
  f.serve(nextStaging);
  git(f.cwd, 'checkout', '-q', 'main');
  f.env.TREE_LOG = join(f.cwd, 'bin', 'tree.txt');
  f.env.TOML_LOG = join(f.cwd, 'bin', 'toml.txt');
  return f;
}

test('Greatstone website staging uploads the prepared Next copy of the commit with its own staging card', async (t) => {
  const f = await nextStagingFixture(t);
  f.setInteractions([stagingCard(f.base, {}, nextStaging)]);
  const result = await f.run('prod', nextStaging);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(await readFile(f.log, 'utf8'),
    `deploy --site 6689e558-855b-40b1-be45-c530531fed45 --message gsam-source:prod:${f.base} --prod\n`);
  assert.equal(await readFile(f.env.TREE_LOG, 'utf8'), 'npm ci in original\nnetlify in original\n');
  // The CLI build cannot read the catalogue as anon, so it reads the live public catalogue over HTTP, still required.
  const toml = await readFile(f.env.TOML_LOG, 'utf8');
  assert.match(toml, /NEXT_CATALOGUE_REQUIRED = "1"\n  NEXT_CATALOGUE_API = "https:\/\/greatstoneint\.com\/api\/catalogue"/);
  assert.doesNotMatch(toml, /NEXT_CATALOGUE_FIXTURE/);
  assert.doesNotMatch(result.stdout, /Editor alias step/);
});

test('Greatstone website staging refuses a card for another site or no card', async (t) => {
  const f = await nextStagingFixture(t);
  for (const cards of [[], [stagingCard(f.base)], [stagingCard(f.base, { status: 'pending' }, nextStaging)]]) {
    f.setInteractions(cards);
    const result = await f.run('prod', nextStaging);
    assert.equal(result.status, 1, JSON.stringify(cards));
    assert.match(result.stderr, /needs an accepted human-only staging card for gre3833-next-db-staging/);
  }
  await assert.rejects(readFile(f.log));
});

test('a Greatstone website staging card never authorises the public site', async (t) => {
  const f = await nextStagingFixture(t);
  f.servePublicSite();
  f.setInteractions([stagingCard(f.base, {}, nextStaging)]);
  const result = await f.run('prod', 'greatstone-home');
  assert.equal(result.status, 1);
  await assert.rejects(readFile(f.log));
});

test('config refresh re-uploads the live Next copy on Greatstone website staging', async (t) => {
  const f = await refreshFixture(t);
  f.serve(nextStaging);
  f.setInteractions([stagingCard(f.base, {}, nextStaging)]);
  const result = await f.run('refresh', nextStaging);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(await readFile(f.log, 'utf8'),
    `deploy --site 6689e558-855b-40b1-be45-c530531fed45 --message gsam-source:prod:${f.base} --prod\n`);
  assert.equal(await readFile(f.env.TREE_LOG, 'utf8'), 'npm ci in original\nnetlify in original\n');
});

// Staging holds the edits (John, 7 Nov): main goes to staging with no card, then the public site
// takes the exact commit staging holds, behind the weekly-release card.
test('staging uploads the Next copy of main to the staging site with no card, and leaves the editor alias alone', async (t) => {
  const f = await fixture(t);
  f.env.TOML_LOG = join(f.cwd, 'bin', 'toml.txt');
  f.serve('gre3833-next-db-staging');
  git(f.cwd, 'checkout', '-q', 'main');
  const result = await f.run('staging', 'gre3833-next-db-staging');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(await readFile(f.log, 'utf8'),
    `deploy --site 6689e558-855b-40b1-be45-c530531fed45 --message gsam-source:staging:${f.base} --prod --json\n`);
  const toml = await readFile(f.env.TOML_LOG, 'utf8');
  assert.match(toml, /NEXT_CATALOGUE_API/);
  // GRE-7227: the staging build is kept out of search engines.
  assert.match(toml, /^  GSAM_SITE_NOINDEX = "1"$/m);
  assert.match(toml, /\[\[headers\]\]\n  for = "\/\*"\n  \[headers\.values\]\n    X-Robots-Tag = "noindex, nofollow"/);
  assert.match(result.stdout, /Published draft-1: ___netlify-server-handler present \(2 functions\), noindex \(X-Robots-Tag noindex, nofollow, robots\.txt Disallow: \/\), 7 pages and 4 APIs answered 200; Insights snapshot age unknown$/m);
  assert.deepEqual(f.restores, []);
});

// GRE-7645: the Insights snapshot sat unchanged for 29 days and nothing said so. An old one warns, never blocks.
test('a staging upload with an old Insights snapshot still publishes, with a warning in the Published line', async (t) => {
  const f = await fixture(t);
  f.serve('gre3833-next-db-staging');
  git(f.cwd, 'checkout', '-q', 'main');
  await f.commit('next-proof/data/intelligence-snapshot.json', JSON.stringify({ version: 1, date: '2026-11-07' }));
  const result = await f.run('staging', 'gre3833-next-db-staging');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Published draft-1: .*APIs answered 200; WARNING: Insights snapshot \d+ days old \(2026-11-07\), over 2 days; check the daily Insights refresh$/m);
  assert.deepEqual(f.restores, []);
});

// GRE-7227: staging carries drafts John has not approved, so a staging upload that search engines could index is put back.
test('a staging upload without the noindex header or the Disallow robots.txt puts the earlier staging deploy back and fails', async (t) => {
  const f = await fixture(t);
  f.serve('gre3833-next-db-staging');
  git(f.cwd, 'checkout', '-q', 'main');
  f.noindex.tag = null;
  f.noindex.robots = 'User-agent: *\nAllow: /\nDisallow: /admin\n';
  const result = await f.run('staging', 'gre3833-next-db-staging');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /\/ sent X-Robots-Tag none, not noindex, nofollow, \/robots\.txt does not say Disallow: \/ after publishing draft-1 to gre3833-next-db-staging; restored live-before/);
  assert.doesNotMatch(result.stdout, /Published/);
  assert.deepEqual(f.restores, ['live-before']);
});

test('the public site upload is never built as noindex (GRE-7227)', async (t) => {
  const f = await weeklyTrain(t);
  f.env.TOML_LOG = join(f.cwd, 'bin', 'toml.txt');
  const result = await f.run('prod', 'greatstone-home');
  assert.equal(result.status, 0, result.stderr);
  const toml = await readFile(f.env.TOML_LOG, 'utf8');
  assert.match(toml, /NEXT_CATALOGUE_API/);
  assert.doesNotMatch(toml, /GSAM_SITE_NOINDEX|X-Robots-Tag/);
});

// GRE-6350: on 26 Nov two staging uploads published without Next's server handler, every page 404, and still passed.
test('a staging upload without the Next server handler puts the earlier staging deploy back and fails', async (t) => {
  const f = await fixture(t);
  f.serve('gre3833-next-db-staging');
  git(f.cwd, 'checkout', '-q', 'main');
  f.functions.splice(0, 1);
  const result = await f.run('staging', 'gre3833-next-db-staging');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /___netlify-server-handler missing \(1 functions\) after publishing draft-1 to gre3833-next-db-staging; restored live-before/);
  assert.deepEqual(f.restores, ['live-before']);
});

test('a staging upload whose home page does not answer 200 puts the earlier staging deploy back and fails', async (t) => {
  const f = await fixture(t);
  f.serve('gre3833-next-db-staging');
  git(f.cwd, 'checkout', '-q', 'main');
  f.failing.add('/');
  const result = await f.run('staging', 'gre3833-next-db-staging');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /\/ answered 500 after publishing draft-1 to gre3833-next-db-staging; restored live-before/);
  assert.deepEqual(f.restores, ['live-before']);
});

// GRE-7162: staging checks the same pages and APIs as the live promote, so a broken /shop or API fails here.
test('a staging upload whose /shop or an API does not answer 200 puts the earlier staging deploy back and fails', async (t) => {
  const f = await fixture(t);
  f.serve('gre3833-next-db-staging');
  git(f.cwd, 'checkout', '-q', 'main');
  f.failing.add('/shop');
  f.failing.add('/api/catalogue');
  const result = await f.run('staging', 'gre3833-next-db-staging');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /\/shop answered 500, \/api\/catalogue answered 500 after publishing draft-1 to gre3833-next-db-staging; restored live-before/);
  assert.doesNotMatch(result.stdout, /answered 200/);
  assert.deepEqual(f.restores, ['live-before']);
});

test('staging refuses a branch that is not main, and any other site', async (t) => {
  const f = await fixture(t);
  await f.commit('src/app.js', 'pr code');
  let result = await f.run('staging', 'gre3833-next-db-staging');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /staging requires main/);
  git(f.cwd, 'checkout', '-q', 'main');
  for (const other of ['greatstone-home', 'gre1795-website-db-staging']) {
    result = await f.run('staging', other);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /staging deploys only gre3833-next-db-staging/);
  }
  await assert.rejects(readFile(f.log));
});

test('the public site takes the commit staging serves once main has moved on, only with its ticket', async (t) => {
  const f = await publicTrain(t);
  const staged = f.base;
  const remote = await mkdtemp(join(tmpdir(), 'deploy-remote-'));
  t.after(() => rm(remote, { recursive: true, force: true }));
  git(f.cwd, 'init', '-q', '--bare', remote);
  git(f.cwd, 'remote', 'add', 'origin', remote);
  await f.commit('src/app.js', 'newer main code');
  git(f.cwd, 'push', '-q', 'origin', 'main');
  git(f.cwd, 'checkout', '-q', '--detach', staged);
  let result = await f.run('prod', 'greatstone-home');
  assert.equal(result.status, 0, result.stderr);
  assert.match(await readFile(f.log, 'utf8'), new RegExp(`gsam-source:prod:${staged} --prod --json`));
  // main's newer commit is not what staging serves, so a ticket for it is refused.
  await rm(`${f.log}.baked.json`, { force: true });
  git(f.cwd, 'checkout', '-q', 'main');
  f.env.GSAM_DEPLOY_TICKET = f.deployTicket({ sha: git(f.cwd, 'rev-parse', 'HEAD') });
  result = await f.run('prod', 'greatstone-home');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /staging no longer serves/);
});

// Next cutover step 4: the public site is checked before it is published, and put back if its APIs fail after.
test('the public promote uploads as production, then checks the live site', async (t) => {
  const f = await weeklyTrain(t);
  const result = await f.run('prod', 'greatstone-home');
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(f.restores, []);
  assert.match(result.stdout, /Fallback: the deploy live before this one is live-before/);
  assert.match(result.stdout, /Published draft-1: 9 pages and 4 APIs answered 200; Insights snapshot age unknown$/m);
});

test('a page failing on the live site after the upload puts the earlier deploy back', async (t) => {
  const f = await weeklyTrain(t);
  f.failing.add('/shop');
  const result = await f.run('prod', 'greatstone-home');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /\/shop failed after publishing draft-1; restored live-before/);
  assert.deepEqual(f.restores, ['live-before']);
});

test('an API failing after the upload puts the earlier live deploy back at once', async (t) => {
  const f = await weeklyTrain(t);
  f.failing.add('/api/catalogue');
  const result = await f.run('prod', 'greatstone-home');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /\/api\/catalogue failed after publishing draft-1; restored live-before/);
  assert.deepEqual(f.restores, ['live-before']);
});

// The rehearsal (7 Nov): the public promote, run on staging with no card, with a failure that can be planted.
test('a rehearsal runs the checked promote on staging and never touches the public site', async (t) => {
  const f = await fixture(t);
  f.serve('gre3833-next-db-staging');
  git(f.cwd, 'checkout', '-q', 'main');
  const result = await f.run('rehearse', 'gre3833-next-db-staging');
  assert.equal(result.status, 0, result.stderr);
  assert.match(await readFile(f.log, 'utf8'), /^deploy --site 6689e558-855b-40b1-be45-c530531fed45 --message gsam-source:staging:[0-9a-f]{40} --prod --json$/m);
  assert.doesNotMatch(await readFile(f.log, 'utf8'), /3b1e97e6-e184-4251-badd-deed532be3ab --message/);
  assert.deepEqual(f.restores, []);
});

test('a planted API failure in a rehearsal puts the earlier staging deploy back', async (t) => {
  const f = await fixture(t);
  f.serve('gre3833-next-db-staging');
  git(f.cwd, 'checkout', '-q', 'main');
  f.env.REHEARSE_FAIL_API = '/api/catalogue';
  const result = await f.run('rehearse', 'gre3833-next-db-staging');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /\/api\/catalogue \(planted\) failed after publishing draft-1; restored live-before/);
  assert.deepEqual(f.restores, ['live-before']);
});

test('a rehearsal refuses the public site, and a planted failure is ignored outside a rehearsal', async (t) => {
  let f = await fixture(t);
  git(f.cwd, 'checkout', '-q', 'main');
  const refused = await f.run('rehearse', 'greatstone-home');
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /rehearse deploys only gre3833-next-db-staging/);
  f = await weeklyTrain(t);
  f.env.REHEARSE_FAIL_API = '/api/catalogue';
  const promoted = await f.run('prod', 'greatstone-home');
  assert.equal(promoted.status, 0, promoted.stderr);
});

// The deploy lock every machine sees (7 Nov): a holder on another machine stops a second deploy of the same site.
test('a deploy held on another machine is refused; a stale or finished one is not', async (t) => {
  const f = await fixture(t);
  f.serve('gre3833-next-db-staging');
  git(f.cwd, 'checkout', '-q', 'main');
  const key = 'gre3833-next-db-staging-staging';
  const hold = (at) => writeFile(f.env.SHARED_LOCK_FILE, JSON.stringify({ [key]: { etag: 'e1', value: { own: 'other', host: 'gsam-pc', pid: 1, identity: 'x', at } } }));
  await hold(new Date().toISOString());
  let result = await f.run('staging', 'gre3833-next-db-staging');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /another deploy of gre3833-next-db-staging \(staging\) is running on gsam-pc/);
  await assert.rejects(readFile(f.log));
  await hold(new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString());
  result = await f.run('staging', 'gre3833-next-db-staging');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Took over a stale deploy lock from gsam-pc/);
  // released after the run, so the next deploy goes straight ahead
  assert.deepEqual(JSON.parse(await readFile(f.env.SHARED_LOCK_FILE, 'utf8')), {});
});

// GSAM content releases (Next cutover, content wiring): staging's store holds what Publish wrote; Deploy promotes it.
const entry = (slug) => ({ id: slug, slug, fields: { data: { id: slug, slug } } });
const goodCatalogue = { offerings: [entry('sample-product')], categories: [entry('documents')], vendors: [entry('sample-vendor')] };

// `live` also points the public store at the same release, so a Deploy carries the commit only.
async function stageContent(f, number = 4, { collections = goodCatalogue, live = false } = {}) {
  const { createHash } = await import('node:crypto');
  const file = Buffer.from(JSON.stringify({ ...htmlSample, release: number, collections }));
  const sha256 = createHash('sha256').update(file).digest('hex');
  const current = { schema: 1, release: number, key: `releases/${number}.json`, sha256, switchedAt: '2026-11-07T10:00:00.000Z', fence: 3 };
  f.env.CONTENT_STORE_DIR = join(f.cwd, 'bin');
  await writeFile(join(f.cwd, 'bin', 'gre3833-next-db-staging.json'), JSON.stringify({
    current: Buffer.from(JSON.stringify(current)).toString('base64'),
    [current.key]: file.toString('base64'),
    'media/abc.png': Buffer.from('png').toString('base64'),
  }));
  const publicFile = join(f.cwd, 'bin', 'greatstone-home.json');
  if (live) await writeFile(publicFile, JSON.stringify({ current: Buffer.from(JSON.stringify(current)).toString('base64') }));
  else await rm(publicFile, { force: true });
  return { current, line: `Content release ${number} (sha256 ${sha256.slice(0, 12)})` };
}
const stagingStore = async (f) => JSON.parse(await readFile(join(f.cwd, 'bin', 'gre3833-next-db-staging.json'), 'utf8'));
const publicStore = async (f) => { try { return JSON.parse(await readFile(join(f.cwd, 'bin', 'greatstone-home.json'), 'utf8')); } catch { return {}; } };

test('Deploy promotes the staged content release with the commit, only when the ticket names it', async (t) => {
  const f = await weeklyTrain(t);
  const { current } = await stageContent(f);
  f.env.GSAM_DEPLOY_TICKET = f.deployTicket({ release: 3 });
  let result = await f.run('prod', 'greatstone-home');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /content release changed since GSAM signed it/);
  assert.deepEqual(await publicStore(f), {});
  f.env.GSAM_DEPLOY_TICKET = f.deployTicket();
  result = await f.run('prod', 'greatstone-home');
  assert.equal(result.status, 0, result.stderr);
  const store = await publicStore(f);
  assert.deepEqual(JSON.parse(Buffer.from(store.current, 'base64')), current);
  assert.ok(store['releases/4.json'] && store['media/abc.png']);
  assert.match(result.stdout, /Promoted Content release 4/);
});

test('a failed promote puts the public content pointer back', async (t) => {
  const f = await weeklyTrain(t);
  await stageContent(f);
  f.failing.add('/api/catalogue');
  const result = await f.run('prod', 'greatstone-home');
  assert.equal(result.status, 1);
  assert.deepEqual(f.restores, ['live-before']);
  assert.equal((await publicStore(f)).current, undefined);
});

test('a staging content task forces the staging upload and must match staging\'s store', async (t) => {
  const f = await fixture(t);
  git(f.cwd, 'checkout', '-q', 'main');
  f.serve('gre3833-next-db-staging');
  f.setDeploys([{ state: 'ready', title: `gsam-source:staging:${f.base}` }]);
  await stageContent(f);
  f.env.GSAM_CONTENT_RELEASE = '3';
  let result = await f.run('staging', 'gre3833-next-db-staging');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /holds content release 4, not 3/);
  f.env.GSAM_CONTENT_RELEASE = '4';
  result = await f.run('staging', 'gre3833-next-db-staging');
  assert.equal(result.status, 0, result.stderr);
  assert.match(await readFile(f.log, 'utf8'), /--message gsam-source:staging:/);
  // A staging upload no longer rebuilds the editor alias (12 Nov); the public deploy does.
  assert.doesNotMatch(await readFile(f.log, 'utf8'), /branch:gsam-editor|^alias /m);
});

// GRE-4707: on 8 Nov a Deploy put content release 1 (no /consultancy, 0 products) on the public site.
// The pre-Deploy gate reads staging's release and pages before any upload or content move.
async function assertRefusedBeforeUpload(f, result, reason) {
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Deploy refused before upload: /);
  assert.match(result.stderr, reason);
  assert.match(result.stderr, /Nothing changed on greatstone-home/);
  await assert.rejects(readFile(f.log));
  assert.deepEqual(f.restores, []);
}

test('a staged release with 0 products, categories or vendors is refused before upload', async (t) => {
  for (const empty of ['offerings', 'categories', 'vendors']) {
    const f = await weeklyTrain(t);
    const { current } = await stageContent(f, 4, { collections: { ...goodCatalogue, [empty]: [] } });
    f.env.GSAM_DEPLOY_TICKET = f.deployTicket({ sha256: current.sha256 });
    const result = await f.run('prod', 'greatstone-home');
    const named = empty === 'offerings' ? 'products' : empty;
    await assertRefusedBeforeUpload(f, result, new RegExp(`staging's Content release 4 \\(sha256 [0-9a-f]{12}\\) has 0 ${named}`));
    // The public content pointer never moved.
    assert.deepEqual(await publicStore(f), {});
  }
});

test('a key page that fails on staging is refused before upload', async (t) => {
  for (const path of ['/consultancy', '/consultancy/transformation-services', '/product/sample-product', '/shop/sample-vendor']) {
    const f = await weeklyTrain(t);
    f.staging.failing.set(path, 404);
    const result = await f.run('prod', 'greatstone-home');
    await assertRefusedBeforeUpload(f, result, new RegExp(`${path} answered 404 on gre3833-next-db-staging`));
  }
  let f = await weeklyTrain(t);
  f.staging.emptyShop = true;
  await assertRefusedBeforeUpload(f, await f.run('prod', 'greatstone-home'), /\/shop lists 0 products on gre3833-next-db-staging/);
  f = await weeklyTrain(t);
  f.staging.release = '3';
  await assertRefusedBeforeUpload(f, await f.run('prod', 'greatstone-home'), /serves content release 3, not 4/);
});

test('staging with no content release is refused before upload', async (t) => {
  const f = await weeklyTrain(t);
  await rm(join(f.cwd, 'bin', 'gre3833-next-db-staging.json'));
  const result = await f.run('prod', 'greatstone-home');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /deploy ticket refused: staging's content release changed/);
  await assert.rejects(readFile(f.log));
});

test('a good staged release passes the gate (redirects followed) and its product page is checked live', async (t) => {
  const f = await weeklyTrain(t);
  f.staging.redirects.add('/about');
  const result = await f.run('prod', 'greatstone-home');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Pre-Deploy gate passed: staging's Content release 4 \(sha256 [0-9a-f]{12}\) has 1 products, 1 categories, 1 vendors; 8 key pages answered 200/);
  assert.match(await readFile(f.log, 'utf8'), /--prod --json/);
});

test('the live check fails and restores when /shop lists 0 products or the product page fails', async (t) => {
  for (const failure of ['/shop (empty)', '/product/sample-product', '/consultancy']) {
    const f = await weeklyTrain(t);
    f.failing.add(failure);
    const result = await f.run('prod', 'greatstone-home');
    assert.equal(result.status, 1);
    const shown = failure === '/shop (empty)' ? '/shop (0 products)' : failure;
    assert.match(result.stderr, new RegExp(`${shown.replace(/[()]/g, '\\$&')} failed after publishing draft-1; restored live-before`));
    assert.deepEqual(f.restores, ['live-before']);
  }
});

test('the gate dry run reads staging only and prints the reason', async (t) => {
  const f = await fixture(t);
  await stageContent(f, 4, { collections: { ...goodCatalogue, offerings: [] } });
  const result = await runIn(f, ['check', 'greatstone-home']);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Deploy refused before upload: staging's Content release 4 .* has 0 products/);
  await assert.rejects(readFile(f.log));
});

// Deploy straight to live (John, 13 Nov): a commit on main and a content release GSAM uploaded beside staging's,
// with staging's commit and pointer left alone. The ticket's signed mode is bound to the run's action input.
async function directTrain(t) {
  const f = await publicTrain(t);
  // Staging serves another commit and release 4; the direct release is 5, never pointed at on staging.
  f.setDeploys([{ state: 'ready', title: `gsam-source:staging:${'e'.repeat(40)}` }]);
  const { createHash } = await import('node:crypto');
  const file = Buffer.from(JSON.stringify({ ...htmlSample, release: 5, collections: goodCatalogue }));
  const sha256 = createHash('sha256').update(file).digest('hex');
  const store = await stagingStore(f);
  store['releases/5.json'] = file.toString('base64');
  await writeFile(join(f.cwd, 'bin', 'gre3833-next-db-staging.json'), JSON.stringify(store));
  f.stagingCurrentBefore = store.current;
  f.directTicket = (fields = {}, key) => ticket({ mode: 'direct', sha: f.base, release: 5, sha256, ...fields }, key);
  f.env.GSAM_DEPLOY_TICKET = f.directTicket();
  f.env.GSAM_DEPLOY_ACTION = 'direct';
  return f;
}

test('a direct ticket puts main\'s commit and its own content release live, without reading or moving staging', async (t) => {
  const f = await directTrain(t);
  const result = await f.run('prod', 'greatstone-home');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Deploy straight to live: ticket [0-9a-f-]{36} accepted/);
  assert.match(result.stdout, /not checked on staging/);
  assert.match(result.stdout, /Promoted Content release 5/);
  assert.match(await readFile(f.log, 'utf8'), new RegExp(`^deploy --site 3b1e97e6-e184-4251-badd-deed532be3ab --message gsam-source:prod:${f.base} --prod --json`));
  const promoted = JSON.parse(Buffer.from((await publicStore(f)).current, 'base64'));
  assert.equal(promoted.release, 5);
  // The pointer must pass the engine build's own check (it had no fence on 22 and 27 Nov).
  const { validateCurrent } = await import('../next-proof/gsam-release.mjs');
  assert.equal(validateCurrent(promoted), null);
  assert.equal((await stagingStore(f)).current, f.stagingCurrentBefore);
  // Single use, as any ticket.
  await rm(f.log);
  await rm(`${f.log}.baked.json`, { force: true });
  assert.match((await f.run('prod', 'greatstone-home')).stderr, /deploy ticket refused: it has been used already/);
});

test('a direct Deploy is still checked live and put back when a check fails', async (t) => {
  const f = await directTrain(t);
  f.failing.add('/api/catalogue');
  const result = await f.run('prod', 'greatstone-home');
  assert.equal(result.status, 1);
  assert.deepEqual(f.restores, ['live-before']);
  assert.equal(JSON.parse(Buffer.from((await publicStore(f)).current, 'base64')).release, 4);
});

test('a ticket runs only as its own mode: staging as direct, direct as staging, or no mode, are refused before upload', async (t) => {
  const f = await directTrain(t);
  const cases = [
    [f.deployTicket(), 'direct', /this run is a direct, the ticket is for a deploy/],
    [f.directTicket(), 'deploy', /this run is a deploy, the ticket is for a direct/],
    [f.directTicket(), 'rollback', /this run is a rollback, the ticket is for a direct/],
    [f.deployTicket({ mode: undefined }), 'deploy', /a Deploy ticket must name its mode/],
    [f.deployTicket({ mode: 'later' }), 'deploy', /a Deploy ticket must name its mode/],
    [f.directTicket({ sha256: '0'.repeat(64) }), 'direct', /Content release 5 .* is missing or does not match the ticket/],
    [f.directTicket({ release: 6 }), 'direct', /Content release 6 .* is missing or does not match the ticket/],
    [f.directTicket({ sha: 'c'.repeat(40) }), 'direct', /it names commit c{40}/],
  ];
  for (const [value, action, reason] of cases) {
    f.env.GSAM_DEPLOY_TICKET = value;
    f.env.GSAM_DEPLOY_ACTION = action;
    const result = await f.run('prod', 'greatstone-home');
    assert.equal(result.status, 1, `${reason}\n${result.stderr}`);
    assert.match(result.stderr, new RegExp(`deploy ticket refused: ${reason.source}`));
  }
  await assert.rejects(readFile(f.log));
  // The workflow's first step refuses the swap too, before checkout.
  const cli = new URL('./deploy-ticket.mjs', import.meta.url).pathname;
  const runCli = (value, action) => spawnSync(process.execPath, [cli], { encoding: 'utf8', env: { ...f.env, GSAM_DEPLOY_TICKET: value, GSAM_DEPLOY_ACTION: action } });
  assert.match(runCli(f.deployTicket(), 'direct').stderr, /this run is a direct, the ticket is for a deploy/);
  assert.match(runCli(f.directTicket(), 'deploy').stderr, /this run is a deploy, the ticket is for a direct/);
  const ok = runCli(f.directTicket(), 'direct');
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(ok.stdout, `action=deploy\nmode=direct\nsha=${f.base}\n`);
});

test('a direct ticket for a commit that is not on main is refused', async (t) => {
  const f = await directTrain(t);
  git(f.cwd, 'checkout', '-q', 'test-pr');
  await f.commit('src/app.js', 'branch only');
  const sha = git(f.cwd, 'rev-parse', 'HEAD');
  f.env.GSAM_DEPLOY_TICKET = f.directTicket({ sha });
  const result = await f.run('prod', 'greatstone-home');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /deploy ticket refused: commit [0-9a-f]{40} is not on main/);
  await assert.rejects(readFile(f.log));
});

