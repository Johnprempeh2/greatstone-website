'use client';

// GRE-1861: the public AI intelligence dashboard, the site's version of GSAM's Intelligence page.
// Overview (lead story, what is trending, the numbers, the podium, the movers), the three leaderboards,
// a two-model compare and the news. It reads only the public snapshot (next-proof/intelligence-public.mjs).
import { useId, useRef, useState } from 'react';
import { vendorLogo } from '../next-proof/intelligence-public.mjs';
import { CHECKS, byCapability, byReadiness, gaps, modelFor, specLine, sortNews, valuePick, fastestPick } from '../next-proof/intelligence-view.mjs';

const TABS = [['overview', 'Overview'], ['leaderboards', 'Leaderboards'], ['compare', 'Compare'], ['news', 'News']];
const BOARD_LABEL = { ai_systems: 'AI assistants', frontier_models: 'Frontier models', tools_agents: 'Tools and agents' };
const SCORE_LABEL = { frontier_models: 'Intelligence Index from Artificial Analysis, independent benchmark results' };
const SPEC_LABEL = { speed: 'Speed (tokens a second)', context: 'Context window', priceIn: 'Input, $ per million tokens', priceOut: 'Output, $ per million tokens' };

const day = (value, year = false) => {
  if (!value) return '';
  const [y, m, d] = value.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC' });
};

// The vendor's mark when the site hosts it, else (or if it fails to load) the first letter of the name.
function Mark({ name = '', domain }) {
  const [failed, setFailed] = useState(false);
  const logo = failed ? null : vendorLogo(domain);
  const letter = (name.trim()[0] || '?').toUpperCase();
  return (
    <span className={`gi-mark${logo ? ' has-logo' : ''}`} aria-hidden="true">
      {logo ? <img src={logo} alt="" width="20" height="20" loading="lazy" onError={() => setFailed(true)} /> : letter}
    </span>
  );
}

// The story's own preview image, saved on the site when the snapshot was built; else the vendor's mark on a tile.
function Picture({ item, className, eager }) {
  const [failed, setFailed] = useState(false);
  if (item.image?.src && !failed) {
    return <img className={className} src={item.image.src} alt={item.image.alt || item.headline} width="1200" height="630" loading={eager ? 'eager' : 'lazy'} decoding="async" onError={() => setFailed(true)} />;
  }
  return <span className={`${className} gi-img-tile`}><Mark name={item.sourceName} domain={item.domain} /></span>;
}

function Source({ item }) {
  return <span className="gi-source-name"><Mark name={item.sourceName} domain={item.domain} />{item.sourceName}</span>;
}

function Movement({ movement }) {
  if (!movement) return null;
  if (movement.isNew) return <span className="gi-move is-new">New</span>;
  const delta = movement.rankDelta || 0;
  if (!delta) return <span className="gi-move is-flat"><span aria-hidden="true">=</span><span className="gi-sr">No change in rank</span></span>;
  const up = delta > 0;
  return (
    <span className={`gi-move ${up ? 'is-up' : 'is-down'}`}>
      <span aria-hidden="true">{up ? '▲' : '▼'} {Math.abs(delta)}</span>
      <span className="gi-sr">{up ? 'Up' : 'Down'} {Math.abs(delta)} {Math.abs(delta) === 1 ? 'place' : 'places'}</span>
    </span>
  );
}

function Out({ href, className, children }) {
  return href ? <a className={className} href={href} target="_blank" rel="noreferrer noopener">{children}</a> : <span className={className}>{children}</span>;
}

function SectionHead({ title, action, onAction }) {
  return (
    <div className="gi-head">
      <h3>{title}</h3>
      {action ? <button type="button" className="gi-link" onClick={onAction}>{action}<span aria-hidden="true"> →</span></button> : null}
    </div>
  );
}

