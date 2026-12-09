import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cssHash, sharedReleaseCss, siteCssFile, siteCssPath } from './site-css.mjs';

const release = (stylesheet, header = '.a{color:red}') => ({ media: {}, stylesheet, chrome: { header: { css: header }, nav: { css: '' }, footer: { css: '.f{margin:0}' } } });

test('speed: the shared CSS is the site stylesheet then header, nav and footer, named by its content', () => {
  const one = sharedReleaseCss(release('body{margin:0}'));
  assert.match(one.css, /margin:0/);
  assert.ok(one.css.indexOf('body') < one.css.indexOf('.a'), 'site stylesheet first');
  assert.ok(one.css.indexOf('.a') < one.css.indexOf('.f'), 'footer last');
  assert.equal(one.hash, sharedReleaseCss(release('body{margin:0}')).hash, 'same content, same name');
  assert.notEqual(one.hash, sharedReleaseCss(release('body{margin:1px}')).hash, 'new content, new name');
  assert.match(siteCssPath(one.hash).split('/').pop(), siteCssFile);
  assert.equal(cssHash(''), cssHash(''));
});

test('speed: only the public render links the shared CSS; live design and checks keep it inline', () => {
  const page = readFileSync(new URL('./HtmlPage.jsx', import.meta.url), 'utf8');
  assert.match(page, /linkedCss = false/);
  assert.match(page, /linkedCss && !placeholders && !markIslands/);
  assert.match(readFileSync(new URL('./ProofPage.jsx', import.meta.url), 'utf8'), /<HtmlPage page=\{page\} release=\{release\} linkedCss \/>/);
  assert.doesNotMatch(readFileSync(new URL('./live-design/LiveDraft.jsx', import.meta.url), 'utf8'), /linkedCss/);
});

test('speed: a stale CSS name gets the current CSS uncached, never a 404', () => {
  const route = readFileSync(new URL('./site-css/[file]/route.js', import.meta.url), 'utf8');
  assert.match(route, /'Cache-Control': 'no-store'/);
  assert.match(route, /immutable/);
});

test('speed: public pages do not import the page editor', () => {
  const blocks = readFileSync(new URL('./ProofBlocks.jsx', import.meta.url), 'utf8');
  assert.doesNotMatch(blocks, /^import .*editor\//m);
  assert.match(blocks, /lazy\(\(\) => import\('\.\/editor\/PageSceneField\.jsx'\)\)/);
});
