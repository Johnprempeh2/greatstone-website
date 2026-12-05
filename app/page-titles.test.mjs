import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

// Every page gives the browser tab (and GA4's page_title) its own title, from the page or a layout above it
// (GRE-7393). The root layout's fallback does not count: a page that leans on it shows only the company name.
const appDir = dirname(fileURLToPath(import.meta.url));

function pageFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : pageFiles(path);
    return entry.name === 'page.jsx' ? [path] : [];
  });
}

// A static `metadata` with a title, or a generateMetadata that returns one (directly or through pageMetadata).
export function givesTitle(source) {
  const fixed = source.match(/export const metadata\s*=\s*\{([\s\S]*?)\n?\};/);
  if (fixed && /\btitle\s*:/.test(fixed[1])) return true;
  const dynamic = source.match(/export async function generateMetadata\b([\s\S]*?)\n\}/) || source.match(/export async function generateMetadata\b(.*)$/m);
  return Boolean(dynamic && /\btitle\b|pageMetadata\(/.test(dynamic[1]));
}

function titleSource(page) {
  if (givesTitle(readFileSync(page, 'utf8'))) return page;
  for (let dir = dirname(page); dir !== appDir; dir = dirname(dir)) {
    const layout = join(dir, 'layout.jsx');
    if (existsSync(layout) && givesTitle(readFileSync(layout, 'utf8'))) return layout;
  }
  return null;
}

test('every page.jsx has its own tab title, from the page or a layout above it', () => {
  const pages = pageFiles(appDir);
  assert.ok(pages.length >= 26, `expected at least 26 pages, found ${pages.length}`);
  const missing = pages.filter((page) => !titleSource(page)).map((page) => relative(appDir, page));
  assert.deepEqual(missing, [], `these pages have no title (add one to the page or its layout): ${missing.join(', ')}`);
});

test('the nine signed-in pages each name themselves', () => {
  const titles = {
    'account/page.jsx': 'Your account',
    'catalogue/[[...tab]]/page.jsx': 'Catalogue admin',
    'invoice/[orderId]/page.jsx': 'Invoice',
    'join/[token]/page.jsx': 'Join the conversation',
    'my-gsam/page.jsx': 'My GSAM',
    'order-confirmed/page.jsx': 'Order confirmed',
    'org/page.jsx': 'Your organisation',
    'org/e/[id]/page.jsx': 'Your organisation',
    'portal/[[...parts]]/page.jsx': 'Client portal',
  };
  for (const [page, title] of Object.entries(titles)) {
    const source = titleSource(join(appDir, '(private)', page));
    assert.ok(source, `(private)/${page} has no title`);
    assert.match(readFileSync(source, 'utf8'), new RegExp(`title: '${title.replace(/[[\]]/g, '\\$&')} · Greatstone International'`), `(private)/${page}`);
  }
});

test('givesTitle tells a titled page from an untitled one', () => {
  assert.equal(givesTitle("export const metadata = { robots: { index: false, follow: false } };"), false);
  assert.equal(givesTitle("export const metadata = { title: 'Invoice · Greatstone International' };"), true);
  assert.equal(givesTitle('export async function generateMetadata() { return pageMetadata(page, 1); }'), true);
  assert.equal(givesTitle('export default function Page() { return null; }'), false);
});