function Lead({ item }) {
  return (
    <article className="gi-card gi-lead">
      <Picture item={item} className="gi-lead-img" eager />
      <div className="gi-lead-body">
      <p className="gi-meta"><Source item={item} />{item.tag ? <span className="gi-tag">{item.tag}</span> : null}{item.date ? <time dateTime={item.date}>{day(item.date)}</time> : null}</p>
      <h4><Out href={item.url}>{item.headline}</Out></h4>
      {item.verdict ? <p className="gi-verdict">{item.verdict}</p> : null}
      {item.points ? <ul className="gi-points">{item.points.slice(0, 3).map((point) => <li key={point}>{point}</li>)}</ul> : null}
      <Out href={item.url} className="gi-source">Read at {item.sourceName || 'the source'}<span aria-hidden="true"> ↗</span></Out>
      </div>
    </article>
  );
}

function Stat({ label, value, sub }) {
  return <div className="gi-card gi-stat"><span className="gi-stat-label">{label}</span><span className="gi-stat-value">{value}</span><span className="gi-stat-sub">{sub}</span></div>;
}

function Podium({ view }) {
  const [first, second, third] = view.entries;
  const step = (entry, place) => entry ? (
    <li className={`gi-step gi-step-${place}`} key={entry.name}>
      <Mark name={entry.maker || entry.name} domain={entry.domain} />
      <span className="gi-step-name">{entry.name}</span>
      <span className="gi-step-score">{entry.score ?? 'n/a'}</span>
      {entry.flagship ? <span className="gi-step-maker">{entry.flagship}</span> : null}
      <span className="gi-step-place" aria-label={`Place ${entry.rank}`}>#{entry.rank}</span>
    </li>
  ) : null;
  return <ol className="gi-podium" aria-label={`Top three, ${BOARD_LABEL[view.board]}`}>{step(second, 2)}{step(first, 1)}{step(third, 3)}</ol>;
}

function Board({ view, limit }) {
  const max = Math.max(1, ...view.entries.map((entry) => entry.score ?? 0));
  const rows = limit ? view.entries.slice(0, limit) : view.entries;
  return (
    <section className="gi-card gi-board" aria-label={BOARD_LABEL[view.board]}>
      <div className="gi-board-head">
        <h3>{BOARD_LABEL[view.board]}</h3>
        <p>{SCORE_LABEL[view.board]}{view.comparedTo ? `. Movement since ${day(view.comparedTo)}` : ''}</p>
      </div>
      <ol className="gi-rows">
        {rows.map((entry) => (
          <li key={entry.name} className="gi-row">
            <span className="gi-rank">{entry.rank}</span>
            <Mark name={entry.maker || entry.name} domain={entry.domain} />
            <span className="gi-row-name">
              <Out href={entry.url}>{entry.name}</Out>
              {entry.flagship || entry.maker ? <small>{entry.flagship || entry.maker}</small> : null}
            </span>
            <span className="gi-bar" aria-hidden="true"><span style={{ width: `${Math.max(2, ((entry.score ?? 0) / max) * 100)}%` }} /></span>
            <span className="gi-score">{entry.score ?? 'n/a'}</span>
            <Movement movement={entry.movement} />
            {!limit && (entry.summary || specLine(entry.specs)) ? <p className="gi-row-note">{[entry.summary, specLine(entry.specs) && `${specLine(entry.specs)}.`].filter(Boolean).join(' ')}</p> : null}
          </li>
        ))}
      </ol>
    </section>
  );
}

// The AI assistant and tool boards: a business readiness checklist. Five checks, each met, partly met or not met, so
// they show as a checklist, never as a ranking out of 100 (equal totals made "100" look like first place, 6 Dec).
function Dot({ level, label }) {
  const word = ['Not met', 'Partly met', 'Met'][level];
  return <span className={`gi-check is-${level}`} title={`${label}: ${word}`}><span aria-hidden="true" /><span className="gi-sr">{label}: {word}</span></span>;
}

