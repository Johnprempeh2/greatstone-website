// GRE-3778 (switch S4): the one-time export of today's Puck pages to schema 2 HTML pages.
// The engine renders each page once from its blocks; this module turns that server render into the
// `{ html, css }` documents GSAM keeps as revision 1 of each page, with the shared chrome and one site
// stylesheet. It runs once, at migration time; the site itself never calls it.
import { createHash } from 'node:crypto';
import { Window } from 'happy-dom';
import { stripTags } from '../src/lib/richtext-normalise.mjs';
import { exportFooter, exportHeader } from './html-chrome.mjs';

// Blocks that need code to work become islands (next-proof/islands.mjs). `attributes` reads the island's
// data attributes from the block's published props.
// A form island keeps its published copy and settings through `data-block`, which names the block's props
// in next-proof/frozen/form-blocks.json (written by the export).
const formAttributes = (props) => ({ 'data-form': props.formKey, 'data-block': props.id });
export const BLOCK_ISLANDS = {
  BookDeepDive: { name: 'enquiry-form', attributes: formAttributes },
  AiBaselineSurvey: { name: 'ai-baseline-survey', attributes: formAttributes },
  AiCostCalculator: { name: 'ai-cost-calculator', attributes: formAttributes },
  // GRE-3789: the catalogue is an app over the service data (search, category filter, featured tabs,
  // popularity and the inquiry basket), not page copy, so it stays code and keeps its published props.
  ServiceCatalog: { name: 'service-catalog', attributes: (props) => ({ 'data-block': props.id }) },
  // The Climb chart draws its trail glow with an SVG filter, which the sanitiser refuses, so it stays code.
  MaturityMap: { name: 'maturity-map', attributes: (props) => ({ 'data-block': props.id }) },
};
// The frozen landing (Two Doors, v15) moves as it is: one island renders its published blocks unchanged.
export const FROZEN_LANDING = { path: '/', island: 'two-doors-landing' };

// GRE-3789: blocks whose controls ran in React keep their render and name a page behaviour
// (app/html-behaviours.mjs) on the block's section. Each marks what the behaviour needs; scroll reveal
// (Team, IntelBand, Ladder and most others) needs nothing more than the `data-reveal` already there.
const blockId = (props, prefix, index) => `${prefix}-${String(props.id || 'block').replace(/[^a-zA-Z0-9_-]/g, '')}-${index}`;
// Panels "More": the button controls its body and names its two labels.
function panelsBehaviour(section, props) {
  const buttons = [...section.querySelectorAll('.b-panel-more')];
  if (!buttons.length) return null;
  section.setAttribute('data-behaviour', 'more');
  buttons.forEach((button, index) => {
    const body = button.parentElement.querySelector('.b-panel-body');
    body.id = blockId(props, 'more', index);
    button.setAttribute('aria-controls', body.id);
    button.setAttribute('data-label-closed', 'More');
    button.setAttribute('data-label-open', 'Less');
  });
  return 'more';
}
// FAQ: the accordion markup already carries aria-expanded and aria-controls. Its JSON-LD moves to page SEO.
function faqBehaviour(section) {
  section.setAttribute('data-behaviour', 'faq');
  return 'faq';
}
// IndustryPicker: the server render holds the first industry only, so the headline, title and drains are
// written out for every industry, each part marked with its tab and all but the first hidden.
function industryBehaviour(section, props, document) {
  const industries = props.industries || [];
  const headline = section.querySelector('.b-ind-headline');
  const card = section.querySelector('.b-ind-card.specific');
  const title = card?.querySelector('h3');
  const drains = card?.querySelector('.b-ind-drains');
  if (!industries.length || !headline || !title || !drains) return null;
  section.setAttribute('data-behaviour', 'tabs');
  section.querySelector('.b-ind-underline')?.setAttribute('data-tab-indicator', '');
  section.querySelector('.b-ind-swap')?.setAttribute('data-tab-fade', '');
  const part = (element, index) => { element.setAttribute('data-tab', String(index)); if (index) element.setAttribute('hidden', ''); return element; };
  const text = (tag, value, className) => { const element = document.createElement(tag); element.textContent = value; if (className) element.className = className; return element; };
  headline.replaceChildren(...industries.map((industry, index) => {
    const span = part(document.createElement('span'), index);
    const words = industry.headline || '';
    const split = words.indexOf('. ');
    if (split === -1) span.textContent = words;
    else span.append(words.slice(0, split + 2), text('span', words.slice(split + 2), 'accent'));
    return span;
  }));
  const titles = industries.map((industry, index) => part(text('h3', industry.specificTitle || ''), index));
  const lists = industries.map((industry, index) => {
    const list = part(drains.cloneNode(false), index);
    list.append(...(industry.drains || []).map((drain) => { const item = document.createElement('li'); item.append(text('span', drain.text || '')); return item; }));
    return list;
  });
  title.replaceWith(...titles);
  drains.replaceWith(...lists);
  return 'tabs';
}
function climbBehaviour(section) {
  section.setAttribute('data-behaviour', 'climb');
  return 'climb';
}
// MethodTieIn's chart grows its bars once in view.
function growBehaviour(section) {
  const chart = section.querySelector('.b-tiein-chart');
  if (!chart) return null;
  chart.setAttribute('data-behaviour', 'grow');
  return 'grow';
}
// A hidden tab part stays hidden even where the block's CSS gives it a display (the drains list is flex).
export const TAB_CSS = '[data-tab][hidden]{display:none !important}';
export const BLOCK_BEHAVIOURS = { Panels: panelsBehaviour, Faq: faqBehaviour, IndustryPicker: industryBehaviour, MaturityMap: climbBehaviour, MethodTieIn: growBehaviour };

