'use client';
// Animated pieces of the GS Agentic Manager page (Dec 2026): the hero's live Messages window, the film and the
// small looping scenes in the "What your agent team does" cards. Each scene is a list of steps shown one after
// another, then held and replayed. A scene only plays while it is on screen, and under reduced motion it shows
// its last step and stays still. Names, messages and figures are example data.
import { useEffect, useRef, useState } from 'react';

function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const on = () => setReduced(mq.matches);
    on(); mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return reduced;
}

function useInView(ref, margin = '0px') {
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current; if (!el || !('IntersectionObserver' in window)) { setInView(true); return undefined; }
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { rootMargin: margin, threshold: 0.25 });
    io.observe(el); return () => io.disconnect();
  }, [ref, margin]);
  return inView;
}

// Steps through 0..timeline.length, waiting timeline[i] ms before step i+1; holds, then starts again.
// Before it first plays (and on the server, and without scripts) the markup holds the last step.
function useSequence(ref, timeline, hold = 3200) {
  const reduced = useReducedMotion();
  const inView = useInView(ref);
  const last = timeline.length;
  const [step, setStep] = useState(last);
  const [ready, setReady] = useState(false);
  const started = useRef(false);
  useEffect(() => {
    if (reduced) { setStep(last); setReady(true); return undefined; }
    if (!inView) return undefined;
    if (!started.current) { started.current = true; setStep(0); setReady(true); return undefined; }
    const wait = step >= last ? hold : timeline[step];
    const id = setTimeout(() => setStep((s) => (s >= last ? 0 : s + 1)), wait);
    return () => clearTimeout(id);
  }, [step, inView, reduced, last, hold, timeline]);
  return [step, ready];
}

// Until a scene starts, CSS keeps its steps hidden (only when scripts run and motion is allowed), so it does not
// show its end state and then blank out.
const seq = (base, ready) => base + ' gl-seq' + (ready ? ' is-ready' : '');

const show = (step, at) => 'gl-step' + (step >= at ? ' is-on' : '');

/* Hero: the Messages window */
const PEOPLE = [
  { id: 'ev', av: 'EV', name: 'Everest', role: 'Lead agent', tone: 'lime', last: 'Three renewals drafted for you' },
  { id: 'op', av: 'OP', name: 'Operations', role: 'Executive', tone: 'teal', last: 'Weekly report is ready' },
  { id: 'gr', av: 'GR', name: 'Growth', role: 'Executive', tone: 'purple', last: 'Two leads worth a call' },
  { id: 'wb', av: 'WB', name: 'Website', role: 'Executive', tone: 'amber', last: 'Draft waiting for approval' },
];
const HERO_TIMELINE = [700, 1600, 1300, 1100, 1500, 900, 900, 900];

export function HeroMessages() {
  const ref = useRef(null);
  const [step, ready] = useSequence(ref, HERO_TIMELINE, 4200);
  return <div ref={ref} className={seq('gl-window', ready)} role="img" aria-label="Example: Everest, the lead agent, messages a person in GS Agentic Manager with a morning update, takes an instruction and comes back with three drafted proposals waiting for sign-off.">
    <div className="gl-rail" aria-hidden="true">
      <div className="gl-rail-h">Messages</div>
      {PEOPLE.map((p, i) => <div key={p.id} className={'gl-person' + (i === 0 ? ' is-active' : '')}>
        <span className={`gl-av gl-av--${p.tone}`}>{p.av}</span>
        <span className="gl-person-txt"><b>{p.name}</b><small>{p.last}</small></span>
      </div>)}
    </div>
    <div className="gl-chat" aria-hidden="true">
      <div className="gl-chat-head"><span className="gl-av gl-av--lime">EV</span><b>Everest</b><small>Lead agent</small></div>
      <div className="gl-thread">
        <div className="gl-day">Monday 08:02</div>
        <div className={show(step, 1) + ' gl-msg'}><div className="gl-txt">Morning. Three client renewals are due this month. I have asked Research to pull their usage and Content to draft the proposals.</div></div>
        <div className={show(step, 2) + ' gl-msg gl-msg--me'}><div className="gl-txt">Great. Send them to me before ten.</div></div>
        <div className={show(step, 3) + ' gl-working' + (step >= 4 ? ' is-done' : '')}><span className="gl-pulse" />{step >= 4 ? 'Worked for 1 hour 49 minutes' : 'Working with Research and Content'}</div>
        <div className={show(step, 4) + ' gl-msg'}><div className="gl-txt">Done. All three are drafted and waiting for your sign-off.</div></div>
        <ul className="gl-checks">
          <li className={show(step, 5)}><Tick />Northfield Group, renewal proposal</li>
          <li className={show(step, 6)}><Tick />Harbour &amp; Co, renewal proposal</li>
          <li className={show(step, 7)}><Tick />Atlas Logistics, renewal proposal</li>
        </ul>
        <div className={show(step, 8) + ' gl-approve'}><span>Approve all three</span><span className="gl-ghost">Open drafts</span></div>
      </div>
    </div>
  </div>;
}

