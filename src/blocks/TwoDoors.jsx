import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { TideField, TideTail } from './TideField.jsx';
import { track } from '../lib/analytics.js';
import { MediaField } from '../cms/MediaField.jsx';
import { safeHref, safeMailto } from '../lib/safe-url.js';
import EditableText from './EditableText.jsx';
import { attachBehaviour } from '../../app/html-behaviours.mjs';

const editText = (props, field, value, as = 'span', className, arrayField, index) => <EditableText editing={props.puck?.isEditing} id={props.id} field={field} value={value} as={as} className={className} arrayField={arrayField} index={index} singleLine={as !== 'p'} markField={props.gsMarkFields === true} />;

// The unconfirmed claims in v15 are review material only. A production build has no
// switch in the browser that can reveal them.
const REVIEW_CONTENT = import.meta.env?.VITE_TWO_DOORS_DRAFT_CONTENT === 'true';
const copyFields = (keys) => Object.fromEntries(keys.map((key) => [key, { type: 'text', label: key.replace(/([A-Z])/g, ' $1') }]));
const textDefaults = (keys) => Object.fromEntries(keys.map((key) => [key, '']));
const homeFields = 'headlineSuffix heroCta cueText cueSubtext consultancyName toolsName chooseLabel consultancyTag toolsTag moreClosed moreOpen logoLabel logoDraft consultancyPoint1 consultancyPoint1Text consultancyPoint2 consultancyPoint2Text consultancyPoint3 consultancyPoint3Text consultancyCta proofLink toolsCta chooserHeading chooserLine consultancyChooserLine toolsChooserLine orLabel swipeHint toolsPoint1 toolsPoint1Text toolsPoint2 toolsPoint2Text toolsPoint3 toolsPoint3Text chooseHref contactHref proofHref toolsHref'.split(' ');
const storyFields = 'storyKicker clientsKicker clientsHeading numbersLabel draftNumbersHeading draftNumbersLine rangeLabel'.split(' ');
const proofFields = 'proofKicker proofHeading draftBadge draftCaseLine pendingLine pendingLink proofHref'.split(' ');
const devFields = 'devKicker shopCta brandHeading brandCta helpLine helpEmail shopHref'.split(' ');
const toolFields = { type: 'array', label: 'Tool brands and approved lines', arrayFields: { name: { type: 'text', label: 'Brand' }, line: { type: 'textarea', label: 'Approved line' }, image: { type: 'custom', label: 'Brand image', render: (props) => <MediaField {...props} /> }, href: { type: 'text', label: 'Link' } }, defaultItemProps: { name: '', line: '', image: '', href: '' }, getItemSummary: (item) => item.name || 'Brand' };
const doorSides = ['consultancy', 'choose', 'tools'], touchLayoutQuery = '(max-width:1023px)';
// GRE-2570: order and names follow the public Greatstone Software slider.
// image: one light tone on transparent, for the dark home page (scripts/client-logos-light.mjs).
// colour: the original mark, for the logo wall's white tiles.
const publicClientMarks = [
  { name: 'Allen & Overy', image: '/assets/two-doors/clients/light/allen-overy.png', width: 720, height: 52, colour: '/assets/two-doors/clients/06.png' },
  { name: 'LCP', image: '/assets/two-doors/clients/light/lcp.png', width: 720, height: 234, colour: '/assets/two-doors/clients/lcp.svg' },
  { name: 'London Business School', image: '/assets/two-doors/clients/light/london-business-school.png', width: 315, height: 240, colour: '/assets/two-doors/clients/04.png' },
  { name: 'University Hospitals Bristol and Weston NHS Foundation Trust', image: '/assets/two-doors/clients/light/uhbw-nhs.png', width: 504, height: 240, colour: '/assets/two-doors/clients/02.png' },
  { name: 'Bank of Ireland UK', image: '/assets/two-doors/clients/light/bank-of-ireland.png', width: 306, height: 240, colour: '/assets/two-doors/clients/bank-of-ireland.svg' },
  { name: 'Welsh Government', image: '/assets/two-doors/clients/light/welsh-government.png', width: 253, height: 240, colour: '/assets/two-doors/clients/05.png' },
  { name: 'Phillips 66', image: '/assets/two-doors/clients/light/phillips-66.png', width: 241, height: 240, colour: '/assets/two-doors/clients/phillips-66.svg' },
  { name: 'Lloyds Bank', image: '/assets/two-doors/clients/light/lloyds-bank.png', width: 720, height: 167, colour: '/assets/two-doors/clients/03.png' },
  { name: 'Civica', image: '/assets/two-doors/clients/light/civica.png', width: 720, height: 155, colour: '/assets/two-doors/clients/civica.svg' },
  { name: 'D.', image: '/assets/two-doors/clients/light/d.png', width: 279, height: 240, colour: '/assets/two-doors/clients/01.png' },
  { name: 'Shawbrook Bank', image: '/assets/two-doors/clients/light/shawbrook.png', width: 720, height: 167, colour: '/assets/two-doors/clients/shawbrook.svg' },
];
// GRE-5823 (John, 28 Nov): the client marks as one row that goes on without end, not slides of four
// (GRE-4310). GRE-9961 (Ben and John, 25 Dec): and a visitor can scroll it. So the row is the site
// carousel (app/html-behaviours.mjs `carousel`) with one logo to a slide: a scroll-snap track that
// swipes, scrolls by trackpad or wheel and steps with prev/next and the arrow keys, looping for ever
// through copies of the marks at both ends (aria-hidden and inert). It glides on by one logo every
// 3 seconds and holds while the pointer is over it, focus is in it, the pause button is pressed, the tab
// is hidden or the visitor asks for reduced motion.
const CLIENT_STEP_MS = 3000;
function ClientCarousel({ props }) {
  const root = useRef(null);
  useEffect(() => attachBehaviour(root.current, window), []);
  return <section ref={root} className="td-public-clients" data-behaviour="carousel" data-autoplay={CLIENT_STEP_MS} data-carousel-copies={publicClientMarks.length} aria-roledescription="carousel" aria-label="Clients">
    <div className="td-public-clients-heading">{props.clientsKicker && editText(props, 'clientsKicker', props.clientsKicker, 'p', 'td-kicker')}<h2>{editText(props, 'clientsHeading', props.clientsHeading || "Organisations we've delivered for")}</h2></div>
    <div className="td-clients-viewport">
      <div className="td-clients-track" data-carousel-track tabIndex={0} role="group" aria-label="Client logos. Scroll or use the arrow keys; focus holds the row still.">
        {publicClientMarks.map(({ name, image, width, height }, i) => <div className={'td-clients-mark' + (i ? '' : ' is-active')} key={name}><img src={image} alt={name} loading="lazy" width={width} height={height} /></div>)}
      </div>
    </div>
    <div className="td-clients-controls">
      <button type="button" data-carousel-pause aria-pressed="false" aria-label="Pause clients"><span aria-hidden="true" /></button>
      <button type="button" data-carousel-prev aria-label="Previous client">←</button>
      <button type="button" data-carousel-next aria-label="Next client">→</button>
    </div>
  </section>;
}
const doorPanels =(node) => doorSides.map((side) => node.querySelector(side === 'choose' ? '.td-chooser' : `.td-${side}`));
const panelPosition = (node, panel) => Math.max(0, Math.min(node.scrollWidth - node.clientWidth, panel.offsetLeft - (node.clientWidth - panel.offsetWidth) / 2));

