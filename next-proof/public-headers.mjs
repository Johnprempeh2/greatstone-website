// Headers for a public (non-frame) response (Next cutover gaps 4 and 6).
// Public pages hold no per-visitor content (sign-in state is read in the browser), so Netlify's CDN may
// keep them for 5 minutes and serve a stale copy for a day while it refetches. Signed-in, client,
// checkout, editor and API routes, and any URL with a query, are never cached.
const uncachedPath = /^\/(?:api|account|org|portal|catalogue|invoice|join|my-gsam|order-confirmed|privacy|live-design|editor|preview|effect-preview|html-export|html-sample|media|site-css|_release|_islands)(?:\/|$)/;
// Speed (3 Dec 2026): `durable` shares one cached copy across Netlify's whole edge network, so a visitor in Accra or
// Sydney gets a page another region already fetched instead of a fresh render from the origin region.
export const PUBLIC_CDN_CACHE = 'public, durable, s-maxage=300, stale-while-revalidate=86400';
// Unhashed static files (fonts, pictures, clips) keep their names across deploys, so browsers keep them a while
// and revalidate after (never immutable), as the Vite site's public/_headers did. Fonts change least.
const staticFile = /\.(?:woff2?|png|jpe?g|webp|avif|gif|svg|ico|mp4|webm)$/i;
export const STATIC_BROWSER_CACHE = 'public, max-age=604800, stale-while-revalidate=86400';
export const FONT_BROWSER_CACHE = 'public, max-age=2592000, stale-while-revalidate=86400';
// Staging carries drafts John has not approved, so a staging build (GSAM_SITE_NOINDEX, set only by
// scripts/deploy-site.mjs for the staging site) keeps every page out of search engines (GRE-7227).
export const STAGING_ROBOTS_TAG = 'noindex, nofollow';

export function publicHeaders({ method, pathname, search, noindex = false }) {
  // The same security headers the Vite site sends from public/_headers, which Next does not apply.
  const headers = {
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(self), geolocation=()',
    'Strict-Transport-Security': 'max-age=63072000; includeSubDomains',
  };
  if (noindex) headers['X-Robots-Tag'] = STAGING_ROBOTS_TAG;
  if (['GET', 'HEAD'].includes(method) && !uncachedPath.test(pathname) && !search) {
    headers['Netlify-CDN-Cache-Control'] = PUBLIC_CDN_CACHE;
    if (staticFile.test(pathname)) headers['Cache-Control'] = /\.woff2?$/i.test(pathname) ? FONT_BROWSER_CACHE : STATIC_BROWSER_CACHE;
  }
  return headers;
}