// The Faq block's structured data, as page SEO: plain-text questions and answers, only when the block
// emitted it (`showSchema`).
export function faqSeo(props) {
  if (props.showSchema === false) return [];
  return (props.items || []).filter((item) => item?.q && item?.a).map((item) => ({ q: item.q, a: stripTags(item.a) }));
}

let parserWindow;
function parse(html) {
  parserWindow ||= new Window({ settings: {
    disableJavaScriptEvaluation: true, disableJavaScriptFileLoading: true, disableCSSFileLoading: true,
    disableIframePageLoading: true, disableComputedStyleRendering: true,
  } });
  return new parserWindow.DOMParser().parseFromString(html, 'text/html');
}

// Comments go first: the CSS sanitiser refuses CSS containing `<`, and today's stylesheets only have
// it in comments. Strings are kept as they are.
export function stripCssComments(css) {
  let out = '';
  for (let i = 0; i < css.length; i++) {
    const char = css[i];
    if (char === '"' || char === "'") {
      const end = css.indexOf(char, i + 1);
      if (end === -1) return out + css.slice(i);
      out += css.slice(i, end + 1);
      i = end;
    } else if (char === '/' && css[i + 1] === '*') {
      const end = css.indexOf('*/', i + 2);
      i = end === -1 ? css.length : end + 1;
    } else out += char;
  }
  return out.replace(/\n{3,}/g, '\n\n').trim();
}

const hash = (text) => createHash('sha256').update(text).digest('hex').slice(0, 10);

// The sanitiser drops `style` attributes, so each one becomes a page class with the same declarations.
// `!important` keeps the precedence an inline style had over the site's class rules.
export function inlineStylesToClasses(root) {
  const rules = new Map();
  for (const element of root.querySelectorAll('[style]')) {
    const declarations = element.getAttribute('style').split(';').map((item) => item.trim()).filter(Boolean)
      .map((item) => (/!important$/i.test(item) ? item : `${item} !important`));
    element.removeAttribute('style');
    if (!declarations.length) continue;
    const body = declarations.join(';');
    const name = `s-${hash(body)}`;
    rules.set(name, `.${name}{${body}}`);
    element.classList.add(name);
  }
  return [...rules.values()].join('\n');
}

