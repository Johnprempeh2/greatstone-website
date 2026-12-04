import test from 'node:test';
import assert from 'node:assert/strict';
import { PUBLIC_CDN_CACHE, STAGING_ROBOTS_TAG, publicHeaders } from './public-headers.mjs';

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
