import test from 'node:test';
import assert from 'node:assert/strict';
import { gsamAdminUrl, wantsLegacyAdmin, GSAM_URL } from './gsam-admin.mjs';

test('each old admin tab opens its GSAM Commerce section', () => {
  assert.equal(gsamAdminUrl('pricing'), `${GSAM_URL}/commerce/pricing-rules`);
  assert.equal(gsamAdminUrl('leads'), `${GSAM_URL}/commerce/enquiries`);
  assert.equal(gsamAdminUrl('bulk'), `${GSAM_URL}/commerce/imports`);
  assert.equal(gsamAdminUrl('nope'), `${GSAM_URL}/commerce`);
});

test('the old panel shows only with ?legacy-admin', () => {
  assert.equal(wantsLegacyAdmin('?legacy-admin'), true);
  assert.equal(wantsLegacyAdmin(''), false);
});