function Tick() {
  return <svg className="gl-tick" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" /><path d="M7 12.5l3.2 3.2L17 9" /></svg>;
}

/* The film */
export function Film({ poster, sources, title, eager = false }) {
  const ref = useRef(null);
  const reduced = useReducedMotion();
  const inView = useInView(ref, '100px');
  const [playing, setPlaying] = useState(false);
  const [userPaused, setUserPaused] = useState(false);
  useEffect(() => {
    const v = ref.current; if (!v) return;
    if (inView && !reduced && !userPaused) { v.play().catch(() => {}); } else { v.pause(); }
  }, [inView, reduced, userPaused]);
  const toggle = () => {
    const v = ref.current; if (!v) return;
    if (v.paused) { setUserPaused(false); v.play().catch(() => {}); } else { setUserPaused(true); v.pause(); }
  };
  return <figure className="gl-film">
    <video ref={ref} muted loop playsInline preload={eager ? 'metadata' : 'none'} poster={poster} aria-label={title}
      onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}>
      {sources.map((s) => <source key={s.src} src={s.src} type={s.type} media={s.media} />)}
    </video>
    <button type="button" className="gl-film-btn" onClick={toggle} aria-label={playing ? 'Pause the film' : 'Play the film'}>
      {playing
        ? <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1" /><rect x="14" y="5" width="4" height="14" rx="1" /></svg>
        : <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" /></svg>}
      <span>{playing ? 'Pause' : 'Play the film'}</span>
    </button>
  </figure>;
}

/* Card scenes */
export function InitiativeScene() {
  const ref = useRef(null);
  const [step, ready] = useSequence(ref, [600, 900, 500, 500, 500]);
  return <div ref={ref} className={seq('gl-scene', ready)} aria-hidden="true">
    <div className={show(step, 1) + ' gl-note'}><span className="gl-av gl-av--lime">EV</span><div><b>Everest <small>08:02</small></b><div className="gl-txt">Four invoices are overdue this week. I have drafted polite reminders for each one.</div></div></div>
    <ul className="gl-checks gl-checks--card">
      {['Brightwell Ltd', 'Kestrel Partners', 'Oakmere Studio', 'Lumen Health'].map((n, i) => <li key={n} className={show(step, i + 2)}><Tick />{n}</li>)}
    </ul>
  </div>;
}