// React's generated ids (`:r1:`) and the engine's reserved prefixes fail the sanitiser's id rule, which
// would break the aria links between controls and panels. Each gets a stable page id, references too.
const SAFE_ID = /^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/;
const RESERVED_ID = /^(gs-|__next|next-|_)/i;
const ID_REFERENCES = ['aria-controls', 'aria-labelledby', 'aria-describedby', 'aria-owns', 'aria-activedescendant'];
export function renameUnsafeIds(root) {
  const renamed = new Map();
  for (const element of root.querySelectorAll('[id]')) {
    const id = element.id;
    if (SAFE_ID.test(id) && !RESERVED_ID.test(id)) continue;
    const name = `x-${hash(id)}`;
    renamed.set(id, name);
    element.id = name;
  }
  if (!renamed.size) return renamed;
  for (const element of root.querySelectorAll(ID_REFERENCES.map((name) => `[${name}]`).join(','))) {
    for (const name of ID_REFERENCES) {
      const value = element.getAttribute(name);
      if (value) element.setAttribute(name, value.split(/\s+/).map((id) => renamed.get(id) || id).join(' '));
    }
  }
  for (const link of root.querySelectorAll('a[href^="#"]')) {
    const target = renamed.get(decodeURIComponent(link.getAttribute('href').slice(1)));
    if (target) link.setAttribute('href', `#${target}`);
  }
  return renamed;
}

function island(document, name, attributes = {}) {
  const tag = document.createElement('gs-island');
  tag.setAttribute('name', name);
  for (const [key, value] of Object.entries(attributes)) if (value) tag.setAttribute(key, value);
  return tag;
}

// Engine-only attributes from the block renderer. `data-gs-*` belongs to the engine and the sanitiser
// drops it; the block anchor's `gs-blk-` id is reserved too.
function stripEngineAttributes(root) {
  for (const element of root.querySelectorAll('*')) {
    for (const { name } of [...element.attributes]) if (name.startsWith('data-gs-') || name.startsWith('data-motion-')) element.removeAttribute(name);
    if (element.id?.startsWith('gs-blk-')) element.removeAttribute('id');
  }
}

// Turns one server-rendered page (the full document from the engine) into its schema 2 parts.
// `page` is the baked release page (schema 1, with Puck data); `site` the chrome data the shell passes the
// header (app/site-chrome.mjs). Returns the page document, the block CSS found inline in the render (it
// goes into the site stylesheet), chrome and notes for the report. A missing header or footer comes back
// empty, and the export script stops on it.
export function exportRenderedPage(documentHtml, page, site) {
  const document = parse(documentHtml);
  const main = document.querySelector('main');
  if (!main) throw new Error(`${page.path}: the render has no <main>`);
  const notes = [];
  const blockCss = [...main.querySelectorAll('style')].map((style) => { const css = style.textContent; style.remove(); return css; });
  const content = main.querySelector('.gs-proof-content') || main;
  const blocks = new Map((page.data?.content || []).map((block) => [block.props.id, block]));
  const formBlocks = {};
  const faq = [];
  const behaviours = new Set();

  if (page.path === FROZEN_LANDING.path) {
    content.replaceChildren(island(document, FROZEN_LANDING.island));
    notes.push(`frozen landing: ${(page.data?.content || []).map((block) => block.type).join(', ')} render through the ${FROZEN_LANDING.island} island`);
  } else {
    for (const anchor of [...content.querySelectorAll('[data-gs-block-type]')]) {
      const type = anchor.getAttribute('data-gs-block-type');
      const block = blocks.get(anchor.getAttribute('data-gs-block-id'));
      if (BLOCK_ISLANDS[type]) {
        // The block's wrapper stays: it carries the section surface and spacing.
        anchor.replaceChildren(island(document, BLOCK_ISLANDS[type].name, BLOCK_ISLANDS[type].attributes(block?.props || {})));
        if (block) formBlocks[block.props.id] = block.props;
        notes.push(`${type} → island ${BLOCK_ISLANDS[type].name}`);
      } else if (BLOCK_BEHAVIOURS[type]) {
        const section = anchor.querySelector('section');
        const behaviour = section && BLOCK_BEHAVIOURS[type](section, block?.props || {}, document);
        notes.push(behaviour ? `${type} → behaviour ${behaviour}` : `${type}: no behaviour needed`);
        if (behaviour) behaviours.add(behaviour);
        if (type === 'Faq' && block) faq.push(...faqSeo(block.props));
      }
    }
    if (faq.length) notes.push(`FAQ structured data → page SEO (${faq.length} questions)`);
  }
  stripEngineAttributes(content);
  renameUnsafeIds(content);
  const css = [inlineStylesToClasses(content), behaviours.has('tabs') ? TAB_CSS : ''].filter(Boolean).join('\n');
  const svgs = content.querySelectorAll('svg').length;
  if (svgs) notes.push(`${svgs} inline SVG (kept: the sanitiser allows a drawing subset)`);
  const html = content.innerHTML.replace(/<!-- -->/g, '').trim();

  // GRE-3862: the studio header and footer (next-proof/html-chrome.mjs).
  const empty = { html: '', css: '' };
  const chrome = { header: exportHeader(document, site) || empty, nav: empty, footer: exportFooter(document) || empty };
  return { html, css, blockCss, chrome, notes, formBlocks, faq };
}

