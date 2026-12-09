// Staging on the PC (John, 6 Dec 2026): after the PC writes newly approved content into GSAM_RELEASE_DIR it asks the
// running site to drop its cached pages, so the change shows at once instead of after the 5 minute revalidate.
// Only a site that reads a release folder takes it, and only with the PC's key; the public site answers 404.
import { timingSafeEqual } from 'node:crypto';

export function stagingRefreshAllowed(env, presented) {
  const key = env.GSAM_STAGING_REFRESH_KEY || '';
  if (!env.GSAM_RELEASE_DIR || key.length < 32 || typeof presented !== 'string') return false;
  const a = Buffer.from(presented);
  const b = Buffer.from(key);
  return a.length === b.length && timingSafeEqual(a, b);
}
