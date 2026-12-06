import { useEffect, useRef } from 'react';
import { vendorLogo } from '../../next-proof/intelligence-public.mjs';
import { safeHref } from '../lib/safe-url.js';

// John, 6 Dec: the landing's Insights section, a short pointer to AI Market Intelligence. Its data comes from the
// public intelligence snapshot (next-proof/landing-insights.mjs), placed by app/TwoDoorsLanding.jsx before the
// closing conversation block. Motion: the copy and the panel's rows fade and rise in once as the section scrolls
// into view and the score bars fill. Only opacity and transform move (no blur or backdrop-filter, so nothing
// flickers over the tide background). With reduced motion, or before the script runs, everything is simply shown.

const day = (value, year = false) => {
  if (!value) return '';
  const [y, m, d] = value.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC' });
};

function Mark({ name = '', domain }) {
  const logo = vendorLogo(domain);
  return <span className="td-ins-mark" aria-hidden="true">{logo ? <img src={logo} alt="" width="18" height="18" loading="lazy" decoding="async" /> : (name.trim()[0] || '?').toUpperCase()}</span>;
}

export function TwoDoorsInsights({ href = '/ai-market-intelligence', updated, models = [], lead,
  kicker = 'Insights', heading = 'The AI market, read for you',
  line = 'Live leaderboards and a daily briefing on what changed in AI and why it matters to your business.',
  cta = 'Open AI Market Intelligence' }) {
  const ref = useRef(null);
  useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === 'undefined' || matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const box = node.getBoundingClientRect();
    if (box.top < innerHeight && box.bottom > 0) return undefined; // already on screen: show it as it is
    node.dataset.insReveal = 'armed';
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      node.dataset.insReveal = 'in';
      observer.disconnect();
    }, { threshold: 0.2 });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const link = safeHref(href);
  const max = Math.max(1, ...models.map((entry) => entry.score));
  return <div className="td-segment td-ins-segment">
    <section className="td-section td-ins" ref={ref} aria-labelledby="td-ins-heading">
      <div className="td-ins-copy">
        <p className="td-kicker td-ins-step"><span className="td-ins-dot" aria-hidden="true" />{kicker}</p>
        <h2 id="td-ins-heading" className="td-ins-step">{heading}</h2>
        <p className="td-ins-line td-ins-step">{line}</p>
        <a className="td-pill td-ins-step" href={link}>{cta}<span className="td-arrow" aria-hidden="true">→</span></a>
      </div>
      <a className="td-ins-panel td-ins-step" href={link} aria-label={`${cta}: frontier model leaderboard${lead ? ' and the latest briefing' : ''}`}>
        {models.length ? <>
          <p className="td-ins-panel-head"><span>Frontier models</span><span>Intelligence Index</span></p>
          <ol className="td-ins-rows">{models.map((entry, i) => <li key={entry.name} className="td-ins-row" style={{ '--td-ins-i': i, '--td-ins-w': `${Math.round((entry.score / max) * 100)}%` }}>
            <span className="td-ins-rank">{entry.rank}</span>
            <Mark name={entry.name} domain={entry.domain} />
            <span className="td-ins-name"><b>{entry.name}</b>{entry.flagship ? <small>{entry.flagship}</small> : null}</span>
            <span className="td-ins-bar" aria-hidden="true"><span /></span>
            <span className="td-ins-score">{entry.score}</span>
          </li>)}</ol>
        </> : null}
        {lead ? <div className="td-ins-lead">
          <span className="td-ins-label">Latest briefing{lead.date ? <> · <time dateTime={lead.date}>{day(lead.date)}</time></> : null}</span>
          <span className="td-ins-headline">{lead.headline}</span>
        </div> : null}
        {updated ? <span className="td-ins-updated">Updated {day(updated, true)}</span> : null}
      </a>
    </section>
  </div>;
}