export function TeamScene() {
  const ref = useRef(null);
  const [step, ready] = useSequence(ref, [500, 700, 700, 600]);
  return <div ref={ref} className={seq('gl-scene gl-org', ready)} aria-hidden="true">
    <div className={show(step, 1) + ' gl-org-lead'}><span className="gl-av gl-av--lime">EV</span><b>Everest</b><small>Lead</small></div>
    <svg className={show(step, 2) + ' gl-org-wires'} viewBox="0 0 300 40" preserveAspectRatio="none"><path d="M150 0V20H50V40M150 20V40M150 20H250V40" /></svg>
    <div className="gl-org-row">
      {[['OP', 'Operations', 'teal'], ['GR', 'Growth', 'purple'], ['WB', 'Website', 'amber']].map(([a, n, t]) => <div key={n} className={show(step, 3) + ' gl-org-ex'}><span className={`gl-av gl-av--${t}`}>{a}</span><b>{n}</b></div>)}
    </div>
    <div className="gl-org-row gl-org-row--small">
      {['Reports', 'Research', 'Pages'].map((n) => <span key={n} className={show(step, 4) + ' gl-org-chip'}>{n}</span>)}
    </div>
  </div>;
}

export function DecisionScene() {
  const ref = useRef(null);
  const [step, ready] = useSequence(ref, [600, 1400, 400]);
  return <div ref={ref} className={seq('gl-scene', ready)} aria-hidden="true">
    <div className={show(step, 1) + ' gl-decision' + (step >= 3 ? ' is-approved' : '')}>
      <div className="gl-kicker">Decision needed</div>
      <b>Send the proposal to Northfield Group?</b>
      <div className="gl-txt">The price is above your usual range, so it needs a person to sign it off.</div>
      <div className="gl-decision-foot">
        <div className="gl-decision-btns"><span className={'gl-btn' + (step >= 2 ? ' is-pressed' : '')}>Approve</span><span className="gl-btn gl-btn--ghost">Request changes</span></div>
        <div className="gl-decision-done"><Tick />Approved. The work carries on.</div>
      </div>
    </div>
  </div>;
}

export function MessagesScene() {
  const ref = useRef(null);
  const [step, ready] = useSequence(ref, [600, 900, 1000, 900]);
  return <div ref={ref} className={seq('gl-scene', ready)} aria-hidden="true">
    <div className={show(step, 1) + ' gl-msg gl-msg--sm'}><div className="gl-txt"><b>Website</b> The new services page is drafted. Can I send it for approval?</div></div>
    <div className={show(step, 2) + ' gl-msg gl-msg--sm gl-msg--me'}><div className="gl-txt">Yes, and ask Growth to check the prices.</div></div>
    <div className={show(step, 3) + ' gl-msg gl-msg--sm'}><div className="gl-txt"><b>Growth</b> Prices checked. Two were out of date, now fixed.</div></div>
    <div className={show(step, 4) + ' gl-tagline'}>Website, Growth and you, in one thread</div>
  </div>;
}

export function MemoryScene() {
  const ref = useRef(null);
  const [step, ready] = useSequence(ref, [600, 1100, 900]);
  return <div ref={ref} className={seq('gl-scene', ready)} aria-hidden="true">
    <div className={show(step, 1) + ' gl-msg gl-msg--sm gl-msg--me'}><div className="gl-txt">FYI, Northfield only signs annual contracts.</div></div>
    <div className={show(step, 2) + ' gl-msg gl-msg--sm'}><div className="gl-txt"><b>Everest</b> Noted. I will draft their renewals as annual from now on.</div></div>
    <div className={show(step, 3) + ' gl-memory'}><svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a6 6 0 0 0-6 6c0 2.3 1.3 3.8 2.5 5 .8.8 1.5 1.6 1.5 3h4c0-1.4.7-2.2 1.5-3 1.2-1.2 2.5-2.7 2.5-5a6 6 0 0 0-6-6zM10 20h4" /></svg>Saved to company memory</div>
  </div>;
}

export function RecordScene() {
  const ref = useRef(null);
  const [step, ready] = useSequence(ref, [500, 500, 500, 500]);
  const bars = [32, 44, 41, 58, 66, 79];
  return <div ref={ref} className={seq('gl-scene gl-record', ready)} aria-hidden="true">
    <div className="gl-stats">
      <div className={show(step, 1)}><b className="gl-lime">23</b><small>Finished</small></div>
      <div className={show(step, 2)}><b className="gl-amber">2</b><small>Stuck</small></div>
      <div className={show(step, 3)}><b className="gl-teal">3</b><small>Need you</small></div>
    </div>
    <div className={show(step, 4) + ' gl-bars'}>{bars.map((h, i) => <span key={i} style={{ '--h': h + '%', '--d': i * 70 + 'ms' }} />)}</div>
  </div>;
}

