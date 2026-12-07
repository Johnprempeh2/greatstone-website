import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { insightsAge, insightsAgeLine, INSIGHTS_SNAPSHOT } from './insights-age.mjs';

const now = new Date('2026-12-07T09:30:00Z');

test('a fresh snapshot gives its age in days, with no warning', () => {
  assert.equal(insightsAgeLine('2026-12-07', now), 'Insights snapshot 0 days old (2026-12-07)');
  assert.equal(insightsAgeLine('2026-12-06', now), 'Insights snapshot 1 day old (2026-12-06)');
  assert.equal(insightsAgeLine('2026-12-05', now), 'Insights snapshot 2 days old (2026-12-05)');
});

test('a snapshot over 2 days old gives a warning in the same line', () => {
  assert.equal(insightsAgeLine('2026-12-04', now),
    'WARNING: Insights snapshot 3 days old (2026-12-04), over 2 days; check the daily Insights refresh');
  // GRE-7645: the snapshot that sat unchanged from 7 Nov.
  assert.match(insightsAgeLine('2026-11-07', now), /^WARNING: Insights snapshot 30 days old/);
});

test('a missing, malformed or future date gives "age unknown", not a crash', () => {
  for (const date of [undefined, null, '', 42, '7 Dec 2026', '2026-13-01', '2026-02-30', '2026-12-08'])
    assert.equal(insightsAgeLine(date, now), 'Insights snapshot age unknown', String(date));
});

test('the age is read from the snapshot in the deployed commit; no file or bad JSON gives "age unknown"', async (t) => {
  const repo = await mkdtemp(join(tmpdir(), 'insights-age-'));
  t.after(() => rm(repo, { recursive: true, force: true }));
  const git = (...args) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: repo, encoding: 'utf8' }).stdout.trim();
  const commit = async (body) => {
    await mkdir(join(repo, 'next-proof/data'), { recursive: true });
    await writeFile(join(repo, INSIGHTS_SNAPSHOT), body);
    git('add', '-A'); git('commit', '-q', '-m', 'snapshot');
    return git('rev-parse', 'HEAD');
  };
  git('init', '-q');
  git('commit', '-q', '--allow-empty', '-m', 'empty');
  const empty = git('rev-parse', 'HEAD');
  const old = await commit(JSON.stringify({ version: 1, date: '2026-11-07' }));
  const broken = await commit('{ not json');
  const cwd = process.cwd();
  process.chdir(repo);
  t.after(() => process.chdir(cwd));
  assert.equal(insightsAge(empty, now), 'Insights snapshot age unknown');
  assert.match(insightsAge(old, now), /^WARNING: Insights snapshot 30 days old \(2026-11-07\)/);
  assert.equal(insightsAge(broken, now), 'Insights snapshot age unknown');
  assert.equal(insightsAge('0'.repeat(40), now), 'Insights snapshot age unknown');
});
