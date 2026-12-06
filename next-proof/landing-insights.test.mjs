import test from 'node:test';
import assert from 'node:assert/strict';
import snapshot from './data/intelligence-snapshot.json' with { type: 'json' };
import { landingData } from './landing-copy.mjs';
import { INSIGHTS_HREF, insightsTeaser, withInsightsTeaser } from './landing-insights.mjs';

test('the teaser carries the top three frontier models and the lead story from the committed snapshot', () => {
  const teaser = insightsTeaser(snapshot);
  const models = snapshot.boards.find((view) => view.board === 'frontier_models').entries;
  assert.deepEqual(teaser.models.map((entry) => entry.name), models.slice(0, 3).map((entry) => entry.name));
  assert.equal(teaser.updated, snapshot.date);
  const lead = snapshot.news.find((item) => item.lead) ?? snapshot.news[0];
  assert.equal(teaser.lead.headline, lead.headline);
  assert.ok(JSON.stringify(teaser).length < 2000, 'only a few fields reach the landing');
});

test('the Insights section sits just before the closing conversation block and links to AI Market Intelligence', () => {
  const data = withInsightsTeaser(landingData(), snapshot);
  const types = data.content.map((block) => block.type);
  assert.equal(types.indexOf('TwoDoorsInsights'), types.indexOf('TwoDoorsClose') - 1);
  assert.equal(data.content.find((block) => block.type === 'TwoDoorsInsights').props.href, INSIGHTS_HREF);
  assert.equal(landingData().content.some((block) => block.type === 'TwoDoorsInsights'), false, 'the frozen landing data is untouched');
});

test('an empty snapshot leaves the landing as it was', () => {
  const data = landingData();
  assert.equal(withInsightsTeaser(data, { boards: [], news: [] }), data);
  assert.equal(withInsightsTeaser(data, undefined), data);
});
