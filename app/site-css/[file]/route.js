// Speed (3 Dec 2026): the active release's shared CSS as one cacheable file (app/site-css.mjs). The name is a hash of
// the content, so a matching name is kept for a year. A page cached just before a release can still ask for the old
// name; it gets the current CSS uncached rather than a 404, so no page is ever left unstyled.
import { activeRelease } from '../../release-source.js';
import { sharedReleaseCss, siteCssFile } from '../../site-css.mjs';

export async function GET(_request, { params }) {
  const { file } = await params;
  const match = siteCssFile.exec(file);
  if (!match) return new Response(null, { status: 404 });
  const { release } = await activeRelease();
  const { css, hash } = sharedReleaseCss(release);
  const current = match[1] === hash;
  return new Response(css, { headers: {
    'Content-Type': 'text/css; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    ...(current
      ? { 'Cache-Control': 'public, max-age=31536000, immutable', 'Netlify-CDN-Cache-Control': 'public, durable, max-age=31536000, immutable' }
      : { 'Cache-Control': 'no-store' }),
  } });
}
