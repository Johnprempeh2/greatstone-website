import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { publicIntelligence, vendorLogo } from './intelligence-public.mjs';
import snapshot from './data/intelligence-snapshot.json' with { type: 'json' };

const boards = {
  boards: [
    { board: 'ai_systems', snapshotDate: '2026-11-04', comparedTo: '2026-10-28', entries: [
      { rank: 1, name: 'Alpha', maker: 'Alpha Labs', score: 100, url: 'https://alpha.example/pricing', domain: 'alpha.example', verdict: 'Holds first place.', movement: { rankDelta: 0, scoreDelta: 0, isNew: false } },
      { rank: 2, name: 'Beta', score: 90, url: 'javascript:alert(1)', verdict: 'GSAM uses this one.' },
    ] },
    { board: 'frontier_models', snapshotDate: '2026-11-04', entries: [
      { rank: 1, name: 'Gamma', score: 60, specs: { speed: 88.2, context: '1M', priceIn: 4, hle: null, secret: 'x' } },
    ] },
    { board: 'internal_board', snapshotDate: '2026-11-04', entries: [{ rank: 1, name: 'Hidden' }] },
  ],
};

const briefing = {
  reportDate: '2026-11-04', status: 'published', headline: 'Alpha ships a thing',
  sections: {
    news: [
      { headline: 'Alpha ships', url: 'https://alpha.example/news', sourceName: 'Alpha', tag: 'Models', date: '2026-11-03', lead: true,
        verdict: 'A real change.', points: ['One.', 'Greatstone should look at this.'], lens: 'Our lens.', take: 'Our take.', action: 'Ask Keystone to act.' },
      { headline: 'No link', url: 'http://plain.example' },
    ],
    radar: { movers: [{ name: 'Gamma', direction: 'up', note: 'Index 59 to 60.' }, { name: 'Delta', direction: 'sideways' }], emerging: [{ name: 'E' }] },
  },
};

test('keeps only public fields and drops internal text', () => {
  const out = publicIntelligence({ boards, briefing });
  assert.equal(out.date, '2026-11-04');
  assert.deepEqual(out.boards.map((view) => view.board), ['ai_systems', 'frontier_models']);
  const [alpha, beta] = out.boards[0].entries;
  assert.equal(alpha.url, 'https://alpha.example/pricing');
  assert.equal(beta.url, undefined, 'non-https links are dropped');
  assert.equal(beta.verdict, undefined, 'text naming GSAM is dropped');
  assert.deepEqual(out.boards[1].entries[0].specs, { speed: 88.2, context: '1M', priceIn: 4 });
  const [lead] = out.news;
  assert.equal(out.news.length, 1, 'news without an https link is dropped');
  assert.deepEqual(lead.points, ['One.']);
  for (const key of ['lens', 'take', 'action']) assert.equal(key in lead, false);
  assert.deepEqual(out.movers.map((item) => item.name), ['Gamma']);
  assert.equal('emerging' in out, false);
});

test('an unpublished briefing contributes nothing', () => {
  const out = publicIntelligence({ boards, briefing: { ...briefing, status: 'draft' } });
  assert.equal(out.headline, null);
  assert.deepEqual(out.news, []);
  assert.equal(out.boards.length, 2);
});

test('the committed snapshot is public-safe', () => {
  const raw = JSON.stringify(snapshot);
  assert.doesNotMatch(raw, /greatstone|gsam|lodestone|keystone|"lens"|"take"|"action"/i);
  assert.ok(snapshot.boards.length >= 1 && snapshot.news.length >= 1);
  assert.deepEqual(publicIntelligence({ boards: { boards: snapshot.boards.map((view) => ({ ...view, snapshotDate: view.date })) }, briefing: null }).boards, snapshot.boards);
});

test('GRE-1861: news pictures in the committed snapshot are saved on the site, with the headline as alt text', () => {
  const pictured = snapshot.news.filter((item) => item.image);
  assert.ok(pictured.length >= 1);
  for (const item of pictured) {
    assert.match(item.image.src, /^\/assets\/intel\/news\/[a-f0-9]{16}\.(webp|png|jpg|gif|avif)$/);
    assert.ok(existsSync(new URL(`../public${item.image.src}`, import.meta.url)), item.image.src);
    assert.equal(item.image.alt, item.headline);
  }
});