// The case-study and tool cards are the site carousel too (app/html-behaviours.mjs), so they loop for ever
// like the client marks: the script adds inert copies of the end slides and steps on to them. The first
// slide and dot are marked here so the page reads correctly before the script runs.
// One card needs no carousel: no controls, no loop.
//
// Mind the length of this file: next-proof/frame-protocol.mjs points at the line of each Puck definition
// below, and its test fails when they move.
function Carousel({ items, label, render, enabled = true }) {
  const root = useRef(null);
  const count = items.length;
  const moving = enabled && count > 1;
  // Attach again when the number of cards changes (an editor adding one), so the copies match.
  useEffect(() => (moving ? attachBehaviour(root.current, window) : undefined), [moving, count]);
  if (!count) return null;
  if (!moving) return <div className="td-carousel td-carousel-still">{render(items[0], 0)}</div>;
  return <div ref={root} className="td-carousel" data-behaviour="carousel" role="region" aria-roledescription="carousel" aria-label={label}>
    <div className="td-slide" data-carousel-track tabIndex="0">
      {items.map((item, i) => (
        <div className={'td-carousel-card' + (i ? '' : ' is-active')} key={i} role="group" aria-roledescription="slide" aria-label={`${i + 1} of ${count}`}>
          {render(item, i)}
        </div>
      ))}
    </div>
    <div className="td-carousel-controls">
      <span className="td-dots">
        {items.map((item, i) => (
          <button key={i} type="button" data-carousel-dot={i} aria-label={`Show ${label} ${i + 1}`} aria-current={i ? undefined : 'true'} />
        ))}
      </span>
      <button type="button" data-carousel-prev aria-label={`Previous ${label}`}>←</button>
      <button type="button" data-carousel-next aria-label={`Next ${label}`}>→</button>
    </div>
  </div>;
}


