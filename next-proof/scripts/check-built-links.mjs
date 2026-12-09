import { Window } from 'happy-dom';
import { pathToFileURL } from 'node:url';
import release from '../data/release.json' with { type: 'json' };
import { legacyHashDestination } from '../legacy-hashes.mjs';
import { isHidden } from '../hidden-routes.mjs';

export async function checkBuiltLinks(base, paths, fetchPage = fetch) {
  const failures = [];
  const htmlByPath = new Map();
  const pagePaths = paths.map((path) => new URL(path, base).pathname);
  let checkedLinks = 0;
  let mappedLegacy = 0;
  // One parsed document per page, closed at the end. A new happy-dom Window for every anchor link, never
  // closed, kept hundreds of copies of 1 MB pages alive: the editor alias check ran out of memory (4 GB) on
  // 6 Dec and failed John's Deploy straight to live after greatstoneint.com was already live.
  const windows = [];
  const documents = new Map();
  function documentFor(path, html, url) {
    if (!documents.has(path)) {
      const window = new Window({ url });
      windows.push(window);
      window.document.write(html);
      documents.set(path, window.document);
    }
    return documents.get(path);
  }

  async function page(path) {
    if (!htmlByPath.has(path)) {
      htmlByPath.set(path, (async () => {
        const response = await fetchPage(new URL(path, base));
        return { status: response.status, html: response.ok ? await response.text() : '' };
      })());
    }
    return htmlByPath.get(path);
  }

  try {
    for (const path of pagePaths) {
      const current = await page(path);
      if (current.status !== 200) { failures.push(`${path}: built page returned ${current.status}`); continue; }
      const document = documentFor(path, current.html, new URL(path, base).href);
      for (const node of document.querySelectorAll('a[href], button[formaction], input[formaction]')) {
        const href = node.getAttribute('href') ?? node.getAttribute('formaction');
        if (!href || /^(mailto:|tel:)/i.test(href)) continue;
        checkedLinks++;
        if (/^#go\//i.test(href)) failures.push(`${path}: ${href} is a legacy link`);
        let target;
        try { target = new URL(href, new URL(path, base)); }
        catch { failures.push(`${path}: invalid link ${href}`); continue; }
        if (target.origin !== new URL(base).origin) continue;
        const destination = legacyHashDestination(target.hash, target.pathname, pagePaths,
          (id) => target.pathname === path && Boolean(document.getElementById(id)));
        if (destination) {
          mappedLegacy++;
          target = new URL(destination, base);
        }
        const landing = await page(target.pathname + target.search);
        if (landing.status !== 200) { failures.push(`${path}: ${href} returned ${landing.status}`); continue; }
        if (target.hash) {
          const landingPath = target.pathname + target.search;
          const landingDocument = target.pathname === path && !destination ? document
            : documentFor(landingPath, landing.html, new URL(landingPath, base).href);
          let id;
          try { id = decodeURIComponent(target.hash.slice(1)); }
          catch { failures.push(`${path}: invalid anchor ${href}`); continue; }
          if (!landingDocument.getElementById(id)) failures.push(`${path}: ${href} has no #${id} anchor`);
        }
      }
    }
  } finally {
    await Promise.all(windows.map((window) => window.happyDOM.close()));
  }
  return { pages: pagePaths.length, checkedLinks, mappedLegacy, failures };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const base = process.env.PROOF_BASE || 'http://127.0.0.1:5181';
  const result = await checkBuiltLinks(base, release.pages.map((page) => page.path).filter((path) => !isHidden(path)));
  console.log(`Checked ${result.pages} built pages, ${result.checkedLinks} internal/link candidates, ${result.mappedLegacy} legacy hashes: ${result.failures.length} failure(s)`);
  for (const failure of result.failures) console.error(failure);
  if (result.failures.length) process.exitCode = 1;
}