function Readiness({ view, models, limit, compact }) {
  const assistants = view.board === 'ai_systems';
  const sorted = (assistants ? byCapability(view.entries, models) : byReadiness(view.entries)).filter((entry) => entry.checks || entry.review);
  const rows = limit ? sorted.slice(0, limit) : sorted;
  if (!rows.length) return null;
  return (
    <section className={`gi-card gi-ready${compact ? ' is-compact' : ''}`} aria-label={`${BOARD_LABEL[view.board]}, business readiness`}>
      <div className="gi-board-head">
        <h3>{BOARD_LABEL[view.board]}{compact ? ' for business' : ''}</h3>
        <p>{assistants ? 'In order of the model each runs on, with five business readiness checks' : 'Five business readiness checks from each maker’s own documentation. Not a quality ranking'}</p>
      </div>
      <div className="gi-ready-key" aria-hidden="true"><span /><span />{CHECKS.map((check) => <span key={check.key}>{check.short}</span>)}</div>
      <ol className="gi-ready-rows">
        {rows.map((entry) => {
          const model = assistants ? modelFor(entry, models) : null;
          const missing = entry.checks ? gaps(entry.checks) : [];
          return (
            <li key={entry.name} className="gi-ready-row">
              <Mark name={entry.maker || entry.name} domain={entry.domain} />
              <span className="gi-row-name">
                <Out href={entry.url}>{entry.name}</Out>
                <small>{assistants ? (model ? `${model.flagship || model.name}, Index ${model.score}` : 'Runs on several makers’ models') : entry.maker}</small>
              </span>
              {entry.checks
                ? <span className="gi-checks">{CHECKS.map((check, i) => <Dot key={check.key} level={entry.checks[i]} label={check.label} />)}</span>
                : <span className="gi-checks gi-review">Being re-checked</span>}
              {!compact ? <p className="gi-row-note">{entry.checks ? (entry.summary || (missing.length ? `${missing.join('. ')}.` : 'Meets all five checks.')) : 'Our last check relied on the wrong source, so its results are held back until it is checked again.'}</p> : null}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function HowWeScore() {
  return (
    <section className="gi-card gi-method" aria-label="How we score">
      <h3>How we score</h3>
      <p><b>Frontier models</b> are ranked on the Artificial Analysis Intelligence Index, an independent set of benchmark tests run on each maker’s strongest setting. Prices are list prices in US dollars per million tokens, and speed is measured output in tokens a second.</p>
      <p><b>AI assistants and tools</b> are not ranked on quality. From each maker’s own documentation we check five things a business needs: {CHECKS.map((check) => check.question).join('; ')}. A full dot means met and a half dot means partly met. Assistants are listed in order of the model they run on.</p>
      <p>Updated every morning from our analyst’s review of maker announcements, independent benchmarks and the news.</p>
    </section>
  );
}

function Compare({ view }) {
  const names = view?.entries.map((entry) => entry.name) ?? [];
  const [left, setLeft] = useState(names[0]);
  const [right, setRight] = useState(names[1]);
  if (names.length < 2) return <p className="gi-empty">Compare needs at least two frontier models.</p>;
  const a = view.entries.find((entry) => entry.name === left) ?? view.entries[0];
  const b = view.entries.find((entry) => entry.name === right) ?? view.entries[1];
  const show = (value) => (value === undefined || value === null ? 'n/a' : String(value));
  const rows = [['Rank', a.rank, b.rank], ['Model', a.flagship, b.flagship], ['Intelligence Index', a.score, b.score],
    ...Object.keys(SPEC_LABEL).map((key) => [SPEC_LABEL[key], a.specs?.[key], b.specs?.[key]])];
  return (
    <div className="gi-compare">
      <div className="gi-pickers">
        <label>First model<select value={a.name} onChange={(event) => setLeft(event.target.value)}>{names.map((name) => <option key={name}>{name}</option>)}</select></label>
        <label>Second model<select value={b.name} onChange={(event) => setRight(event.target.value)}>{names.map((name) => <option key={name}>{name}</option>)}</select></label>
      </div>
      <div className="gi-card gi-table-wrap">
        <table className="gi-table">
          <thead><tr><th scope="col">Measure</th>{[a, b].map((entry, index) => <th scope="col" key={index}><span className="gi-th"><Mark name={entry.maker || entry.name} domain={entry.domain} />{entry.name}</span></th>)}</tr></thead>
          <tbody>{rows.map(([label, x, y]) => <tr key={label}><th scope="row">{label}</th><td>{show(x)}</td><td>{show(y)}</td></tr>)}</tbody>
        </table>
      </div>
      <p className="gi-fine">Index and speed from published independent benchmarks. Prices are each maker’s list prices in US dollars.</p>
    </div>
  );
}

function NewsList({ items }) {
  return (
    <ul className="gi-news">
      {items.map((item) => (
        <li key={item.url + item.headline} className="gi-card gi-news-card">
          <Picture item={item} className="gi-news-img" />
          <div className="gi-news-body">
          <p className="gi-meta"><Source item={item} />{item.tag ? <span className="gi-tag">{item.tag}</span> : null}{item.date ? <time dateTime={item.date}>{day(item.date)}</time> : null}{item.rumoured ? <span className="gi-tag">Rumoured</span> : null}</p>
          <h4><Out href={item.url}>{item.headline}</Out></h4>
          {item.verdict ? <p>{item.verdict}</p> : null}
          </div>
        </li>
      ))}
    </ul>
  );
}

function Overview({ data, open }) {
  const by = (board) => data.boards.find((view) => view.board === board);
  const systems = by('ai_systems'); const models = by('frontier_models'); 
  const lead = data.news.find((item) => item.lead) ?? data.news[0];
  const trending = sortNews(data.news).filter((item) => item !== lead).slice(0, 5);
  const value = models ? valuePick(models.entries) : null;
  const fastest = models ? fastestPick(models.entries) : null;
  const stats = [
    models && { label: 'Strongest model, Index', value: models.entries[0].score ?? 'n/a', sub: models.entries[0].flagship || models.entries[0].name },
    value && { label: 'Best value in the top five', value: `US$${value.specs.priceOut}`, sub: `${value.flagship || value.name}, output per million tokens` },
    fastest && { label: 'Fastest in the top five', value: fastest.specs.speed, sub: `${fastest.flagship || fastest.name}, tokens a second` },
    { label: 'In this briefing', value: data.news.length, sub: 'Stories from the last few days' },
  ].filter(Boolean);
  return (
    <div className="gi-stack">
      {lead ? (
        <section aria-label="Leading the field">
          <SectionHead title="Leading the field" action="All news" onAction={() => open('news')} />
          <div className="gi-lead-grid">
            <Lead item={lead} />
            {trending.length ? (
              <aside className="gi-card gi-trending" aria-label="Trending now">
                <h4 className="gi-kicker">Trending now</h4>
                <ol>{trending.map((item) => (
                  <li key={item.url + item.headline}><Out href={item.url} className="gi-trend">
                    <Picture item={item} className="gi-trend-img" />
                    <span className="gi-trend-text">
                    <span className="gi-meta"><span className="gi-tag">{item.tag || item.sourceName}</span>{item.date ? <time dateTime={item.date}>{day(item.date)}</time> : null}</span>
                    <span className="gi-trend-h">{item.headline}</span>
                    </span>
                  </Out></li>
                ))}</ol>
              </aside>
            ) : null}
          </div>
        </section>
      ) : null}
      <div className="gi-stats">{stats.map((stat) => <Stat key={stat.label} {...stat} />)}</div>
      {models && models.entries.length >= 3 ? (
        <section aria-label="The podium">
          <SectionHead title={`Podium, ${BOARD_LABEL.frontier_models}`} action="Full leaderboards" onAction={() => open('leaderboards')} />
          <Podium view={models} />
        </section>
      ) : null}
      <div className="gi-two">
        {systems ? <Readiness view={systems} models={models} limit={6} compact /> : null}
        {data.movers.length ? (
          <section className="gi-card gi-movers" aria-label="Movers">
            <div className="gi-board-head"><h3>Movers</h3><p>Market moves behind this week’s news</p></div>
            <ul>{data.movers.map((item) => (
              <li key={item.name}>
                <Mark name={item.name} domain={item.domain} />
                <span><Out href={item.url}>{item.name}</Out> <span className={`gi-move ${item.direction === 'up' ? 'is-up' : 'is-down'}`}><span aria-hidden="true">{item.direction === 'up' ? '▲' : '▼'}</span><span className="gi-sr">{item.direction === 'up' ? 'Up' : 'Down'}</span></span>{item.note ? <small>{item.note}</small> : null}</span>
              </li>
            ))}</ul>
          </section>
        ) : null}
      </div>
    </div>
  );
}

function Leaderboards({ data }) {
  const by = (board) => data.boards.find((view) => view.board === board);
  const models = by('frontier_models'); const systems = by('ai_systems'); const tools = by('tools_agents');
  return (
    <div className="gi-boards">
      {models ? <Board view={models} /> : null}
      {systems ? <Readiness view={systems} models={models} /> : null}
      {tools ? <Readiness view={tools} /> : null}
      <HowWeScore />
    </div>
  );
}

export default function IntelDashboard({ data, tab: initial = 'overview' }) {
  const [tab, setTab] = useState(TABS.some(([id]) => id === initial) ? initial : 'overview');
  const tabs = useRef([]);
  const base = useId();
  if (!data || (!data.boards.length && !data.news.length)) {
    return <div className="gi"><style>{css}</style><p className="gi-empty">Today’s intelligence is not available yet. Please check back later.</p></div>;
  }
  const open = (id) => { setTab(id); tabs.current[TABS.findIndex(([key]) => key === id)]?.focus(); };
  const onKey = (event, index) => {
    const next = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: TABS.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    open(TABS[(next + TABS.length) % TABS.length][0]);
  };
  return (
    <div className="gi">
      <style>{css}</style>
      <div className="gi-bar-top">
        <div role="tablist" aria-label="Intelligence views" className="gi-tabs">
          {TABS.map(([id, label], index) => (
            <button key={id} ref={(node) => { tabs.current[index] = node; }} type="button" role="tab" id={`${base}-${id}`}
              aria-selected={tab === id} aria-controls={`${base}-${id}-panel`} tabIndex={tab === id ? 0 : -1}
              className="gi-tab" onClick={() => setTab(id)} onKeyDown={(event) => onKey(event, index)}>{label}</button>
          ))}
        </div>
        {data.date ? <p className="gi-updated"><span className="gi-dot" aria-hidden="true" />Updated {day(data.date, true)}</p> : null}
      </div>
      <div role="tabpanel" id={`${base}-${tab}-panel`} aria-labelledby={`${base}-${tab}`} className="gi-panel">
        {tab === 'overview' ? <Overview data={data} open={open} /> : null}
        {tab === 'leaderboards' ? <Leaderboards data={data} /> : null}
        {tab === 'compare' ? <Compare view={data.boards.find((view) => view.board === 'frontier_models')} /> : null}
        {tab === 'news' ? <NewsList items={sortNews(data.news)} /> : null}
      </div>
    </div>
  );
}

const css = `
.gi{--gi-lime:#c8ff00;--gi-teal:#4ecdc4;--gi-ink:#f2f4ef;--gi-mute:#a3a9a0;--gi-line:rgba(255,255,255,.08);--gi-glass:rgba(16,18,16,.86);color:var(--gi-ink);font-family:inherit}
.gi-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.gi-bar-top{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px 24px;margin-bottom:28px}
.gi-tabs{display:flex;gap:4px;padding:4px;border:1px solid var(--gi-line);border-radius:999px;background:var(--gi-glass);overflow-x:auto;max-width:100%;scrollbar-width:none}
.gi-tab{flex:none;min-height:40px;padding:0 18px;border:0;border-radius:999px;background:transparent;color:var(--gi-mute);font:inherit;font-size:14px;font-weight:700;cursor:pointer;transition:color .2s,background .2s}
.gi-tab:hover{color:var(--gi-ink)}
.gi-tab[aria-selected="true"]{background:var(--gi-lime);color:#0e1611}
.gi-tab:focus-visible,.gi-link:focus-visible,.gi a:focus-visible,.gi select:focus-visible{outline:2px solid var(--gi-lime);outline-offset:2px}
.gi-updated{display:flex;align-items:center;gap:8px;margin:0;color:var(--gi-mute);font-size:13px}
.gi-dot{width:7px;height:7px;border-radius:50%;background:var(--gi-lime);box-shadow:0 0 10px rgba(200,255,0,.6)}
.gi-stack{display:grid;gap:40px}
.gi-head{display:flex;align-items:baseline;justify-content:space-between;gap:12px;margin-bottom:14px}
.gi-head h3,.gi-kicker{margin:0;color:var(--gi-lime);font-size:12px;font-weight:800;letter-spacing:.2em;text-transform:uppercase}
.gi-link{border:0;background:none;padding:4px 0;color:var(--gi-ink);font:inherit;font-size:14px;font-weight:700;cursor:pointer}
.gi-link:hover{color:var(--gi-lime)}
.gi-card{background:var(--gi-glass);border:1px solid rgba(255,255,255,.07);border-radius:18px;-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px)}
.gi a{color:inherit;text-decoration:none}
.gi a:hover{color:var(--gi-lime)}
.gi-lead-grid{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,1fr);gap:20px}
.gi-lead{display:flex;flex-direction:column;overflow:hidden;border-color:rgba(200,255,0,.22)}
.gi-lead-img{display:block;width:100%;height:auto;aspect-ratio:16/7;object-fit:cover}
.gi-lead-body{flex:1;display:flex;flex-direction:column;gap:14px;padding:28px 32px 32px}
.gi-lead h4{margin:0;font-size:clamp(24px,2.4vw,34px);font-weight:800;line-height:1.15;letter-spacing:-.02em;text-wrap:balance}
.gi-verdict{margin:0;color:#dfe3dc;font-size:17px;line-height:1.55;max-width:62ch}
.gi-points{margin:0;padding-left:18px;color:var(--gi-mute);line-height:1.55;display:grid;gap:6px}
.gi-source{margin-top:auto;color:var(--gi-lime)!important;font-weight:700;font-size:14px}
.gi-meta{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;margin:0;color:var(--gi-mute);font-size:13px}
.gi-meta>span:first-child{color:var(--gi-ink);font-weight:700}
.gi-tag{padding:2px 9px;border:1px solid rgba(255,255,255,.14);border-radius:999px;color:#d7dcd4;font-size:12px;font-weight:700}
.gi-source-name{display:inline-flex;align-items:center;gap:8px}
.gi-source-name .gi-mark{width:22px;height:22px;border-radius:6px;font-size:11px}
.gi-source-name .gi-mark img{width:13px;height:13px}
.gi-trending{padding:24px}
.gi-trending ol{list-style:none;margin:14px 0 0;padding:0;display:grid}
.gi-trending li+li{border-top:1px solid var(--gi-line)}
.gi-trend{display:grid!important;grid-template-columns:72px minmax(0,1fr);gap:14px;align-items:start;padding:12px 0}
.gi-trend-img{display:block;width:72px;height:72px;border-radius:10px;object-fit:cover}
.gi-trend-text{display:grid;gap:6px;min-width:0}
.gi-trend-h{font-size:15px;font-weight:700;line-height:1.35}
.gi-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:16px}
.gi-stat{display:grid;gap:4px;padding:20px 22px}
.gi-stat-label{color:var(--gi-mute);font-size:13px}
.gi-stat-value{font-size:36px;font-weight:800;letter-spacing:-.03em;font-variant-numeric:tabular-nums}
.gi-stat-sub{color:var(--gi-mute);font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.gi-podium{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));align-items:end;gap:16px}
.gi-step{position:relative;display:grid;justify-items:center;gap:6px;padding:24px 16px;text-align:center;background:var(--gi-glass);border:1px solid rgba(255,255,255,.07);border-radius:18px 18px 6px 6px}
.gi-step-1{min-height:250px;border-color:rgba(200,255,0,.4);box-shadow:0 0 0 1px rgba(200,255,0,.08),0 18px 48px -24px rgba(200,255,0,.35)}
.gi-step-2{min-height:215px}.gi-step-3{min-height:190px}
.gi-step-name{font-size:18px;font-weight:800}
.gi-step-maker{color:var(--gi-mute);font-size:13px}
.gi-step-score{margin-top:auto;font-size:40px;font-weight:800;letter-spacing:-.03em;font-variant-numeric:tabular-nums}
.gi-step-1 .gi-step-score{color:var(--gi-lime)}
.gi-step-place{position:absolute;top:12px;right:14px;color:var(--gi-mute);font-size:12px;font-weight:800}
.gi-mark{display:inline-grid;place-items:center;flex:none;width:32px;height:32px;border-radius:10px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.1);color:var(--gi-ink);font-size:14px;font-weight:800}
.gi-mark img{display:block;width:18px;height:18px}
.gi-step .gi-mark{width:48px;height:48px;font-size:18px}.gi-step .gi-mark img{width:26px;height:26px}
.gi-two{display:grid;grid-template-columns:minmax(0,3fr) minmax(0,2fr);gap:20px;align-items:start}
.gi-board{padding:24px}
.gi-board-head h3{margin:0;font-size:20px;font-weight:800}
.gi-board-head p{margin:4px 0 16px;color:var(--gi-mute);font-size:13px}
.gi-rows{list-style:none;margin:0;padding:0}
.gi-row{display:grid;grid-template-columns:30px 32px minmax(0,1.3fr) minmax(60px,1fr) 40px 52px;align-items:center;gap:12px;padding:10px 0;border-top:1px solid var(--gi-line)}
.gi-rank{color:var(--gi-mute);font-size:13px;font-weight:800;font-variant-numeric:tabular-nums}
.gi-row-name{display:grid;min-width:0;font-weight:700}
.gi-row-name small{color:var(--gi-mute);font-weight:500;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.gi-bar{height:6px;border-radius:999px;background:rgba(255,255,255,.06);overflow:hidden}
.gi-bar span{display:block;height:100%;border-radius:999px;background:var(--gi-lime);opacity:.85}
.gi-score{text-align:right;font-weight:800;font-variant-numeric:tabular-nums}
.gi-row-note{grid-column:3/-1;margin:0;color:var(--gi-mute);font-size:13px;line-height:1.5}
.gi-move{justify-self:end;font-size:12px;font-weight:800;white-space:nowrap}
.gi-move.is-up{color:var(--gi-lime)}.gi-move.is-down{color:#ff9d7a}.gi-move.is-flat{color:var(--gi-mute)}.gi-move.is-new{color:var(--gi-teal)}
.gi-boards{display:grid;gap:20px}
.gi-movers{padding:24px}
.gi-movers ul{list-style:none;margin:0;padding:0}
.gi-movers li{display:grid;grid-template-columns:32px minmax(0,1fr);gap:10px;padding:12px 0;border-top:1px solid var(--gi-line);font-weight:700}
.gi-movers li .gi-move{margin-left:4px}
.gi-movers small{display:block;margin-top:4px;color:var(--gi-mute);font-weight:500;font-size:13px;line-height:1.45}
.gi-compare{display:grid;gap:16px}
.gi-pickers{display:grid;grid-template-columns:repeat(2,minmax(0,280px));gap:12px}
.gi-pickers label{display:grid;gap:6px;color:var(--gi-mute);font-size:13px;font-weight:700}
.gi-pickers select{min-height:44px;padding:0 12px;border:1px solid rgba(255,255,255,.12);border-radius:12px;background:#101411;color:var(--gi-ink);font:inherit;font-size:15px}
.gi-th{display:inline-flex;align-items:center;gap:10px}
.gi-th .gi-mark{width:26px;height:26px;border-radius:8px}.gi-th .gi-mark img{width:15px;height:15px}
.gi-table-wrap{overflow-x:auto}
.gi-table{width:100%;border-collapse:collapse;font-size:15px}
.gi-table th,.gi-table td{padding:14px 20px;border-top:1px solid var(--gi-line);text-align:right;font-variant-numeric:tabular-nums}
.gi-table thead th{border-top:0;color:var(--gi-ink);font-weight:800}
.gi-table th[scope="row"],.gi-table thead th:first-child{text-align:left;color:var(--gi-mute);font-weight:600}
.gi-fine{margin:0;color:var(--gi-mute);font-size:13px}
.gi-news{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:16px}
.gi-news-card{display:flex;flex-direction:column;overflow:hidden}
.gi-news-img{display:block;width:100%;height:auto;aspect-ratio:16/8;object-fit:cover}
.gi-img-tile{display:grid;place-items:center;background:radial-gradient(circle at 50% 40%,rgba(255,255,255,.06),rgba(255,255,255,.015) 70%);border-bottom:1px solid rgba(255,255,255,.06)}
.gi-img-tile .gi-mark{width:64px;height:64px;border-radius:16px;font-size:24px}.gi-img-tile .gi-mark img{width:34px;height:34px}
.gi-trend-img.gi-img-tile{border:1px solid rgba(255,255,255,.08)}.gi-trend-img.gi-img-tile .gi-mark{width:36px;height:36px;border-radius:10px;font-size:15px}.gi-trend-img.gi-img-tile .gi-mark img{width:20px;height:20px}
.gi-news-body{display:grid;align-content:start;gap:10px;padding:20px 24px 24px}
.gi-news-card h4{margin:0;font-size:18px;font-weight:800;line-height:1.3}
.gi-news-card p:not(.gi-meta){margin:0;color:#c4c8c1;line-height:1.55;font-size:15px}
.gi-ready{padding:24px}
.gi-ready-key,.gi-ready-row{display:grid;grid-template-columns:32px minmax(0,1fr) repeat(5,64px);align-items:center;gap:12px}
.gi-ready-key{padding:0 0 8px;color:var(--gi-mute);font-size:11px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;text-align:center}
.gi-ready-rows{list-style:none;margin:0;padding:0}
.gi-ready-row{padding:10px 0;border-top:1px solid var(--gi-line)}
.gi-checks{display:contents}
.gi-check{display:grid;place-items:center}
.gi-check>span[aria-hidden]{width:14px;height:14px;border-radius:50%;border:2px solid rgba(255,255,255,.28)}
.gi-check.is-2>span[aria-hidden]{background:var(--gi-lime);border-color:var(--gi-lime)}
.gi-check.is-1>span[aria-hidden]{border-color:var(--gi-lime);background:linear-gradient(90deg,var(--gi-lime) 50%,transparent 50%)}
.gi-review{display:block;grid-column:3/-1;color:#ffcf7a;font-size:13px;font-weight:700;text-align:center}
.gi-ready-row .gi-row-note{grid-column:2/-1}
.gi-ready.is-compact .gi-ready-key,.gi-ready.is-compact .gi-ready-row{grid-template-columns:32px minmax(0,1fr) repeat(5,46px);gap:6px}
.gi-ready.is-compact .gi-ready-key{font-size:9px;letter-spacing:0}
.gi-method{padding:24px 28px;display:grid;gap:10px}
.gi-method h3{margin:0;font-size:20px;font-weight:800}
.gi-method p{margin:0;color:#c4c8c1;line-height:1.6;font-size:15px;max-width:90ch}
.gi-method b{color:var(--gi-ink)}
.gi-empty{margin:0;padding:32px;color:var(--gi-mute)}
@media (max-width:960px){.gi-lead-grid,.gi-two{grid-template-columns:1fr}.gi-stats{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (max-width:600px){
  .gi-ready{padding:18px}.gi-ready-key,.gi-ready-row,.gi-ready.is-compact .gi-ready-key,.gi-ready.is-compact .gi-ready-row{grid-template-columns:28px minmax(0,1fr) repeat(5,26px);gap:6px}.gi-ready-key{font-size:8px;letter-spacing:0}.gi-check>span[aria-hidden]{width:12px;height:12px}
  .gi-bar-top{margin-bottom:20px}.gi-tabs{display:grid;grid-template-columns:repeat(4,auto);width:100%}.gi .gi-tab{padding:0 6px;font-size:13px}.gi-lead-body{padding:20px 22px 24px}.gi-lead-img{aspect-ratio:16/9}.gi-trend{grid-template-columns:60px minmax(0,1fr)}.gi-trend-img{width:60px;height:60px}.gi-stat{padding:16px}.gi-stat-value{font-size:28px}
  .gi-podium{gap:8px}.gi-step{padding:18px 8px}.gi-step-name{font-size:15px}.gi-step-score{font-size:28px}
  .gi-step-1{min-height:210px}.gi-step-2{min-height:180px}.gi-step-3{min-height:160px}
  .gi-row{grid-template-columns:26px 28px minmax(0,1fr) 36px 40px;gap:8px}.gi-row .gi-bar{display:none}.gi-row .gi-mark{width:28px;height:28px}
  .gi-row-note{grid-column:1/-1}
  .gi-pickers{grid-template-columns:1fr 1fr}.gi-table th,.gi-table td{padding:12px}
  .gi-news{grid-template-columns:1fr}
}
@media (prefers-reduced-motion:reduce){.gi-tab{transition:none}}
`;
