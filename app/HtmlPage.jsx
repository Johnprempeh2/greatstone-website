// GRE-3776: the renderer for schema 2 releases. A page is HTML inside the shared chrome (header, nav and
// footer are HTML documents too) with one site stylesheet. Every document is sanitised here, at render
// time, and becomes React elements; no HTML string reaches the browser unescaped.
import { createElement } from 'react';
import { BOOKING_URL } from '../src/lib/booking.js';
import { sanitiseHtml } from '../next-proof/html-sanitiser.mjs';
import { sanitiseCss } from '../next-proof/css-sanitiser.mjs';
import { ISLANDS, islandPlaceholderCss } from '../next-proof/islands.mjs';
import { CHROME_KEYS } from '../next-proof/chrome-keys.mjs';
import { CookieSettings } from './ConsentAnalytics.jsx';
// Speed (3 Dec 2026): through app/lazy-client.jsx, so a page downloads only the islands it shows.
import { IslandBlock, AccountEntry, AnimationIsland, DxHeroIsland, QuoteIsland, ServiceBasketIsland, SiteSearch, StoneIsland, TideBackdropIsland, TimeCostIsland } from './lazy-client.jsx';
import ProductListIsland from './ProductListIsland.jsx';
import IntelDashboardIsland from './IntelDashboardIsland.jsx';
import { Region } from './html-regions.mjs';
import TwoDoorsLanding from './TwoDoorsLanding.jsx';
import CaseStudiesIsland from './CaseStudiesIsland.jsx';
import formBlocks from '../next-proof/frozen/form-blocks.json';
import HtmlBehaviours from './HtmlBehaviours.jsx';
import { ldScript } from '../src/lib/ld-json.mjs';
import { publicNavOrder } from '../src/lib/nav-order.js';
import { siteChrome } from './site-chrome.mjs';
import { sharedReleaseCss, siteCssPath } from './site-css.mjs';
import { releaseServices, withReleaseServices, categoryServices } from '../next-proof/service-pages.mjs';

const REACT_NAMES = { class: 'className', tabindex: 'tabIndex', colspan: 'colSpan', rowspan: 'rowSpan', srcset: 'srcSet', datetime: 'dateTime', hreflang: 'hrefLang' };
const BOOLEANS = new Set(['hidden', 'open', 'reversed']);
const COMPONENTS = { CookieSettings, QuoteIsland, AccountEntry, StoneIsland, AnimationIsland, DxHeroIsland, ProductList: ProductListIsland, TwoDoorsLanding, SiteSearch, IntelDashboard: IntelDashboardIsland, CaseStudies: CaseStudiesIsland, ServiceBasket: ServiceBasketIsland, TimeCostIsland, TideBackdropIsland };
// Islands that read release data on the server get the release; browser islands get only their props.
// GRE-6331: the landing and the case-studies island read the release's verified case studies.
const RELEASE_ISLANDS = new Set(['ProductList', 'TwoDoorsLanding', 'CaseStudies']);
// GRE-3862: the site search gets the public pages it lists, not the whole release.
const searchLinks = (release) => {
  const { order, pages, paths } = siteChrome(release);
  return publicNavOrder(order, pages, false).map((slug) => ({ label: pages[slug].title, href: paths[slug] }));
};
// GRE-3778: the frozen landing renders Puck blocks, which need the page's forms and paths.
const PAGE_ISLANDS = new Set(['TwoDoorsLanding', 'CaseStudies']);

// GRE-3778: SVG presentation attributes (stroke-width, stop-color…) take React's camelCase names.
const reactName = (name) => REACT_NAMES[name]
  || (name.includes('-') && !/^(data|aria)-/.test(name) ? name.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase()) : name);

function reactProps(attributes) {
  return Object.fromEntries(Object.entries(attributes).map(([name, value]) => [reactName(name), BOOLEANS.has(name) ? true : value]));
}

function toReact(nodes, context, path = 'n') {
  return nodes.map((node, index) => {
    const key = `${path}.${index}`;
    if (node.type === 'text') return node.value;
    if (node.type === 'island') {
      const island = ISLANDS[node.name];
      const rendered = islandElement(node, island, context, key);
      // GSAM live design: mark what an island renders, so the editor's Pick can say it is built in code
      // (locked) instead of offering a removal that could never save. display: contents keeps the layout.
      return context.markIslands && !context.placeholders
        ? createElement('div', { key, 'data-gs-island': node.name, 'data-gs-island-label': island.label, style: { display: 'contents' } }, rendered)
        : rendered;
    }
    const attrs = node.attributes;
    if (context.footerLinks && node.tag === 'a' && attrs.href === '/gs-agentic-manager') {
      if (context.footerLinks.has(attrs.href)) return null;
      context.footerLinks.add(attrs.href);
    }
    const oldShopLabel = context.inChrome && node.tag === 'a' && attrs.href === '/shop'
      && node.children.length === 1 && node.children[0].type === 'text' && node.children[0].value.trim() === 'Products';
    const children = oldShopLabel ? ['Software catalogue'] : node.children.length ? toReact(node.children, context, key) : [];
    if (context.contactHero && node.attributes.class?.split(/\s+/).includes('b-hero-inner')) {
      children.push(<nav className="gs-contact-shortcuts" aria-label="Contact options" key="contact-options">
        <a className="b-cta" href={BOOKING_URL}>Book a conversation</a>
        <a className="b-cta ghost" href="#enquiry">Send an enquiry</a>
      </nav>);
    }
    const bookingLink = context.contactHero && node.tag === 'a' && attrs.href === '#book';
    return createElement(node.tag, { key, ...reactProps(attrs), ...(bookingLink ? { href: BOOKING_URL } : {}) }, children.length ? children : undefined);
  });
}

