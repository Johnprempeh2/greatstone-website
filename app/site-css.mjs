// Speed (3 Dec 2026): the site stylesheet and the header, nav and footer CSS are the same on every page of a release
// (about 385 KB on the live site). Inline, each page carried them twice (in the HTML and again in the React data that
// rebuilds the page), so every page weighed about 1 MB. The public render now links them as one file named by a hash
// of its content (app/site-css/[file]/route.js): browsers and Netlify's edge keep it, and each page sends only its own CSS.
// No node: imports, because live design renders HtmlPage in the browser.
import { sanitiseCss } from '../next-proof/css-sanitiser.mjs';
import { CHROME_KEYS } from '../next-proof/chrome-keys.mjs';

const cache = new WeakMap();

// cyrb53: a fast 53-bit string hash, enough to tell one release's CSS from another's.
export function cssHash(text) {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

// The release's shared CSS, in the order the page used to inline it: site stylesheet, then header, nav and footer.
export function sharedReleaseCss(release) {
  if (release && typeof release === 'object' && cache.has(release)) return cache.get(release);
  const media = release.media;
  const site = sanitiseCss(release.stylesheet, { media, fontFace: true });
  const chrome = CHROME_KEYS.map((key) => ({ key, ...sanitiseCss(release.chrome?.[key]?.css, { scope: key, media }) }));
  const css = [site.css, ...chrome.map((item) => item.css)].filter(Boolean).join('\n');
  const removed = [...site.removed.map((item) => `stylesheet: ${item}`), ...chrome.flatMap((item) => item.removed.map((entry) => `${item.key}: ${entry}`))];
  const value = { css, removed, hash: cssHash(css) };
  if (release && typeof release === 'object') cache.set(release, value);
  return value;
}

export const siteCssPath = (hash) => `/site-css/${hash}.css`;
export const siteCssFile = /^([0-9a-z]{1,16})\.css$/;
