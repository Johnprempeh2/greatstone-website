import { spawnSync } from 'node:child_process';

// The public Insights snapshot sat unchanged from 7 Nov to 6 Dec and nothing said so (GRE-7645, row 381): the daily
// refresh only shows a red Actions run when it fails. The Published line now names the age of the snapshot the
// deployed commit carries, with a warning past 2 days. It never blocks a deploy.
export const INSIGHTS_SNAPSHOT = 'next-proof/data/intelligence-snapshot.json';
export const INSIGHTS_MAX_DAYS = 2;
export const INSIGHTS_UNKNOWN = 'Insights snapshot age unknown';

/** The evidence words for a snapshot `date` (YYYY-MM-DD), counted in whole UTC days to `now`. */
export function insightsAgeLine(date, now = new Date()) {
  const day = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) ? Date.parse(`${date}T00:00:00Z`) : NaN;
  if (!Number.isFinite(day) || new Date(day).toISOString().slice(0, 10) !== date) return INSIGHTS_UNKNOWN;
  const days = Math.floor((Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - day) / 86_400_000);
  if (days < 0) return INSIGHTS_UNKNOWN;
  const line = `Insights snapshot ${days} day${days === 1 ? '' : 's'} old (${date})`;
  return days > INSIGHTS_MAX_DAYS ? `WARNING: ${line}, over ${INSIGHTS_MAX_DAYS} days; check the daily Insights refresh` : line;
}

/** The snapshot age for the commit being deployed; a missing file or bad JSON gives "age unknown", never a throw. */
export function insightsAge(sha, now = new Date()) {
  const shown = spawnSync('git', ['show', `${sha}:${INSIGHTS_SNAPSHOT}`], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (shown.status !== 0) return INSIGHTS_UNKNOWN;
  try { return insightsAgeLine(JSON.parse(shown.stdout)?.date, now); } catch { return INSIGHTS_UNKNOWN; }
}