function islandElement(node, island, context, key) {
  // GRE-3777: the placeholder view shows the tag as GSAM live design does, with islandPlaceholderCss.
  if (context.placeholders) return createElement('gs-island', { key, name: node.name, ...node.attributes });
  if (island.component) return createElement(COMPONENTS[island.component],
    { key, ...node.props, ...(RELEASE_ISLANDS.has(island.component) ? { release: context.release } : {}),
      ...(PAGE_ISLANDS.has(island.component) ? { forms: context.forms, pagePaths: context.pagePaths } : {}),
      ...(island.component === 'SiteSearch' ? { links: context.searchLinks ||= searchLinks(context.release) } : {}),
      // GRE-6446: only this category's services, and only what the list shows.
      ...(island.component === 'ServiceBasket' ? { services: categoryServices(context.services, node.props.category) } : {}),
      ...(island.component === 'TwoDoorsLanding' && context.markIslands ? { markFields: true } : {}) });
  // GRE-3778: a block island exported from a Puck page (forms; GRE-3789 the catalogue) keeps its published props (`data-block`, frozen at export).
  const { blockId, ...props } = node.props;
  const frozen = blockId && Object.hasOwn(formBlocks, blockId) ? formBlocks[blockId] : {};
  return <IslandBlock key={key} type={island.block}
    props={withReleaseServices(island.block, { ...frozen, ...props, ...(island.block === 'BookDeepDive' && context.pageSlug === 'contact' ? { bookingHref: BOOKING_URL } : {}), id: `island-${key.replace(/\./g, '-')}` }, context.services)}
    pageSlug={context.pageSlug} forms={context.forms} pagePaths={context.pagePaths} />;
}

function region(document, scope, context) {
  const { nodes, removed } = sanitiseHtml(document?.html, { media: context.media });
  const css = sanitiseCss(document?.css, { scope, media: context.media });
  context.removed.push(...removed.map((item) => `${scope}: ${item}`), ...css.removed.map((item) => `${scope}: ${item}`));
  return { children: toReact(nodes, context, scope), css: css.css };
}

// `linkedCss` (speed, 3 Dec 2026): the public site links the release's shared CSS as one cached file
// (app/site-css.mjs) instead of inlining it in every page; live design and the checks keep it inline.
export default function HtmlPage({ page, release, placeholders = false, markIslands = false, linkedCss = false }) {
  const context = { media: release.media, forms: release.collections?.forms, services: releaseServices(release), pageSlug: page.slug,
    pagePaths: release.pages.map((item) => item.path), removed: [], release, placeholders, markIslands };
  const site = sanitiseCss(release.stylesheet, { media: release.media, fontFace: true });
  context.removed.push(...site.removed.map((item) => `stylesheet: ${item}`));
  const chrome = Object.fromEntries(CHROME_KEYS.map((key) => [key, region(release.chrome?.[key], key, { ...context, inChrome: !placeholders && !markIslands,
    footerLinks: key === 'footer' && !placeholders && !markIslands ? new Set() : null })]));
  const body = region(page, 'page', { ...context, contactHero: page.path === '/contact' && !placeholders && !markIslands });
  if (context.removed.length) console.warn(`[html-page] release ${release.release.number} ${page.path}: removed ${context.removed.join(', ')}`);
  const shared = linkedCss && !placeholders && !markIslands ? sharedReleaseCss(release) : null;
  const css = (shared ? [body.css] : [site.css, placeholders ? islandPlaceholderCss() : '', ...CHROME_KEYS.map((key) => chrome[key].css), body.css]).filter(Boolean).join('\n');
  // GRE-3789: FAQ structured data comes from page SEO (plain text, escaped by ldScript).
  const faq = page.seo?.faq?.length ? ldScript({ '@context': 'https://schema.org', '@type': 'FAQPage',
    mainEntity: page.seo.faq.map(({ q, a }) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) }) : '';
  return <>
    {shared?.css && <link rel="stylesheet" href={siteCssPath(shared.hash)} />}
    {css && <style dangerouslySetInnerHTML={{ __html: css }} />}
    {faq && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: faq }} />}
    {!placeholders && !markIslands && <a className="gs-skip" href="#gs-main">Skip to content</a>}
    <Region scope="header">{chrome.header.children}</Region>
    <Region scope="nav">{chrome.nav.children}</Region>
    {/* GSAM edits a page as <main id="gs-page">, so the page agent writes its CSS as `#gs-page …`. This wrapper
        makes those selectors match here too; without it every agent layout (a carousel row) fell back to stacking. */}
    <Region scope="page" as="main" attributes={{ id: 'gs-main', tabIndex: -1, 'data-org-id': release.orgId, 'data-release': release.release.number }}><div id="gs-page" style={{ display: 'contents' }}>{body.children}</div></Region>
    <Region scope="footer">{chrome.footer.children}</Region>
    {!placeholders && <HtmlBehaviours path={page.path} title={page.title} />}
  </>;
}
