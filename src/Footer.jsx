import { BRAND_TAGLINE } from './lib/brand.mjs';
import { safeMailto } from './lib/safe-url.js';
import { analyticsConfigured, openConsentSettings } from './lib/analytics.js';
import { FOOTER_CSS } from './footer-css.mjs';

const LOGO = '/assets/greatstone-logo-web.png';
const LOGO_WEBP = '/assets/greatstone-logo-web.webp'; // 47% smaller twin; only offered for the built-in default logo
// A page link's address. The Vite studio routes by hash; the Next site passes hrefFor with real paths.
const hashHref = (slug) => '#' + slug;

// John, 29 Nov 2026: a curated footer in three groups instead of every page in the release, so no duplicates
// and no Home link (the logo goes home). Links are public addresses, the same in the studio and the site.
const GROUPS = [
  ['Consultancy', [['/dx-consultancy', 'DX Consultancy'], ['/transformation-services', 'Transformation Services'], ['/industries', 'Industries'], ['/ai-market-intelligence', 'Executive Intelligence']]],
  ['Products', [['/gs-agentic-manager', 'GS Agentic Manager'], ['/dev-tools', 'DX Dev Tools']]],
  ['Company', [['/about', 'About Greatstone'], ['/how-we-help', 'How We Help'], ['/method', 'How We Work'], ['/climb', 'The Climb']]],
];
const GROUP_CLASS = { Consultancy: 'gsf-con', Products: 'gsf-pro', Company: 'gsf-com' };
const LEGAL = [['/privacy', 'Privacy'], ['/cookies', 'Cookies'], ['/terms', 'Terms']];

// The real site footer, so the studio closes the page exactly like the live site. Global chrome, view mode only.
export default function Footer({ order, onNavigate, logo, tagline, siteName, footerEmail, legalName, hrefFor = hashHref, cookieSettings = analyticsConfigured }) {
  const year = new Date().getFullYear();
  const logoSrc = logo || LOGO;
  const brandName = siteName || 'Greatstone International';
  const mail = footerEmail || 'dx@greatstonesoftware.co.uk';
  const legal = legalName || 'Greatstone International Ltd';
  return (
    <footer className="site-footer gsf">
      <style dangerouslySetInnerHTML={{ __html: FOOTER_CSS }} />
      <div className="gsf-in">
        <div className="gsf-brand">
          <a className="gsf-logo" href={hrefFor === hashHref ? '#' : hrefFor(order[0])} aria-label={`${brandName}, home`} onClick={(e) => { e.preventDefault(); onNavigate(order[0]); }}><picture>{logoSrc === LOGO && <source type="image/webp" srcSet={LOGO_WEBP} />}<img src={logoSrc} alt={brandName} width="800" height="160" loading="lazy" decoding="async" onError={(e) => { e.currentTarget.style.display = 'none'; }} /></picture></a>
          <p className="gsf-tag">{tagline || BRAND_TAGLINE}</p>
          <a className="gsf-mail" href={safeMailto(mail)}>{mail}</a>
          <a className="gsf-cta" href="/contact">Begin Your Transformation</a>
        </div>
        <nav className="gsf-nav" aria-label="Footer">
          {GROUPS.map(([title, links]) => (
            <div key={title} className={`gsf-col ${GROUP_CLASS[title]}`}><h2 className="gsf-h">{title}</h2><ul>{links.map(([href, label]) => <li key={href}><a href={href}>{label}</a></li>)}</ul></div>
          ))}
        </nav>
        <div className="gsf-bar">
          <p className="gsf-copy">© {year} {legal}</p>
          {/* "Cookie settings" reopens the consent banner (GRE-659); shown only when analytics is configured. */}
          <nav className="gsf-legal" aria-label="Legal">
            {LEGAL.map(([href, label]) => <a key={href} href={href}>{label}</a>)}
            {cookieSettings && <button type="button" className="foot-cookie-settings" onClick={openConsentSettings}>Cookie settings</button>}
          </nav>
        </div>
      </div>
    </footer>
  );
}
