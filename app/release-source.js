import 'server-only';
import { getStore } from '@netlify/blobs';
import { unstable_cache } from 'next/cache';
import { cache } from 'react';
import baked from '../next-proof/data/release.json';
import { createReleaseReader } from '../next-proof/release-reader.mjs';
import { releaseIdentity } from '../next-proof/release-identity.mjs';
import { dirReleaseStore } from '../next-proof/dir-release-store.mjs';

const storeName = process.env.GSAM_RELEASE_BLOBS_STORE || 'gsam-content';
const identity = releaseIdentity(process.env, baked);
// Staging on the PC (John, 6 Dec 2026) reads its content from a folder GSAM keeps current, not from Netlify Blobs.
const releaseDir = process.env.GSAM_RELEASE_DIR || '';
export const releaseStore = () => releaseDir ? dirReleaseStore(releaseDir) : getStore({ name: storeName, siteID: process.env.NETLIFY_SITE_ID });
const readReleaseFile = async (number) => {
  const value = await releaseStore().get(`releases/${number}.json`, { type: 'text' });
  if (value === null) {
    const error = new Error('MissingRelease');
    error.code = 'MISSING_RELEASE';
    error.number = number;
    throw error;
  }
  return value;
};
// On the PC a release is re-made under the same number while content is approved, so it is read fresh each time.
const readRelease = releaseDir ? readReleaseFile
  : unstable_cache(readReleaseFile, ['website-release', storeName, identity.siteId], { tags: ['website-release'] });

const reader = createReleaseReader({
  baked,
  siteId: identity.siteId,
  orgId: identity.orgId,
  readCurrent: async () => {
    if (!identity.readsCurrent) {
      const error = new Error('ReleaseIdentityNotConfigured');
      error.code = 'NOT_CONFIGURED';
      throw error;
    }
    return releaseStore().get('current', { type: 'json', consistency: 'strong' });
  },
  readRelease,
});

export const activeRelease = cache(reader);
