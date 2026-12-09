import test from 'node:test';
import assert from 'node:assert/strict';
import { stagingRefreshAllowed } from './staging-refresh.mjs';

const key = 'k'.repeat(40);
test('only staging on the PC, with its key, may drop the cached pages', () => {
  assert.equal(stagingRefreshAllowed({ GSAM_RELEASE_DIR: '/x', GSAM_STAGING_REFRESH_KEY: key }, key), true);
  assert.equal(stagingRefreshAllowed({ GSAM_STAGING_REFRESH_KEY: key }, key), false, 'the public site reads Blobs, so never');
  assert.equal(stagingRefreshAllowed({ GSAM_RELEASE_DIR: '/x', GSAM_STAGING_REFRESH_KEY: key }, 'k'.repeat(39)), false);
  assert.equal(stagingRefreshAllowed({ GSAM_RELEASE_DIR: '/x', GSAM_STAGING_REFRESH_KEY: key }, undefined), false);
  assert.equal(stagingRefreshAllowed({ GSAM_RELEASE_DIR: '/x', GSAM_STAGING_REFRESH_KEY: 'short' }, 'short'), false, 'a weak key is refused');
});
