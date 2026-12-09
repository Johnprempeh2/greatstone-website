// 6 Dec (John: "we can't afford to be giving false information"): how the public Insights dashboard reads the
// snapshot. Frontier models are ranked on a measured benchmark. AI assistants and tools are shown as a business
// readiness checklist, never as a ranking, because their five checks (0, 10 or 20 each) tie most makers at 90 or 100.

/** The five readiness checks, in the order GSAM's analyst scores them. */
export const CHECKS = [
  { key: 'work', label: 'Does real work', short: 'Work', question: 'does it produce files, code or actions, not only answers', gap: ['Work output not confirmed', 'Answers and research only'] },
  { key: 'integration', label: 'Connects to your systems', short: 'Connect', question: 'does it connect to your systems through an API or connectors', gap: ['Integrations not confirmed', 'Built-in integrations only'] },
  { key: 'governance', label: 'Admin and audit controls', short: 'Admin', question: 'can you manage users, privacy and audit centrally', gap: ['No admin controls confirmed', 'Limited admin controls'] },
  { key: 'deployment', label: 'Hosting choice', short: 'Hosting', question: 'can you choose hosted or self-managed', gap: ['No usable route confirmed', 'One hosting option only'] },
  { key: 'cost', label: 'Clear pricing', short: 'Pricing', question: 'are billing units and limits published', gap: ['No readable pricing', 'Pricing not fully published'] },
];

const total = (entry) => (entry.checks || []).reduce((sum, value) => sum + value, 0);
const byName = (a, b) => a.name.localeCompare(b.name, 'en-GB');

/** What an entry falls short on, in reader words. */
export const gaps = (checks = []) => CHECKS.flatMap((check, i) => (checks[i] < 2 ? [check.gap[checks[i]]] : []));

/** The frontier model an assistant runs on: the same name on the frontier models board. */
export const modelFor = (entry, models) => (models?.entries ?? []).find((model) => model.name === entry.name && typeof model.score === 'number') ?? null;

/** Assistants in order of the measured strength of their model, then readiness; those on other makers' models last. */
export function byCapability(entries = [], models) {
  const score = (entry) => modelFor(entry, models)?.score ?? -1;
  return [...entries].sort((a, b) => score(b) - score(a) || total(b) - total(a) || byName(a, b));
}

/** Tools in order of checks met, then by name: no invented ranking between equals. */
export const byReadiness = (entries = []) => [...entries].sort((a, b) => total(b) - total(a) || byName(a, b));

const money = (value) => `US$${value}`;
/** Price, speed and context in one reader line, or null. */
export function specLine(specs) {
  if (!specs) return null;
  const parts = [];
  if (typeof specs.priceIn === 'number' && typeof specs.priceOut === 'number') parts.push(`${money(specs.priceIn)} in, ${money(specs.priceOut)} out per million tokens`);
  if (typeof specs.speed === 'number') parts.push(`${specs.speed} tokens a second`);
  if (specs.context) parts.push(`${specs.context} context`);
  return parts.length ? parts.join('. ') : null;
}

const topFive = (entries) => entries.filter((entry) => typeof entry.score === 'number').slice(0, 5);
/** The cheapest output price among the five strongest models. */
export const valuePick = (entries = []) => topFive(entries).filter((entry) => typeof entry.specs?.priceOut === 'number')
  .sort((a, b) => a.specs.priceOut - b.specs.priceOut || b.score - a.score)[0] ?? null;
/** The fastest among the five strongest models. */
export const fastestPick = (entries = []) => topFive(entries).filter((entry) => typeof entry.specs?.speed === 'number')
  .sort((a, b) => b.specs.speed - a.specs.speed)[0] ?? null;

/** News newest first, the lead story first among its day. */
export const sortNews = (items = []) => [...items].sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.lead ? 1 : 0) - (a.lead ? 1 : 0));
