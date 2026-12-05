import test from 'node:test';
import assert from 'node:assert/strict';
import { FONT_BROWSER_CACHE, PUBLIC_CDN_CACHE, STAGING_ROBOTS_TAG, STATIC_BROWSER_CACHE, publicHeaders } from './public-headers.mjs';

const get = (pathname, search = '') => publicHeaders({ method: 'GET', pathname, search });

test('public pages may be cached by the CDN with revalidation, and carry the Vite security headers (cutover gaps 4, 6)', () => {
  for (const path of ['/', '/about', '/shop/aspose', '/product/x']) {
    const h = get(path);
    assert.equal(h['Netlify-CDN-Cache-Control'], PUBLIC_CDN_CACHE, path);
    assert.equal(h['Referrer-Policy'], 'strict-origin-when-cross-origin');
    assert.equal(h['Permissions-Policy'], 'camera=(), microphone=(self), geolocation=()');
    assert.equal(h['Strict-Transport-Security'], 'max-age=63072000; includeSubDomains');
  }
});

test('signed-in, client, API, query and non-GET requests are never CDN cached', () => {
  for (const path of ['/account', '/my-gsam', '/org', '/portal/x', '/join/t', '/invoice/1', '/api/catalogue', '/privacy/interviews'])
    assert.equal(get(path)['Netlify-CDN-Cache-Control'], undefined, path);
  assert.equal(get('/shop', '?q=pdf')['Netlify-CDN-Cache-Control'], undefined);
  assert.equal(publicHeaders({ method: 'POST', pathname: '/', search: '' })['Netlify-CDN-Cache-Control'], undefined);
});

test('speed: public pages share one durable CDN copy worldwide', () => {
  assert.match(PUBLIC_CDN_CACHE, /\bdurable\b/);
  assert.match(PUBLIC_CDN_CACHE, /s-maxage=300/);
});

test('speed: fonts and pictures are kept by the browser, pages are not', () => {
  assert.equal(get('/fonts/montserrat-latin.woff2')['Cache-Control'], FONT_BROWSER_CACHE);
  for (const path of ['/pillars/relief/people_normal.webp', '/assets/greatstone-logo-web.png', '/motion/previews/orbit.webm', '/favicon.svg'])
    assert.equal(get(path)['Cache-Control'], STATIC_BROWSER_CACHE, path);
  for (const path of ['/', '/about', '/shop']) assert.equal(get(path)['Cache-Control'], undefined, path);
  assert.doesNotMatch(STATIC_BROWSER_CACHE, /immutable/);
  // Release media sets its own immutable header in its route; signed-in and API paths stay untouched.
  for (const path of ['/media/' + 'a'.repeat(64) + '.png', '/api/x.png']) assert.equal(get(path)['Cache-Control'], undefined, path);
});

test('a staging build sends noindex on every public response; production sends none (GRE-7227)', () => {
  assert.equal(STAGING_ROBOTS_TAG, 'noindex, nofollow');
  for (const [method, path, search] of [['GET', '/', ''], ['GET', '/shop', '?q=pdf'], ['GET', '/api/catalogue', ''], ['POST', '/', ''], ['HEAD', '/robots.txt', '']]) {
    assert.equal(publicHeaders({ method, pathname: path, search, noindex: true })['X-Robots-Tag'], STAGING_ROBOTS_TAG, path);
    assert.equal(publicHeaders({ method, pathname: path, search })['X-Robots-Tag'], undefined, path);
    assert.equal(publicHeaders({ method, pathname: path, search, noindex: false })['X-Robots-Tag'], undefined, path);
  }
  // Nothing else changes for production.
  assert.deepEqual(Object.keys(get('/')).sort(), ['Netlify-CDN-Cache-Control', 'Permissions-Policy', 'Referrer-Policy', 'Strict-Transport-Security']);
});