test('GRE-1861: vendor logos are only the self-hosted marks; anything else falls back to a monogram', () => {
  assert.equal(vendorLogo('openai.com'), '/assets/intel/logos/openai.com.svg');
  assert.equal(vendorLogo('alpha.example'), null);
  assert.equal(vendorLogo('../../etc/passwd'), null);
  assert.equal(vendorLogo(undefined), null);
  const domains = [...snapshot.boards.flatMap((view) => view.entries), ...snapshot.news, ...snapshot.movers].map((item) => item.domain);
  for (const logo of domains.map(vendorLogo).filter(Boolean)) assert.ok(existsSync(new URL(`../public${logo}`, import.meta.url)), logo);
});

test('readiness checks come from the verdict tail; the scoring log itself never reaches the site', async () => {
  const { readinessChecks } = await import('./intelligence-public.mjs');
  assert.deepEqual(readinessChecks({ verdict: '6 Dec: 90 held. Hosted only, D 10. 20/20/20/10/20.' }), [2, 2, 2, 1, 2]);
  assert.equal(readinessChecks({ verdict: 'No tail here.' }), null);
  assert.equal(readinessChecks({ verdict: '20/20/20/15/20' }), null, 'only 0, 10 or 20 are checklist values');
  const out = publicIntelligence({ boards: { boards: [{ board: 'ai_systems', snapshotDate: '2026-12-06', entries: [
    { rank: 1, name: 'Le Chat / Vibe', maker: 'Mistral', score: 100, url: 'https://docs.mistral.ai/notes', domain: 'mistral.ai', verdict: '6 Dec: 100 held. 20/20/20/20/20.' }] }] }, briefing: null });
  const [entry] = out.boards[0].entries;
  assert.deepEqual(entry.checks, [2, 2, 2, 2, 2]);
  assert.equal('verdict' in entry, false);
  for (const view of snapshot.boards) for (const row of view.entries) assert.equal('verdict' in row, false, `${row.name} has no scoring log`);
});

test('an entry whose source is about something else is not linked and its checks are under review', async () => {
  const { sourceMatches } = await import('./intelligence-public.mjs');
  assert.equal(sourceMatches({ name: 'Cursor', maker: 'Anysphere', domain: 'cursor.com', url: 'https://docs.grok.com/build/agents-window/account/teams/pricing' }), false);
  for (const ok of [
    { name: 'Grok', maker: 'xAI', domain: 'x.ai', url: 'https://docs.grok.com/docs/models' },
    { name: 'Kimi', maker: 'Moonshot AI', domain: 'kimi.com', url: 'https://huggingface.co/moonshotai/Kimi-K3.1-Pro' },
    { name: 'Meta AI', maker: 'Meta', domain: 'meta.com', url: 'https://about.fb.com/news/2026/11/muse/' },
    { name: 'Qwen', maker: 'Alibaba', domain: 'qwen.ai', url: 'https://www.alibabacloud.com/help/en/model-studio/' },
    { name: 'Claude', maker: 'Anthropic', domain: 'anthropic.com', url: 'https://artificialanalysis.ai/models/claude-fable-5-2' },
    { name: 'Hermes Agent', maker: 'Nous Research', domain: 'nousresearch.com', url: 'https://github.com/NousResearch/hermes-agent/releases' },
  ]) assert.equal(sourceMatches(ok), true, ok.name);
  const out = publicIntelligence({ boards: { boards: [{ board: 'tools_agents', snapshotDate: '2026-12-06', entries: [
    { rank: 7, name: 'Cursor', maker: 'Anysphere', score: 100, domain: 'cursor.com', url: 'https://docs.grok.com/build/x', verdict: 'Grok Build pricing. 20/20/20/20/20.' }] }] }, briefing: null });
  const [cursor] = out.boards[0].entries;
  assert.equal(cursor.url, undefined);
  assert.equal(cursor.checks, undefined);
  assert.equal(cursor.review, true);
  for (const view of snapshot.boards) for (const row of view.entries) assert.equal(sourceMatches(row), row.review !== true, row.name);
});

test('a verdict written for readers ("… Checks: 20/20/20/10/20.") becomes the summary; a scoring log does not', async () => {
  const { readerSummary, readinessChecks } = await import('./intelligence-public.mjs');
  const verdict = 'Strong all-rounder for teams already on Google Workspace. Checks: 20/20/20/10/20.';
  assert.equal(readerSummary({ verdict }), 'Strong all-rounder for teams already on Google Workspace.');
  assert.deepEqual(readinessChecks({ verdict }), [2, 2, 2, 1, 2]);
  assert.equal(readerSummary({ verdict: '6 Dec: 90 held. Hosted only, D 10. 20/20/20/10/20.' }), null);
  assert.equal(readerSummary({ verdict: '6 Dec: 65 held. AA Index v5.0.2 still 64.77 at max.' }), null);
});