export function TwoDoors(props) {
  const { kicker, heading, intro, consultancyLine, toolsLine, clientLogos = [], toolBrands = [], tide = true, consultancyImage, toolsImage } = props;
  const copy = { ...props };
  const [side, setSide] = useState('choose');
  const [pinned, setPinned] = useState(null);
  const [mobile, setMobile] = useState(() => typeof window !== 'undefined' && window.matchMedia(touchLayoutQuery).matches);
  const strip = useRef(null);
  useEffect(() => {
    const query = window.matchMedia(touchLayoutQuery);
    const update = () => setMobile(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  useEffect(() => {
    document.documentElement.classList.add('td-no-cursor');
    return () => document.documentElement.classList.remove('td-no-cursor');
  }, []);
  useLayoutEffect(() => {
    const node = strip.current;
    if (!node || !mobile) return;
    let size = '';
    const chooser = doorPanels(node)[1];
    const centreChooser = () => {
      const nextSize = `${node.clientWidth}:${node.scrollWidth}:${chooser.offsetWidth}`;
      if (nextSize === size) return;
      size = nextSize;
      node.scrollLeft = panelPosition(node, chooser);
    };
    const observer = new ResizeObserver(centreChooser);
    observer.observe(node);
    observer.observe(chooser);
    centreChooser();
    return () => observer.disconnect();
  }, [mobile]);
  const select = (next) => {
    if (window.matchMedia(touchLayoutQuery).matches && strip.current) {
      const node = strip.current;
      node.scrollTo({ left: panelPosition(node, doorPanels(node)[doorSides.indexOf(next)]), behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }
    setSide(next);
    if (next !== 'choose') track('door_selected', { door: next });
  };
  const open = (next) => {
    if (mobile) { setPinned(pinned === next ? null : next); return; }
    const shouldOpen = pinned !== next;
    setPinned(shouldOpen ? next : null);
    setSide(shouldOpen ? next : 'choose');
  };
  const active = mobile ? pinned : side === 'choose' ? null : side;
  const approvedLogos = clientLogos.filter((logo) => logo?.image && logo?.permission === 'approved');
  return <div className="td-home" id="top">
    <section className="td-intro" aria-labelledby="td-heading">
      <TideField enabled={tide} />
      {/* 2 Dec (John, Hallmark review): no eyebrow above the headline; the hero ends on its action instead. */}
      <h1 id="td-heading">{editText(props, 'heading', heading)} {editText(props, 'headlineSuffix', copy.headlineSuffix, 'span', 'td-heading-suffix')}</h1>
      {editText(props, 'intro', intro, 'p', 'td-lede')}
      <div className="td-hero-actions"><a className="td-pill" href={safeHref(copy.contactHref || '/contact')}>{editText(props, 'heroCta', copy.heroCta || 'Begin transformation')}</a></div>
      {copy.showCue !== false && <a className="td-cue" data-gs-toggle="showCue" href={safeHref(copy.chooseHref)}>↓ &nbsp; {editText(props, 'cueText', copy.cueText)} <small>· {editText(props, 'cueSubtext', copy.cueSubtext)}</small></a>}
    </section>

    <section className="td-door-section" id="choose" aria-label={copy.chooserHeading}>
      <nav className="td-stepbar" aria-label={copy.chooserHeading}>
        <button type="button" aria-current={side === 'consultancy'} onClick={() => select('consultancy')}>{editText(props, 'consultancyName', copy.consultancyName)}</button>
        <button type="button" aria-current={side === 'choose'} onClick={() => select('choose')}>{editText(props, 'chooseLabel', copy.chooseLabel)}</button>
        <button type="button" aria-current={side === 'tools'} onClick={() => select('tools')}>{editText(props, 'toolsName', copy.toolsName)}</button>
      </nav>
      <div ref={strip} className={'td-doors td-state-' + side} onScroll={(e) => { if (mobile) { const node = e.currentTarget; const panels = doorPanels(node); const nearest = panels.reduce((best, panel, i) => Math.abs(panelPosition(node, panel) - node.scrollLeft) < Math.abs(panelPosition(node, panels[best]) - node.scrollLeft) ? i : best, 0); setSide(doorSides[nearest]); } }} onMouseLeave={() => { if (!mobile) setSide(pinned || 'choose'); }} onBlur={(e) => { if (!mobile && !e.currentTarget.contains(e.relatedTarget)) setSide(pinned || 'choose'); }} onKeyDown={(e) => { if (e.key === 'Escape') { setPinned(null); setSide('choose'); } }}>
        <article className={'td-door td-consultancy' + (active === 'consultancy' ? ' expanded' : '')} id="door-dx" onMouseEnter={() => { if (window.matchMedia('(min-width:1024px) and (hover:hover)').matches) setSide('consultancy'); }} onFocus={() => { if (window.matchMedia('(min-width:1024px)').matches) setSide('consultancy'); }}>
          <img src={consultancyImage} alt="" width="640" height="640" />
          <div className="td-door-shade" />
          <div className="td-door-copy">{editText(props, 'consultancyTag', copy.consultancyTag, 'p', 'td-door-tag')}<h2>{editText(props, 'consultancyName', copy.consultancyName)}</h2>{editText(props, 'consultancyLine', consultancyLine, 'p')}
            <button type="button" className="td-more" aria-expanded={active === 'consultancy'} onClick={() => open('consultancy')}>{active === 'consultancy' ? copy.moreOpen : copy.moreClosed}</button>
            <div className={'td-door-detail' + (active === 'consultancy' ? ' is-open' : '')} inert={active !== 'consultancy'}><div className="td-door-detail-inner">
              {approvedLogos.length ? <div className="td-client-logos"><p>{copy.logoLabel}</p><ul>{approvedLogos.map((logo, i) => <li key={i}><img src={logo.image} alt={logo.alt ? '' : undefined} loading="lazy" />{logo.alt && <span>{logo.alt}</span>}</li>)}</ul></div> : REVIEW_CONTENT && <p className="td-draft">{copy.logoDraft}</p>}
              <ul><li><b>{copy.consultancyPoint1}</b> {copy.consultancyPoint1Text}</li><li><b>{copy.consultancyPoint2}</b> {copy.consultancyPoint2Text}</li><li><b>{copy.consultancyPoint3}</b> {copy.consultancyPoint3Text}</li></ul>
            </div></div>
            <a className="td-pill" href={safeHref(copy.consultancyHref || '/dx-consultancy')}>{editText(props, 'consultancyCta', copy.consultancyCta)}</a><a className="td-text-link" href={safeHref(copy.proofHref)}>{editText(props, 'proofLink', copy.proofLink)}</a>
          </div>
        </article>
        <div className="td-divider" aria-hidden="true"><span>{copy.orLabel}</span></div>
        <div className="td-chooser"><h2>{copy.chooserHeading}</h2><p>{copy.chooserLine}</p><div className="td-chooser-split"><button type="button" onClick={() => select('consultancy')}><img src={consultancyImage} alt="" /><span className="td-chooser-arrow">←</span><b>{copy.consultancyName}</b><span>{copy.consultancyChooserLine}</span></button><span className="td-chooser-or">{copy.orLabel}</span><button type="button" onClick={() => select('tools')}><img src={toolsImage} alt="" /><span className="td-chooser-arrow">→</span><b>{copy.toolsName}</b><span>{copy.toolsChooserLine}</span></button></div><small>{copy.swipeHint}</small></div>
        <article className={'td-door td-tools' + (active === 'tools' ? ' expanded' : '')} id="door-tools" onMouseEnter={() => { if (window.matchMedia('(min-width:1024px) and (hover:hover)').matches) setSide('tools'); }} onFocus={() => { if (window.matchMedia('(min-width:1024px)').matches) setSide('tools'); }}>
          <img src={toolsImage} alt="" width="640" height="640" />
          <div className="td-door-shade" />
          <div className="td-door-copy">{editText(props, 'toolsTag', copy.toolsTag, 'p', 'td-door-tag')}<h2>{editText(props, 'toolsName', copy.toolsName)}</h2>{editText(props, 'toolsLine', toolsLine, 'p')}
            <button type="button" className="td-more" aria-expanded={active === 'tools'} onClick={() => open('tools')}>{active === 'tools' ? copy.moreOpen : copy.moreClosed}</button>
            <div className={'td-door-detail' + (active === 'tools' ? ' is-open' : '')} inert={active !== 'tools'}><div className="td-door-detail-inner">{toolBrands.length > 0 && <div className="td-client-logos"><p>Brands we supply</p><ul>{toolBrands.filter((brand) => brand?.image).map((brand) => <li key={brand.name}><img src={brand.image} alt={brand.name} loading="lazy" /></li>)}</ul></div>}<ul><li><b>{copy.toolsPoint1}</b> {copy.toolsPoint1Text}</li><li><b>{copy.toolsPoint2}</b> {copy.toolsPoint2Text}</li><li><b>{copy.toolsPoint3}</b> {copy.toolsPoint3Text}</li></ul></div></div>
            <a className="td-pill td-pill-teal" href={safeHref(copy.toolsHref)}>{editText(props, 'toolsCta', copy.toolsCta)}</a>
          </div>
        </article>
      </div>
    </section>
  </div>;
}

// John, 3 Dec (option B): each door tile carries a lime line icon, a compass for DX Consultancy and code brackets for DX Dev Tools.
const RANGE_ICONS = [
  <svg key="compass" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9" /><path d="M15.5 8.5l-2 5-5 2 2-5z" /></svg>,
  <svg key="code" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M8.5 7L3.5 12l5 5" /><path d="M15.5 7l5 5-5 5" /><path d="M13.5 5l-3 14" /></svg>,
];

export function TwoDoorsStory(props) {
  const { storyHeading, storyBody, storyBody2, numbers = [], tide = true, range = [] } = props;
  const copy = { ...props };
  const approvedNumbers = numbers.filter((number) => number?.value && number?.label && number?.verified);
  return <div className="td-segment td-story-segment">
    <TideTail enabled={tide} />
    <ClientCarousel props={props} />
    <section className="td-story" id="about"><div>{(REVIEW_CONTENT || !copy.storyKicker?.startsWith('Copy placeholder')) && editText(props, 'storyKicker', copy.storyKicker, 'p', 'td-kicker')}<h2>{editText(props, 'storyHeading', storyHeading)}</h2></div><StoryBody>{storyCopy(props, 'storyBody', storyBody)}{storyCopy(props, 'storyBody2', storyBody2)}</StoryBody></section>
    {approvedNumbers.length ? <div className="td-review-strip td-numbers" aria-label={copy.numbersLabel}>{approvedNumbers.map((item, i) => <div key={i}><b>{item.value}</b><span>{item.label}</span></div>)}</div> : REVIEW_CONTENT && <div className="td-review-strip" role="note"><b>{copy.draftNumbersHeading}</b><span>{copy.draftNumbersLine}</span></div>}
    <section className="td-range" aria-label={copy.rangeLabel}>{range.map((item, i) => <div key={i}><span className="td-range-ic" aria-hidden="true">{RANGE_ICONS[i % RANGE_ICONS.length]}</span><h3>{item.title}</h3><p>{item.line}</p>{item.href && <a href={safeHref(item.href)}>{(item.linkLabel || `Explore ${item.title}`).replace(/\s*→$/, '')}<span className="td-arrow" aria-hidden="true">→</span></a>}</div>)}</section>
  </div>;
}

export function TwoDoorsProof(props) {
  const { cases = [], draftItems = [], carousel = true, showPlaceholders = true } = props;
  const copy = { ...props };
  const approvedCases = cases.filter((study) => study?.headline && study?.result && study?.verified);
  // 26 Nov (John, GRE-6327 part 2): the placeholders show to visitors until Ben's case studies arrive. Each one is
  // badged with the draft badge and claims nothing; GSAM turns them off with showPlaceholders (landing data-copy).
  const placeholders = showPlaceholders ? draftItems : [];
  return <div className="td-segment td-proof-segment">
    <section className={'td-section td-proof-section' + (!approvedCases.length && !placeholders.length ? ' td-proof-awaiting' : '')} id="cases"><div className="td-proof-heading">{editText(props, 'proofKicker', copy.proofKicker, 'p', 'td-kicker')}<h2>{editText(props, 'proofHeading', copy.proofHeading)}</h2></div>
      {approvedCases.length ? <Carousel enabled={carousel} label={copy.proofKicker} items={approvedCases} render={(study) => <div className="td-case">{study.image && <img className="td-case-image" src={study.image} alt={study.imageAlt || ''} loading="lazy" />}<div className="td-case-copy"><strong>{editText(props, 'headline', study.headline, 'span', undefined, 'cases', cases.indexOf(study))}</strong><p>{study.problem}</p><p>{study.work}</p><p>{study.result}</p></div></div>} /> : placeholders.length ? <Carousel enabled={carousel} label={copy.proofKicker} items={placeholders} render={(item, i) => <div className="td-case td-case-draft"><div className="td-case-placeholder" aria-hidden="true">{String(i + 1).padStart(2, '0')}</div><div className="td-case-copy"><span className="td-draft-badge">{copy.draftBadge}</span><strong>{item.headline}</strong><p>{copy.draftCaseLine}</p></div></div>} /> : <div className="td-proof-pending"><span className="td-proof-motif" aria-hidden="true" /><p className="td-pending">{editText(props, 'pendingLine', copy.pendingLine)} <a href={safeHref(copy.proofHref)}>{editText(props, 'pendingLink', copy.pendingLink)}</a>.</p></div>}
    </section>
  </div>;
}

export function TwoDoorsTools(props) {
  const { tools = [], carousel = true } = props;
  const copy = { ...props };
  return <div className="td-segment">
    <section className="td-section" id="tools">{editText(props, 'toolsKicker', copy.toolsKicker, 'p', 'td-kicker td-teal')}<h2>{editText(props, 'toolsHeading', copy.toolsHeading)}</h2>{editText(props, 'toolsIntro', copy.toolsIntro, 'p')}
      <Carousel enabled={carousel} label={copy.toolsKicker} items={tools} render={(tool) => <article className="td-tool-card">{tool.image && <img className="td-tool-image" src={tool.image} alt="" loading="lazy" decoding="async" width="400" height="90" />}<h3>{tool.name}</h3><p>{tool.line}</p><a href={safeHref(tool.href || copy.toolsHref)}>{copy.toolLinkPrefix} {tool.name} {copy.toolLinkSuffix}</a></article>} />
    </section>
    {copy.closeHeading && <TwoDoorsClose {...props} />}
    {copy.bottomHeading && <TwoDoorsBottom {...props} />}
  </div>;
}

export function TwoDoorsClose(props) {
  const copy = { ...props };
  return <div className="td-segment"><section className="td-close"><h2>{editText(props, 'closeHeading', copy.closeHeading)}</h2>{editText(props, 'closeLine', copy.closeLine, 'p')}<a className="td-pill" href={safeHref(copy.contactHref)}>{editText(props, 'closeCta', copy.closeCta)}</a></section></div>;
}

export function TwoDoorsBottom(props) {
  const copy = { ...props };
  return <div className="td-segment"><section className="td-section td-bottom">{editText(props, 'bottomKicker', copy.bottomKicker, 'p', 'td-kicker')}<h2>{editText(props, 'bottomHeading', copy.bottomHeading)}</h2><div><a href={safeHref(copy.consultancyHref)}><img src={copy.consultancyImage} alt="" /><span>{editText(props, 'bottomConsultancy', copy.bottomConsultancy)}</span></a><a href={safeHref(copy.toolsHref)}><img src={copy.toolsImage} alt="" /><span>{editText(props, 'bottomTools', copy.bottomTools)}</span></a></div></section></div>;
}

export function DevTools(props) {
  const { heading, intro, tools = [] } = props;
  const copy = { ...props };
  return <div className="td-home td-dev-page"><section className="td-intro">{editText(props, 'devKicker', copy.devKicker, 'p', 'td-kicker td-teal')}<h1>{editText(props, 'heading', heading)}</h1>{editText(props, 'intro', intro, 'p', 'td-lede')}<a className="td-pill td-pill-teal" href={safeHref(copy.shopHref)}>{editText(props, 'shopCta', copy.shopCta)}</a></section><section className="td-section"><h2>{editText(props, 'brandHeading', copy.brandHeading)}</h2><div className="td-brand-grid">{tools.map((tool) => <article className="td-tool-card" key={tool.name}>{tool.image && <img className="td-tool-image" src={tool.image} alt="" loading="lazy" decoding="async" width="400" height="90" />}<h3>{tool.name}</h3><p>{tool.line}</p><a href={safeHref(tool.href || copy.shopHref)}>{editText(props, 'brandCta', copy.brandCta)}</a></article>)}</div><p className="td-mail">{editText(props, 'helpLine', copy.helpLine)} <a href={safeMailto(copy.helpEmail)}>{editText(props, 'helpEmail', copy.helpEmail)}</a></p></section></div>;
}

export const css = '';
export const puck = {
  label: 'Two Doors homepage',
  fields: {
    ...copyFields(homeFields),
    kicker: { type: 'text', label: 'Intro kicker' }, heading: { type: 'text', label: 'Intro highlighted word' }, intro: { type: 'textarea', label: 'Intro text' },
    consultancyLine: { type: 'textarea', label: 'Consultancy door line' }, toolsLine: { type: 'textarea', label: 'Tools door line' },
    tide: { type: 'radio', label: 'Tide effect', options: [{ label: 'On', value: true }, { label: 'Still', value: false }] },
    consultancyImage: { type: 'custom', label: 'Consultancy image', render: (props) => <MediaField {...props} /> },
    toolsImage: { type: 'custom', label: 'Tools image', render: (props) => <MediaField {...props} /> },
    clientLogos: { type: 'array', label: 'Client logos (written permission required)', arrayFields: {
      image: { type: 'custom', label: 'Logo image', render: (props) => <MediaField {...props} /> }, alt: { type: 'text', label: 'Organisation name' },
      permission: { type: 'select', label: 'Permission on file', options: [{ label: 'Pending', value: 'pending' }, { label: 'Approved in writing', value: 'approved' }] },
    }, defaultItemProps: { image: '', alt: '', permission: 'pending' }, getItemSummary: (item) => item.alt || 'Logo' },
    toolBrands: { type: 'array', label: 'DX Dev Tools brands', arrayFields: { name: { type: 'text', label: 'Brand' }, image: { type: 'custom', label: 'Brand image', render: (props) => <MediaField {...props} /> } }, defaultItemProps: { name: '', image: '' }, getItemSummary: (item) => item.name || 'Brand' },
  },
  defaultProps: { ...textDefaults(homeFields), kicker: '', heading: '', intro: '', consultancyLine: '', toolsLine: '', consultancyImage: '', toolsImage: '', tide: true, showCue: true, clientLogos: [], toolBrands: [] },
  render: (props) => <TwoDoors {...props} />,
};

export const storyPuck = {
  label: 'Two Doors story and numbers',
  fields: {
    ...copyFields(storyFields),
    storyHeading: { type: 'text', label: 'Who we are heading' }, storyBody: { type: 'textarea', label: 'Who we are paragraph 1' }, storyBody2: { type: 'textarea', label: 'Who we are paragraph 2' },
    tide: { type: 'radio', label: 'Calm Tide effect', options: [{ label: 'On', value: true }, { label: 'Still', value: false }] },
    range: { type: 'array', label: 'Work areas', arrayFields: { title: { type: 'text', label: 'Title' }, line: { type: 'textarea', label: 'Description' } }, defaultItemProps: { title: '', line: '' }, getItemSummary: (item) => item.title || 'Area' },
    numbers: { type: 'array', label: 'Verified numbers', arrayFields: { value: { type: 'text', label: 'Value' }, label: { type: 'text', label: 'Meaning and counting rule' }, verified: { type: 'radio', label: 'Fact confirmed', options: [{ label: 'No', value: false }, { label: 'Yes', value: true }] } }, defaultItemProps: { value: '', label: '', verified: false }, getItemSummary: (item) => item.label || 'Number' },
  },
  defaultProps: { ...textDefaults(storyFields), storyHeading: '', storyBody: '', storyBody2: '', tide: true, range: [], numbers: [] },
  render: (props) => <TwoDoorsStory {...props} />,
};

export const proofPuck = {
  label: 'Two Doors case studies',
  fields: {
    ...copyFields(proofFields),
    carousel: { type: 'radio', label: 'Carousel', options: [{ label: 'On', value: true }, { label: 'Still', value: false }] },
    showPlaceholders: { type: 'radio', label: 'Show placeholders until verified cases exist', options: [{ label: 'On', value: true }, { label: 'Off', value: false }] },
    draftItems: { type: 'array', label: 'Draft case placeholders', arrayFields: { headline: { type: 'text', label: 'Placeholder label' }, image: { type: 'custom', label: 'Generic image', render: (props) => <MediaField {...props} /> } }, defaultItemProps: { headline: '', image: '' }, getItemSummary: (item) => item.headline || 'Draft' },
    cases: { type: 'array', label: 'Verified case studies', arrayFields: { headline: { type: 'text', label: 'Outcome headline' }, problem: { type: 'textarea', label: 'Problem and baseline' }, work: { type: 'textarea', label: 'What we did and duration' }, result: { type: 'textarea', label: 'Measured result and period' }, image: { type: 'custom', label: 'Image', render: (props) => <MediaField {...props} /> }, imageAlt: { type: 'text', label: 'Image description' }, verified: { type: 'radio', label: 'Facts and naming permission confirmed', options: [{ label: 'No', value: false }, { label: 'Yes', value: true }] } }, defaultItemProps: { headline: '', problem: '', work: '', result: '', image: '', imageAlt: '', verified: false }, getItemSummary: (item) => item.headline || 'Case study' },
  },
  defaultProps: { ...textDefaults(proofFields), cases: [], draftItems: [], carousel: true, showPlaceholders: true },
  render: (props) => <TwoDoorsProof {...props} />,
};

export const toolsPuck = { label: 'Two Doors tools', fields: { ...copyFields('toolsKicker toolsHeading toolsIntro toolLinkPrefix toolLinkSuffix toolsHref'.split(' ')), carousel: { type: 'radio', label: 'Carousel', options: [{ label: 'On', value: true }, { label: 'Still', value: false }] }, tools: toolFields }, defaultProps: { ...textDefaults('toolsKicker toolsHeading toolsIntro toolLinkPrefix toolLinkSuffix toolsHref'.split(' ')), tools: [], carousel: true }, render: (props) => <TwoDoorsTools {...props} /> };
export const closePuck = { label: 'Two Doors conversation', fields: copyFields('closeHeading closeLine closeCta contactHref'.split(' ')), defaultProps: textDefaults('closeHeading closeLine closeCta contactHref'.split(' ')), render: (props) => <TwoDoorsClose {...props} /> };
export const bottomPuck = { label: 'Two Doors choice', fields: copyFields('bottomKicker bottomHeading bottomConsultancy bottomTools consultancyHref toolsHref consultancyImage toolsImage'.split(' ')), defaultProps: textDefaults('bottomKicker bottomHeading bottomConsultancy bottomTools consultancyHref toolsHref consultancyImage toolsImage'.split(' ')), render: (props) => <TwoDoorsBottom {...props} /> };

export const devToolsPuck = {
  label: 'Two Doors tools page',
  fields: { ...copyFields(devFields), heading: { type: 'text', label: 'Heading' }, intro: { type: 'textarea', label: 'Intro' }, tools: toolFields },
  defaultProps: { ...textDefaults(devFields), heading: '', intro: '', tools: [] },
  render: (props) => <DevTools {...props} />,
};
export { publicClientMarks };

// John, 6 Dec: Our story reads in short steps. Outside the editor each sentence is its own line, and the lines light
// up in turn as the reader scrolls: a line brightens once it rises past two thirds of the screen (two-doors.css,
// .td-story-line). Rendered bright; only after hydration are lines below that point dimmed, so nothing hides without
// script. Reduced motion keeps every line bright. The editor and GSAM's field marks keep the editable paragraph.
function storyCopy(props, field, value) {
  if (props.puck?.isEditing || props.gsMarkFields === true || !value) return editText(props, field, value, 'p');
  const lines = String(value).split(/(?<=[.!?])\s+(?=[A-Z0-9"“‘(])/).filter(Boolean);
  return <p>{lines.map((line, i) => <span className="td-story-line" key={i}>{line}{i < lines.length - 1 ? ' ' : ''}</span>)}</p>;
}

function StoryBody({ children }) {
  const root = useRef(null);
  useEffect(() => {
    const lines = [...(root.current?.querySelectorAll('.td-story-line') ?? [])];
    if (!lines.length || typeof IntersectionObserver === 'undefined' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined;
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) entry.target.classList.toggle('is-read', entry.isIntersecting || entry.boundingClientRect.top < 0);
    }, { rootMargin: '0px 0px -34% 0px' });
    root.current.classList.add('td-story-steps');
    for (const line of lines) observer.observe(line);
    return () => { observer.disconnect(); root.current?.classList.remove('td-story-steps'); };
  }, []);
  return <div className="td-story-body" ref={root}>{children}</div>;
}
