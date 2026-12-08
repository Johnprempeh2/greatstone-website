import test from 'node:test';
import assert from 'node:assert/strict';
import { checkEditorHtml, verifyEditorAlias, fetchWithRetry, EDITOR_SITE_ID } from './deploy-editor-alias.mjs';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const page = (siteId, contract) => `<html><head><meta name="gsam-editor-site-id" content="${siteId}"/><meta content="${contract}" name="gsam-editor-contract"/></head></html>`;

test('editor alias guard rejects the proof site and an old editor contract', () => {
  assert.throws(() => checkEditorHtml(page('00000000-0000-4000-8000-000000001833', '2')), /Editor alias mismatch/);
  assert.throws(() => checkEditorHtml(page(EDITOR_SITE_ID, '1')), /Editor alias mismatch/);
  assert.deepEqual(checkEditorHtml(page(EDITOR_SITE_ID, '2')), { siteId: EDITOR_SITE_ID, contract: '2' });
});

// The fakes carry a real status: without one, fetchWithRetry reads it as a 5xx and waits 30 s (GRE-7797).
test('editor alias guard checks the deployed HTTP response', async (t) => {
  const log = t.mock.method(console, 'log', () => {});
  let calls = 0;
  await assert.rejects(verifyEditorAlias(async () => { calls++; return { ok: false, status: 404 }; }), /HTTP 404/);
  assert.equal(calls, 1);
  calls = 0;
  assert.deepEqual(await verifyEditorAlias(async () => { calls++; return { ok: true, status: 200, text: async () => page(EDITOR_SITE_ID, '2') }; }),
    { siteId: EDITOR_SITE_ID, contract: '2' });
  assert.equal(calls, 1);
  assert.equal(log.mock.callCount(), 0);
});

test('a train deploy needs the alias to report the tag commit, not the placeholder', async (t) => {
  const log = t.mock.method(console, 'log', () => {});
  const tag = 'b'.repeat(40);
  const withCommit = (commit) => page(EDITOR_SITE_ID, '2').replace('</head>', `<meta name="gsam-editor-engine-commit" content="${commit}"/></head>`);
  assert.throws(() => checkEditorHtml(page(EDITOR_SITE_ID, '2'), tag), /engine commit mismatch: missing; expected b{40}/);
  assert.throws(() => checkEditorHtml(withCommit('0'.repeat(40)), tag), /engine commit mismatch: 0{40}/);
  assert.deepEqual(checkEditorHtml(withCommit(tag), tag), { siteId: EDITOR_SITE_ID, contract: '2', commit: tag });
  await assert.rejects(verifyEditorAlias(async () => ({ ok: true, status: 200, text: async () => withCommit('c'.repeat(40)) }), tag), /engine commit mismatch/);
  assert.deepEqual(await verifyEditorAlias(async () => ({ ok: true, status: 200, text: async () => withCommit(tag) }), tag),
    { siteId: EDITOR_SITE_ID, contract: '2', commit: tag });
  assert.equal(log.mock.callCount(), 0);
});

test('editor alias refuses a contract failure before starting Netlify', () => {
  const dir = mkdtempSync(join(tmpdir(), 'editor-guard-'));
  try {
    writeFileSync(join(dir, 'node'), '#!/bin/sh\nexit 17\n', { mode: 0o755 });
    writeFileSync(join(dir, 'netlify'), '#!/bin/sh\nprintf called > "$DEPLOY_LOG"\n', { mode: 0o755 });
    const result = spawnSync(process.execPath, [new URL('./deploy-editor-alias.mjs', import.meta.url).pathname, 'test-site'], {
      cwd: dir, encoding: 'utf8', env: { ...process.env, PATH: `${dir}:${process.env.PATH}`,
        NETLIFY_AUTH_TOKEN: 'test-token', DEPLOY_LOG: join(dir, 'deployed') } });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Site contract check failed \(17\)/);
    assert.throws(() => readFileSync(join(dir, 'deployed')));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the alias check tries a dropped request again, but not a wrong answer (GRE-5171)', async () => {
  const noWait = { wait: async () => {} };
  let calls = 0;
  const flaky = async () => { if (++calls < 3) throw new Error('fetch failed'); return { ok: true, status: 200 }; };
  assert.equal((await fetchWithRetry('https://alias.test/', {}, { fetchPage: flaky, ...noWait })).status, 200);
  assert.equal(calls, 3);
  calls = 0;
  const busy = async () => ({ ok: ++calls > 1, status: calls > 1 ? 200 : 502 });
  assert.equal((await fetchWithRetry('https://alias.test/', {}, { fetchPage: busy, ...noWait })).status, 200);
  calls = 0;
  const missing = async () => { calls++; return { ok: false, status: 404 }; };
  assert.equal((await fetchWithRetry('https://alias.test/', {}, { fetchPage: missing, ...noWait })).status, 404);
  assert.equal(calls, 1);
  await assert.rejects(fetchWithRetry('https://alias.test/', {}, { fetchPage: async () => { throw new Error('fetch failed'); }, ...noWait }),
    /fetch failed after 4 attempts/);
});
