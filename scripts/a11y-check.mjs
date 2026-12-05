// Warn-only accessibility check (GRE-7228, register row 254). Runs axe-core (WCAG 2.2 AA rules) through Playwright
// on the top 10 pages at 1440 and 390 wide, prints a count per impact level per page, and writes the full report
// to a11y-report/report.json. It only reports: it always exits 0, so it never fails a PR or a deploy. Making it
// blocking on serious/critical is John's separate decision.
//
// In CI it checks the commit's own Next build (GRE-7329): the job builds with the sample catalogue fixture, starts it on
// localhost and passes A11Y_LOCAL_BASE. Staging is the fallback only for a push to main whose build did not start;
// a PR never falls back to staging, because staging shows main, not the PR. A11Y_BASE overrides both.
import { mkdir, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

export const BASE = 'https://gre3833-next-db-staging.netlify.app';
// Home, the booking page (nav-model BOOK_PAGE), the store, one product (the first on /shop), and the pillar pages.
export const PAGES = ['/', '/contact', '/shop', 'product', '/consultancy', '/dx-consultancy', '/transformation-services',
  '/dev-tools', '/gs-agentic-manager', '/ai-market-intelligence'];
export const WIDTHS = [1440, 390];
export const IMPACTS = ['critical', 'serious', 'moderate', 'minor'];
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

// Where to scan: { base, source }, or base null when a PR's own build did not start.
export function chooseBase(env = process.env) {
  if (env.A11Y_BASE) return { base: env.A11Y_BASE, source: 'A11Y_BASE' };
  if (env.A11Y_LOCAL_BASE) return { base: env.A11Y_LOCAL_BASE, source: 'this commit\'s build' };
  if (env.GITHUB_EVENT_NAME === 'pull_request') return { base: null, source: 'the PR build did not start, so there is nothing of this PR to check' };
  return { base: BASE, source: 'staging' };
}

// One row per page and width: the number of failing elements per impact level, plus the rule ids.
export function summarise(results) {
  const rows = results.map(({ path, width, error, violations = [] }) => {
    const counts = Object.fromEntries(IMPACTS.map((impact) => [impact, 0]));
    for (const v of violations) counts[v.impact in counts ? v.impact : 'minor'] += v.nodes.length;
    return { path, width, error, counts, rules: violations.map((v) => v.id) };
  });
  const totals = Object.fromEntries(IMPACTS.map((impact) => [impact, rows.reduce((sum, row) => sum + row.counts[impact], 0)]));
  return { rows, totals, failedPages: rows.filter((row) => row.error).length };
}

export function formatSummary({ rows, totals, failedPages }) {
  const lines = ['| Page | Width | Critical | Serious | Moderate | Minor | Rules |', '|---|---|---|---|---|---|---|'];
  for (const row of rows) {
    lines.push(row.error
      ? `| ${row.path} | ${row.width} | – | – | – | – | not checked: ${row.error} |`
      : `| ${row.path} | ${row.width} | ${IMPACTS.map((impact) => row.counts[impact]).join(' | ')} | ${row.rules.join(', ') || 'none'} |`);
  }
  lines.push(`| **Total** | | ${IMPACTS.map((impact) => totals[impact]).join(' | ')} | |`);
  lines.push('', `Counts are failing elements. Warn only: this check never fails the job.${failedPages ? ` ${failedPages} page check(s) could not run.` : ''}`);
  return lines.join('\n');
}

async function firstProduct(page, base) {
  await page.goto(new URL('/shop', base).href, { waitUntil: 'networkidle' });
  return page.locator('a[href^="/product/"]').first().getAttribute('href', { timeout: 5000 }).catch(() => null);
}

async function run(base, outDir) {
  const { chromium } = await import('playwright');
  const { default: AxeBuilder } = await import('@axe-core/playwright');
  const browser = await chromium.launch();
  const results = [];
  try {
    for (const width of WIDTHS) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
      const page = await context.newPage();
      const product = await firstProduct(page, base).catch(() => null);
      console.log(`${width} /shop first product: ${product || 'none'}`);
      for (const entry of PAGES) {
        const path = entry === 'product' ? product : entry;
        if (!path) { results.push({ path: '/product/(none on /shop)', width, error: 'no product link on /shop' }); continue; }
        try {
          const response = await page.goto(new URL(path, base).href, { waitUntil: 'networkidle', timeout: 45000 });
          if (!response || response.status() !== 200) throw new Error(`HTTP ${response?.status()}`);
          const landed = new URL(page.url()).pathname;
          console.log(`${width} ${path}: 200${landed !== path ? ` (after redirect to ${landed})` : ''}`);
          const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
          results.push({ path, width, violations });
        } catch (error) {
          results.push({ path, width, error: String(error.message || error).split('\n')[0] });
        }
      }
      await context.close();
    }
  } finally {
    await browser.close();
  }
  const summary = summarise(results);
  const text = formatSummary(summary);
  await mkdir(outDir, { recursive: true });
  await writeFile(`${outDir}/report.json`, JSON.stringify({ base, checkedAt: new Date().toISOString(), tags: TAGS, summary, results }, null, 2));
  await writeFile(`${outDir}/summary.md`, `# Accessibility check (axe-core, warn only)\n\nBase: ${base}\n\n${text}\n`);
  return text;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { base, source } = chooseBase();
  console.log(`Base: ${base || 'none'} (${source})`);
  try {
    if (base) console.log(await run(base, process.env.A11Y_OUT || 'a11y-report'));
  } catch (error) {
    console.log(`Accessibility check could not run: ${error.message}`);
  }
  process.exitCode = 0;
}
