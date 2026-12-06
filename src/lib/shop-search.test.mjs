import test from 'node:test';
import assert from 'node:assert/strict';
import { shopHref, shopSearchAction, suggestedVendor } from './shop-search.mjs';

test('shop fallback keeps the entire keyword in one query parameter', () => {
  let href;
  assert.equal(shopSearchAction('  ', () => {}), null);
  const action = shopSearchAction(' Aspose & PDF? ', (value) => { href = value; });
  action.run();
  assert.equal(action.id, 'search-shop');
  assert.deepEqual([...new URL(href, 'https://example.test').searchParams], [['q', 'Aspose & PDF?']]);
});

test('changing catalogue filters preserves the remaining state and starts at page one', () => {
  assert.equal(shopHref({ q: 'pdf', vendor: 'aspose', page: 4 }, { platform: 'C++' }), '/shop?q=pdf&vendor=aspose&platform=C%2B%2B');
  assert.equal(shopHref({ q: 'pdf' }, { q: '' }), '/shop');
});

test('vendor suggestions are small, unambiguous corrections', () => {
  const vendors = [{ name: 'Aspose', slug: 'aspose' }, { name: 'Apryse', slug: 'apryse' }];
  assert.equal(suggestedVendor('asposee', vendors)?.slug, 'aspose');
  assert.equal(suggestedVendor('aspoe', vendors)?.slug, 'aspose');
  assert.equal(suggestedVendor('Aspose', vendors), null);
  assert.equal(suggestedVendor('pdf', vendors), null);
  assert.equal(suggestedVendor('asposee', [...vendors, { name: 'Asposeed' }]), null);
});
