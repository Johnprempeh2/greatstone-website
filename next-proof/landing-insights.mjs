// John, 6 Dec: a short Insights section on the landing that sends people to AI Market Intelligence. It reads the
// same public snapshot as the Insights page (next-proof/data/intelligence-snapshot.json), so the two never disagree:
// the top three frontier models (the Intelligence Index is a measured score, not a rating) and the briefing's lead
// story. Only these few fields reach the landing, never the whole snapshot.
export const INSIGHTS_HREF = '/ai-market-intelligence';

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** The teaser's props from the public snapshot, or null when it has nothing worth showing. */
export function insightsTeaser(snapshot) {
  const models = (snapshot?.boards ?? []).find((view) => view.board === 'frontier_models');
  const top = (models?.entries ?? []).filter((entry) => typeof entry.score === 'number').slice(0, 3)
    .map(({ rank, name, flagship, score, domain }) => ({ rank, name, flagship: flagship || null, score, domain: domain || null }));
  const lead = (snapshot?.news ?? []).find((item) => item.lead) ?? snapshot?.news?.[0] ?? null;
  if (top.length < 3 && !lead) return null;
  return {
    updated: DATE.test(snapshot?.date ?? '') ? snapshot.date : null,
    models: top.length === 3 ? top : [],
    lead: lead ? { headline: lead.headline, sourceName: lead.sourceName || null, date: lead.date || null } : null,
  };
}

/** The landing's blocks with the Insights section placed before the closing conversation block (or last). */
export function withInsightsTeaser(data, snapshot) {
  const teaser = insightsTeaser(snapshot);
  if (!teaser) return data;
  const block = { type: 'TwoDoorsInsights', props: { id: 'two-doors-insights', href: INSIGHTS_HREF, ...teaser } };
  const content = [...data.content];
  const close = content.findIndex((item) => item.type === 'TwoDoorsClose');
  content.splice(close === -1 ? content.length : close, 0, block);
  return { ...data, content };
}