export const css = `
.td-ins{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.1fr);gap:clamp(28px,5vw,72px);align-items:center}
.td-ins h2{max-width:16ch}
.td-ins .td-kicker{display:inline-flex;align-items:center;gap:10px}
.td-ins-dot{width:8px;height:8px;border-radius:50%;background:var(--td-lime);box-shadow:0 0 12px rgba(200,255,0,.55)}
.td-ins-line{max-width:46ch;margin:0 0 28px;color:var(--td-muted);font-size:17px;line-height:1.6}
.td-ins .td-pill .td-arrow{margin-left:8px}
.td-ins-panel{display:grid;gap:18px;padding:26px 28px;border:1px solid rgba(200,255,0,.2);border-radius:20px;background:linear-gradient(150deg,rgba(24,30,22,.94),rgba(14,16,14,.94));color:inherit;text-decoration:none;transition:border-color .25s ease,transform .25s ease}
.td-ins-panel:hover{border-color:rgba(200,255,0,.5);transform:translateY(-2px)}
.td-ins-panel-head{display:flex;justify-content:space-between;gap:12px;margin:0;color:var(--td-muted);font-size:12px;font-weight:800;letter-spacing:.14em;text-transform:uppercase}
.td-ins-panel-head span:first-child{color:var(--td-lime)}
.td-ins-rows{list-style:none;margin:0;padding:0;display:grid}
.td-ins-row{display:grid;grid-template-columns:18px 32px minmax(0,1.2fr) minmax(48px,1fr) 34px;align-items:center;gap:12px;padding:12px 0;border-top:1px solid rgba(255,255,255,.08)}
.td-ins-rank{color:var(--td-muted);font-size:13px;font-weight:800;font-variant-numeric:tabular-nums}
.td-ins-mark{display:inline-grid;place-items:center;width:32px;height:32px;border-radius:10px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.1);font-size:14px;font-weight:800}
.td-ins-mark img{display:block;width:18px;height:18px}
.td-ins-name{display:grid;min-width:0}.td-ins-name b{font-size:16px}
.td-ins-name small{color:var(--td-muted);font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.td-ins-bar{height:6px;border-radius:999px;background:rgba(255,255,255,.07);overflow:hidden}
.td-ins-bar span{display:block;width:var(--td-ins-w);height:100%;border-radius:999px;background:var(--td-lime);transform-origin:left center;transition:transform .9s cubic-bezier(.2,.7,.2,1) calc(.25s + var(--td-ins-i) * .12s)}
.td-ins-score{text-align:right;font-weight:800;font-variant-numeric:tabular-nums}
.td-ins-lead{display:grid;gap:6px;padding-top:16px;border-top:1px solid rgba(255,255,255,.08)}
.td-ins-label{color:var(--td-muted);font-size:12px;font-weight:800;letter-spacing:.14em;text-transform:uppercase}
.td-ins-headline{font-size:17px;font-weight:750;line-height:1.4;text-wrap:pretty}
.td-ins-updated{color:var(--td-muted);font-size:13px}
.td-ins-step,.td-ins-row{transition:opacity .6s ease,transform .6s cubic-bezier(.2,.7,.2,1)}
.td-ins-copy .td-ins-step:nth-child(2){transition-delay:.08s}.td-ins-copy .td-ins-step:nth-child(3){transition-delay:.16s}.td-ins-copy .td-ins-step:nth-child(4){transition-delay:.24s}
.td-ins-panel.td-ins-step{transition:opacity .7s ease .12s,transform .7s cubic-bezier(.2,.7,.2,1) .12s,border-color .25s ease}
.td-ins-row{transition-delay:calc(.2s + var(--td-ins-i) * .1s)}
.td-ins[data-ins-reveal=armed] .td-ins-step,.td-ins[data-ins-reveal=armed] .td-ins-row{opacity:0;transform:translateY(18px)}
.td-ins[data-ins-reveal=armed] .td-ins-bar span{transform:scaleX(0)}
@media(max-width:900px){.td-ins{grid-template-columns:minmax(0,1fr)}.td-ins h2{max-width:none}}
@media(max-width:520px){.td-ins-panel{padding:20px 18px}.td-ins-panel-head{font-size:11px;letter-spacing:.1em;white-space:nowrap}.td-ins-row{grid-template-columns:16px 28px minmax(0,1fr) 32px;gap:10px}.td-ins-bar{display:none}.td-ins-mark{width:28px;height:28px}.td-ins .td-pill{width:100%}}
@media(prefers-reduced-motion:reduce){.td-ins-step,.td-ins-row,.td-ins-bar span,.td-ins-panel{transition:none}.td-ins-panel:hover{transform:none}}
`;

export const puck = {
  label: 'Two Doors insights',
  fields: {
    kicker: { type: 'text', label: 'Kicker' }, heading: { type: 'text', label: 'Heading' }, line: { type: 'textarea', label: 'Line' },
    cta: { type: 'text', label: 'Button' }, href: { type: 'text', label: 'Link' },
  },
  defaultProps: { href: '/ai-market-intelligence', models: [], lead: null, updated: null },
  render: (props) => <TwoDoorsInsights {...props} />,
};
