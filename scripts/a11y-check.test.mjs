import test from 'node:test';
import assert from 'node:assert/strict';
import { BASE, PAGES, WIDTHS, chooseBase, formatSummary, summarise } from './a11y-check.mjs';

test('the check covers 10 pages at 1440 and 390 wide', () => {
  assert.equal(PAGES.length, 10);
  assert.deepEqual(WIDTHS, [1440, 390]);
});

test('summarise counts failing elements per impact level per page', () => {
  const summary = summarise([
    { path: '/', width: 1440, violations: [
      { id: 'color-contrast', impact: 'serious', nodes: [{}, {}, {}] },
      { id: 'image-alt', impact: 'critical', nodes: [{}] },
    ] },
    { path: '/shop', width: 390, violations: [{ id: 'region', impact: 'moderate', nodes: [{}] }] },
    { path: '/contact', width: 390, error: 'HTTP 500' },
  ]);
  assert.deepEqual(summary.rows[0].counts, { critical: 1, serious: 3, moderate: 0, minor: 0 });
  assert.deepEqual(summary.rows[0].rules, ['color-contrast', 'image-alt']);
  assert.deepEqual(summary.totals, { critical: 1, serious: 3, moderate: 1, minor: 0 });
  assert.equal(summary.failedPages, 1);
  const text = formatSummary(summary);
  assert.match(text, /\| \/ \| 1440 \| 1 \| 3 \| 0 \| 0 \| color-contrast, image-alt \|/);
  assert.match(text, /\/contact \| 390 .*not checked: HTTP 500/);
  assert.match(text, /never fails the job\. 1 page check\(s\) could not run\./);
});

test('a PR scans its own build; staging is the fallback only off a PR', () => {
  const local = 'http://localhost:5181';
  assert.equal(chooseBase({ GITHUB_EVENT_NAME: 'pull_request', A11Y_LOCAL_BASE: local }).base, local);
  assert.equal(chooseBase({ GITHUB_EVENT_NAME: 'push', A11Y_LOCAL_BASE: local }).base, local);
  assert.equal(chooseBase({ GITHUB_EVENT_NAME: 'pull_request' }).base, null);
  assert.equal(chooseBase({ GITHUB_EVENT_NAME: 'push' }).base, BASE);
  assert.equal(chooseBase({ GITHUB_EVENT_NAME: 'pull_request', A11Y_LOCAL_BASE: local, A11Y_BASE: 'https://example.test' }).base, 'https://example.test');
});