// The GSAM release page (the S1 format) for one exported page.
export function releasePage(page, { html, css, faq = [] }, navigation) {
  const menuIndex = navigation.findIndex((item) => item.target?.pageId === page.id);
  return {
    id: page.id, slug: page.path, title: page.title, parentPageId: null,
    menu: menuIndex === -1 ? null : 'header', menuOrder: menuIndex === -1 ? null : menuIndex + 1, navOrder: page.navOrder ?? null,
    seo: { title: page.seo?.title || page.title, description: page.seo?.description || '', noindex: page.seo?.noindex || false,
      ...(faq.length ? { faq } : {}) },
    html, css,
  };
}

// GSAM draft pages (GRE-1822) added to the baked release for one export run. A draft at a path the
// release already serves would replace a published page, so it is refused.
export function stageDraftPages(baked, drafts) {
  const taken = new Set(baked.pages.flatMap((page) => [page.path, page.id]));
  const staged = drafts.filter((draft) => !(taken.has(draft.id) && baked.pages.some((page) => page.id === draft.id && page.path === draft.path)));
  for (const draft of staged) {
    if (taken.has(draft.path)) throw new Error(`${draft.path}: the baked release already has a page here`);
    if (!Array.isArray(draft.data?.content)) throw new Error(`${draft.path}: draft has no block content`);
  }
  return { ...baked, pages: [...baked.pages, ...staged.map(({ id, revisionId, path, slug, title, navOrder, seo, data }) =>
    // The drafts have no SEO title yet; the release needs one, so it follows the site's "Page · Site" form.
    ({ id, revisionId, slug, path, title, navOrder: navOrder ?? null,
      seo: { ...seo, title: seo?.title || `${title} · Greatstone International`, description: seo?.description || '' }, data }))] };
}

// The shared chrome without the footer links the staged drafts add. Each link must be there exactly once
// and nowhere else in the chrome, so a change to the footer markup stops the export instead of leaking a
// link to an unpublished page.
export function withoutDraftLinks(chrome, drafts) {
  let footer = chrome.footer.html;
  for (const { path, title } of drafts) {
    const link = `<a href="${path}">${title}</a>`;
    // The curated footer (29 Nov 2026) lists no drafts; a page list would list each exactly once.
    const count = footer.split(link).length - 1;
    if (count > 1) throw new Error(`${path}: expected one footer link to the staged draft`);
    footer = footer.replace(link, '');
    if (Object.values({ ...chrome, footer: { html: footer } }).some((part) => part.html.includes(`href="${path}"`)))
      throw new Error(`${path}: the chrome links to the staged draft outside the footer list`);
  }
  return { ...chrome, footer: { ...chrome.footer, html: footer } };
}

// The shared parts GSAM refreshes at Publish (public/_chrome.json): the site stylesheet and the footer.
export const CHROME_FILE_VERSION = 1;
export function chromeFile(release) {
  return { version: CHROME_FILE_VERSION, stylesheet: release.stylesheet, footer: { html: release.chrome.footer.html, css: release.chrome.footer.css } };
}
