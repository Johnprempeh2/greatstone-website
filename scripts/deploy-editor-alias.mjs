import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import release from '../next-proof/data/release.json' with { type: 'json' };
import { checkBuiltLinks } from '../next-proof/scripts/check-built-links.mjs';
import { SITE_CONTRACT } from '../next-proof/site-contract.mjs';

export const EDITOR_SITE_ID = 'b546812d-8d25-49dc-94c2-e04a5b31bde4';
export const EDITOR_CONTRACT = '2';
const EDITOR_URL = 'https://gsam-editor--greatstone-home.netlify.app/editor/home';

function metaContent(html, name) {
  for (const tag of html.match(/<meta\b[^>]*>/gi) || []) {
    const attributes = Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map((match) => [match[1], match[2]]));
    if (attributes.name === name) return attributes.content;
  }
  return undefined;
}

// expectedCommit is set when the weekly train deploys the alias (GRE-2804): the page must
// report the engine commit of the release tag, not the release file's 000…0 placeholder.
export function checkEditorHtml(html, expectedCommit) {
  const siteId = metaContent(html, 'gsam-editor-site-id');
  const contract = metaContent(html, 'gsam-editor-contract');
  if (siteId !== EDITOR_SITE_ID || contract !== EDITOR_CONTRACT) {
    throw new Error(`Editor alias mismatch: siteId=${siteId || 'missing'}, contract=${contract || 'missing'}; expected ${EDITOR_SITE_ID}, ${EDITOR_CONTRACT}`);
  }
  if (!expectedCommit) return { siteId, contract };
  const commit = metaContent(html, 'gsam-editor-engine-commit');
  if (commit !== expectedCommit) throw new Error(`Editor alias engine commit mismatch: ${commit || 'missing'}; expected ${expectedCommit}`);
  return { siteId, contract, commit };
}

// A fresh alias can drop a request just after upload: "fetch failed" on 12 Nov failed John's Deploy after
// greatstoneint.com was already live (GRE-5171). Network errors and 5xx answers are tried again; a wrong page is not.
export async function fetchWithRetry(url, options, { fetchPage = fetch, attempts = 4, wait = (ms) => new Promise((done) => setTimeout(done, ms)) } = {}) {
  for (let attempt = 1; ; attempt++) {
    let response;
    try { response = await fetchPage(url, { signal: AbortSignal.timeout(30_000), ...options }); }
    catch (error) {
      if (attempt >= attempts) throw new Error(`${url}: ${error.message} after ${attempts} attempts`);
      console.log(`${url}: ${error.message}, trying again (${attempt} of ${attempts})`);
      await wait(5_000 * attempt);
      continue;
    }
    if (response.status < 500 || attempt >= attempts) return response;
    console.log(`${url}: HTTP ${response.status}, trying again (${attempt} of ${attempts})`);
    await wait(5_000 * attempt);
  }
}

export async function verifyEditorAlias(fetchPage = fetch, expectedCommit) {
  const response = await fetchWithRetry(EDITOR_URL, { cache: 'no-store' }, { fetchPage });
  if (!response.ok) throw new Error(`Editor alias returned HTTP ${response.status}`);
  return checkEditorHtml(await response.text(), expectedCommit);
}

async function main() {
  const [site, option] = process.argv.slice(2);
  if (!site || (option && option !== '--check-only')) throw new Error('Usage: node scripts/deploy-editor-alias.mjs <Netlify site UUID> [--check-only]');
  if (!option) {
    const contract = spawnSync('node', ['contracts/check.mjs', '--site-speaks', String(SITE_CONTRACT)], { stdio: 'inherit' });
    if (contract.error) throw contract.error;
    if (contract.status !== 0) throw new Error(`Site contract check failed (${contract.status})`);
    if (!process.env.NETLIFY_AUTH_TOKEN) throw new Error('NETLIFY_AUTH_TOKEN is required');
    const config = await readFile('netlify.toml', 'utf8');
    if (!config.includes(`GSAM_EDITOR_SITE_ID = "${EDITOR_SITE_ID}"`)) throw new Error('Editor build config has the wrong GSAM site ID');
    // The Netlify tool the workflow installed (and caches), not a fresh `npx netlify-cli` download each Deploy.
    const result = spawnSync('netlify', ['deploy', '--alias', 'gsam-editor', '--no-build', '--dir', '.netlify/static', '--site', site], { stdio: 'inherit' });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(`Netlify alias deploy failed (${result.status})`);
  }
  const result = await verifyEditorAlias(fetch, process.env.GSAM_ENGINE_COMMIT);
  const links = await checkBuiltLinks('https://gsam-editor--greatstone-home.netlify.app', release.pages.map((page) => page.path),
    (url) => fetchWithRetry(url));
  if (links.failures.length) throw new Error(`Editor alias link check failed:\n${links.failures.join('\n')}`);
  console.log(`Editor alias verified: siteId=${result.siteId}, contract=${result.contract}${result.commit ? `, engine.commit=${result.commit}` : ''}`);
  console.log(`Editor alias links verified: ${links.pages} pages, ${links.checkedLinks} links`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch((error) => { console.error(error.message); process.exitCode = 1; });