/* Hero: the virtual office. Everest at the top, one room per department, each led by an executive agent with
   specialists under it. Rooms take turns to light up with their latest piece of work. */
const ROOMS = [
  { id: 'ops', name: 'Operations', lead: 'OP', tone: 'teal', team: ['RP', 'FU'], work: ['Weekly report sent to the team', 'Two stuck tasks chased', 'Supplier follow-ups drafted'] },
  { id: 'sales', name: 'Sales and clients', lead: 'SC', tone: 'lime', team: ['PL', 'QT'], work: ['Three renewal proposals drafted', 'Pipeline updated after calls', 'Quote ready for approval'] },
  { id: 'mkt', name: 'Marketing and content', lead: 'MK', tone: 'purple', team: ['CW', 'IM'], work: ['LinkedIn post scheduled for 09:00', 'Case study first draft done', 'Campaign images made in Studio'] },
  { id: 'web', name: 'Website and commerce', lead: 'WB', tone: 'amber', team: ['PG', 'CT'], work: ['Services page drafted for approval', 'Two prices out of date, fixed', 'New enquiry routed to Sales'] },
  { id: 'intel', name: 'Research and intelligence', lead: 'RI', tone: 'teal', team: ['MB', 'CP'], work: ['Morning market briefing ready', 'Competitor launch summarised', 'Client news added to their file'] },
  { id: 'fin', name: 'Finance and admin', lead: 'FA', tone: 'purple', team: ['IV', 'BK'], work: ['Four invoice reminders drafted', 'Agent spend within budget', 'Monthly figures pulled together'] },
];

export function OfficeMap() {
  const ref = useRef(null);
  const reduced = useReducedMotion();
  const inView = useInView(ref);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (reduced || !inView) return undefined;
    const id = setInterval(() => setTick((t) => t + 1), 1700);
    return () => clearInterval(id);
  }, [reduced, inView]);
  const active = reduced ? -1 : tick % ROOMS.length;
  const needs = 3 + (reduced ? 0 : (tick % 4 === 3 ? 1 : 0));
  return <div ref={ref} className="gl-office" role="img" aria-label="Example of a virtual office in GS Agentic Manager: Everest, the lead agent, oversees six departments, each led by an executive agent with specialist agents, each showing its latest piece of work.">
    <div className="gl-office-top" aria-hidden="true">
      <div className="gl-office-lead"><span className="gl-av gl-av--lime">EV</span><span><b>Everest</b><small>Chief executive agent</small></span></div>
    </div>
    <div className="gl-office-wire" aria-hidden="true" />
    <div className="gl-rooms" aria-hidden="true">
      {ROOMS.map((r, i) => {
        // How many times this room has had its turn: each turn moves it on to its next piece of work.
        const turns = reduced || tick < i ? 0 : Math.floor((tick - i) / ROOMS.length) + 1;
        const line = r.work[(turns + r.work.length - 1) % r.work.length];
        return <div key={r.id} className={'gl-room' + (i === active ? ' is-active' : '')}>
          <div className="gl-room-head"><span className={`gl-av gl-av--${r.tone}`}>{r.lead}</span><b>{r.name}</b></div>
          <div className="gl-room-team">{r.team.map((t) => <span key={t}>{t}</span>)}<small>Executive and specialists</small></div>
          <div className="gl-room-work" key={line}><span className="gl-dot" />{line}</div>
        </div>;
      })}
    </div>
    <div className="gl-office-stats" aria-hidden="true">
      <span><b>18</b> agents working</span>
      <span><b>41</b> tasks this week</span>
      <span className="gl-office-needs"><b>{needs}</b> need you</span>
    </div>
  </div>;
}
