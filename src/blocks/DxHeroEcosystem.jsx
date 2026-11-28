import { useEffect, useLayoutEffect, useRef, useState } from 'react';

const useBeforePaint = typeof window === 'undefined' ? useEffect : useLayoutEffect;

// The /consultancy hero, third round (GRE-6556, designs by Prism on GRE-6555): separate AI and business tools pulled
// into one ecosystem around the Greatstone stone. Two concepts for John to choose between: A "Gravity" (tools spiral
// in and settle on two tilted orbits) and B "Field" (tools ride converging field lines and dock in a honeycomb).
// The markup IS the end frame, so no-JS, print and reduced motion show the whole story. With motion allowed, the
// 2.6s pull-in plays once on load and never loops. "One ecosystem" is Prism's draft label, not approved copy.
// Logos are the brands' official files, byte for byte (sources: docs/dx-hero-logo-sources.md). Each sits on a light
// chip; a logo is never recoloured, filtered, rotated or faded below 0.78. The wordmark never animates.
const LOGOS = '/assets/dx-hero/logos/';
const STONE = '/motion/stone-shared-still.png';
const WORDMARK = '/assets/greatstone-logo-web.png';
export const LABEL = 'One ecosystem';

// ring 0: AI assistants (inner), ring 1: business tools (outer). z: logo size in the chip when the file carries
// extra built-in space (default 56%).
export const TOOLS = [
  { name: 'Claude', file: 'claude.svg', ring: 0 }, { name: 'ChatGPT', file: 'chatgpt-black.svg', ring: 0, z: 0.64 },
  { name: 'Gemini', file: 'gemini.png', ring: 0 }, { name: 'Microsoft Copilot', file: 'copilot.png', ring: 0 },
  { name: 'Perplexity', file: 'perplexity.png', ring: 0 }, { name: 'Midjourney', file: 'midjourney.svg', ring: 0, z: 0.68 },
  { name: 'Microsoft Teams', file: 'teams.svg', ring: 1 }, { name: 'Microsoft Excel', file: 'excel.svg', ring: 1 },
  { name: 'Notion', file: 'notion.svg', ring: 1 }, { name: 'Salesforce', file: 'salesforce.svg', ring: 1, z: 0.72 },
  { name: 'HubSpot', file: 'hubspot.png', ring: 1 }, { name: 'Google Drive', file: 'google-drive.svg', ring: 1 },
];

export const CONCEPTS = {
  a: { name: 'Gravity', label: 'Twelve separate AI and business tools, including Claude, ChatGPT, Gemini, Microsoft Copilot, Perplexity, Midjourney, Microsoft Teams and Excel, are pulled inwards and settle on two rings around the Greatstone stone: one ecosystem.' },
  b: { name: 'Field', label: 'Twelve separate AI and business tools, including Claude, ChatGPT, Gemini, Microsoft Copilot, Perplexity, Midjourney, Microsoft Teams and Excel, travel along converging lines and lock together around the Greatstone stone: one ecosystem.' },
};

// Geometry from Prism's prototype (hero.html). Every number is in stage pixels; CSS scales the stage to its column.
export const STAGE = { desktop: { W: 660, H: 660, small: false }, mobile: { W: 350, H: 440, small: true } };
const SCATTER = {
  desktop: [[.10, .12, -8], [.46, .04, 6], [.86, .10, -5], [.97, .44, 7], [.88, .84, -6], [.50, .96, 5], [.10, .88, 8], [.02, .50, -7], [.28, .28, 5], [.72, .26, -4], [.74, .70, 6], [.26, .72, -5]],
  mobile: [[.12, .10, -8], [.50, .05, 6], [.88, .12, -5], [.94, .42, 7], [.86, .80, -6], [.52, .93, 5], [.12, .86, 8], [.05, .50, -7], [.30, .27, 5], [.72, .28, -4], [.72, .70, 6], [.30, .70, -5]],
};

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (t) => Math.max(0, Math.min(1, t));
const r1 = (n) => Math.round(n * 10) / 10;
// gs-ease, cubic-bezier(.16,1,.3,1), solved numerically
export function ease(t) {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  let lo = 0, hi = 1;
  for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2, x = 3 * 0.16 * m * (1 - m) ** 2 + 3 * 0.3 * m * m * (1 - m) + m ** 3; if (x < t) lo = m; else hi = m; }
  const m = (lo + hi) / 2;
  return 3 * m * (1 - m) ** 2 + 3 * m * m * (1 - m) + m ** 3;
}

function centre({ W, H, small }) { return [W / 2, small ? H * 0.43 : H / 2]; }
const chipSize = (small, t) => (small ? (t.ring ? 38 : 44) : (t.ring ? 58 : 68));

// Concept A: two tilted orbits with a perspective squash; the back half of each ring sits behind the stone.
const TILT = (-10 * Math.PI) / 180;
function ringPoint(S, R, a) {
  const [cx, cy] = centre(S), sq = S.small ? 0.66 : 0.46, x = R * Math.cos(a), y = R * sq * Math.sin(a);
  return [cx + x * Math.cos(TILT) - y * Math.sin(TILT), cy + x * Math.sin(TILT) + y * Math.cos(TILT), Math.sin(a)];
}
function endA(S, t, i) {
  const R = (t.ring ? 0.46 : 0.325) * S.W, k = t.ring ? i - 6 : i;
  const a = (k / 6) * Math.PI * 2 + (t.ring ? Math.PI / 6 + 0.18 : 0.18);
  const [x, y, z] = ringPoint(S, R, a);
  return { x, y, a, R, z, sc: 0.78 + (0.3 * (z + 1)) / 2, op: 0.78 + (0.22 * (z + 1)) / 2 };
}
// Concept B: honeycomb, inner six AI assistants hugging the stone, outer six business tools in the gaps.
function endB(S, t, i) {
  const [cx, cy] = centre(S), k = t.ring ? i - 6 : i, R = (t.ring ? 0.43 : 0.32) * S.W;
  const a = -Math.PI / 3 + (k / 6) * Math.PI * 2 + (t.ring ? Math.PI / 6 : 0);
  return { x: cx + R * Math.cos(a), y: cy + R * Math.sin(a) * (S.small ? 1.1 : 1), z: 1, sc: 1, op: 1 };
}
const bend = (x0, y0, x1, y1, b) => [(x0 + x1) / 2 - (y1 - y0) * b, (y0 + y1) / 2 + (x1 - x0) * b];
const qb = (x0, y0, qx, qy, x1, y1, t) => { const u = 1 - t; return [u * u * x0 + 2 * u * t * qx + t * t * x1, u * u * y0 + 2 * u * t * qy + t * t * y1]; };

export function endPoint(concept, size, i) { return (concept === 'b' ? endB : endA)(STAGE[size], TOOLS[i], i); }

// Where every moving part is at progress p (0 start frame, 1 end frame). Only transform and opacity change.
export function frameAt(concept, size, p) {
  const S = STAGE[size], [cx, cy] = centre(S);
  const chips = TOOLS.map((t, i) => {
    const s = chipSize(S.small, t), e = endPoint(concept, size, i), [sx, sy, rot] = SCATTER[size][i];
    const x0 = sx * S.W, y0 = sy * S.H;
    let x, y, sc, op, lt;
    if (concept === 'b') {
      lt = ease(clamp((p - (t.ring ? 0.1 : 0) - (i % 6) * 0.02) / 0.78));
      const [qx, qy] = bend(x0, y0, e.x, e.y, 0.22);
      [x, y] = lt >= 1 ? [e.x, e.y] : qb(x0, y0, qx, qy, e.x, e.y, lt);
      sc = lerp(0.94, 1, lt); op = lerp(0.92, 1, lt);
    } else {
      // spiral in: polar interpolation around the centre, sweeping at least a quarter turn
      lt = ease(clamp((p - i * 0.025) / 0.8));
      const rr0 = Math.hypot(x0 - cx, y0 - cy), a0 = Math.atan2(y0 - cy, x0 - cx);
      let a1 = Math.atan2(e.y - cy, e.x - cx);
      while (a1 < a0 + Math.PI / 2) a1 += Math.PI * 2;
      if (a1 > a0 + 2.2 * Math.PI) a1 -= 2 * Math.PI;
      const r = lerp(rr0, Math.hypot(e.x - cx, e.y - cy), lt), a = lerp(a0, a1, lt);
      [x, y] = lt >= 1 ? [e.x, e.y] : [cx + r * Math.cos(a), cy + r * Math.sin(a)];
      sc = lerp(1, e.sc, lt); op = lerp(0.92, e.op, lt);
    }
    const front = concept === 'b' || lt <= 0.5 || e.z >= 0;
    return { x, y, s, sc, op, zIndex: front ? 30 : 10, lit: lt > 0.97 && (concept === 'a' || !t.ring), silo: { x: x0, y: y0, rot, op: clamp(1 - p * 2.4) } };
  });
  const co = ease(clamp((p - 0.45) / 0.5));
  return {
    chips, core: { op: co, sc: lerp(0.9, 1, co) }, label: clamp((p - 0.85) / 0.15), socket: clamp(1 - p * 1.6),
    spot: lerp(0.35, 1, ease(clamp(p / 0.9))), rings: clamp((p - 0.35) / 0.5), trails: clamp((p - 0.55) / 0.3),
    lines: 0.35 + 0.65 * p, lattice: clamp((p - 0.8) / 0.2),
  };
}

const px = (n) => `calc(var(--u) * ${r1(n)})`;
function chipStyle(c) {
  return { width: px(c.s), height: px(c.s), transform: `translate(${px(c.x - c.s / 2)}, ${px(c.y - c.s / 2)}) scale(${r1(c.sc * 100) / 100})`, opacity: r1(c.op * 100) / 100, zIndex: c.zIndex };
}
function siloStyle(c) {
  const ss = c.s * 1.55;
  return { width: px(ss), height: px(ss), transform: `translate(${px(c.silo.x - ss / 2)}, ${px(c.silo.y - ss / 2)}) rotate(${c.silo.rot}deg)`, opacity: c.silo.op };
}
const coreStyle = (f, cy) => ({ top: px(cy), opacity: f.core.op, transform: `translate(-50%, -50%) scale(${f.core.sc})` });

function path(points) { return points.map(([x, y], i) => `${i ? 'L' : 'M'}${r1(x)} ${r1(y)}`).join(''); }

// The drawn lines, built once in their end state. Motion only fades groups or moves a dash offset.
function GravityLines({ S, uid }) {
  const arc = (R, a0, a1, n) => path(Array.from({ length: n + 1 }, (_, i) => ringPoint(S, R, lerp(a0, a1, i / n))));
  return <>
    <g data-fx="rings">
      {[0.325, 0.46].map((k) => [[Math.PI, 2 * Math.PI, 0.10], [0, Math.PI, 0.26]].map(([a0, a1, op]) => <path key={`${k}-${a0}`} d={arc(k * S.W, a0, a1, 60)} fill="none" stroke="#c8ff00" strokeOpacity={op} />))}
      {[1, 2, 3, 4, 5].map((k) => <path key={`w${k}`} d={arc(S.W * (0.08 + k * 0.085), 0, Math.PI * 2, 72)} fill="none" stroke="#fff" strokeOpacity={r1((0.065 - k * 0.006) * 1000) / 1000} />)}
    </g>
    <g data-fx="trails">
      {TOOLS.map((t, i) => {
        const e = endA(S, t, i), len = 0.55, [tx, ty] = ringPoint(S, e.R, e.a - len);
        return <g key={i}>
          <defs><linearGradient id={`${uid}-tr${i}`} gradientUnits="userSpaceOnUse" x1={r1(tx)} y1={r1(ty)} x2={r1(e.x)} y2={r1(e.y)}>
            <stop offset="0" stopColor="#c8ff00" stopOpacity="0" /><stop offset="1" stopColor="#c8ff00" stopOpacity={r1(0.55 * e.op * 100) / 100} />
          </linearGradient></defs>
          <path d={arc(e.R, e.a - len, e.a, 24)} fill="none" stroke={`url(#${uid}-tr${i})`} strokeWidth={S.small ? 1.5 : 2} strokeLinecap="round" />
        </g>;
      })}
    </g>
  </>;
}

function FieldLines({ S, uid }) {
  const [cx, cy] = centre(S), N = S.small ? 30 : 44, Rout = Math.hypot(S.W, S.H) * 0.62, Rin = S.W * 0.06;
  const P = TOOLS.map((t, i) => endB(S, t, i));
  const links = [];
  for (let k = 0; k < 6; k++) links.push([P[k], P[(k + 1) % 6]], [P[6 + k], P[k]], [P[6 + k], P[(k + 1) % 6]]);
  return <>
    <defs><radialGradient id={`${uid}-fl`} gradientUnits="userSpaceOnUse" cx={r1(cx)} cy={r1(cy)} r={r1(S.W * 0.62)}>
      <stop offset="0" stopColor="#c8ff00" stopOpacity=".55" /><stop offset=".35" stopColor="#c8ff00" stopOpacity=".16" /><stop offset="1" stopColor="#fff" stopOpacity=".07" />
    </radialGradient></defs>
    {/* the pull, made visible: every line curls in from beyond the edge to the stone, all turning the same way */}
    <g data-fx="lines" stroke={`url(#${uid}-fl)`} fill="none">
      {Array.from({ length: N }, (_, i) => {
        const a = (i / N) * Math.PI * 2 + 0.07 * Math.sin(i * 2.3);
        const x0 = cx + Rout * Math.cos(a), y0 = cy + Rout * Math.sin(a), x1 = cx + Rin * Math.cos(a + 0.9), y1 = cy + Rin * Math.sin(a + 0.9);
        const [qx, qy] = bend(x0, y0, x1, y1, 0.32);
        return <path key={i} pathLength="1" d={path(Array.from({ length: 41 }, (_, s) => qb(x0, y0, qx, qy, x1, y1, s / 40)))} strokeWidth={i % 4 === 0 ? 1.2 : 0.7} opacity={i % 4 === 0 ? 1 : 0.7} />;
      })}
    </g>
    <g data-fx="lattice" stroke="#c8ff00">
      {links.map(([a, b], k) => <line key={k} x1={r1(a.x)} y1={r1(a.y)} x2={r1(b.x)} y2={r1(b.y)} strokeOpacity=".42" />)}
      {P.slice(0, 6).map((a, k) => { const nx = cx + (a.x - cx) * 0.42, ny = cy + (a.y - cy) * 0.42; return <g key={`s${k}`}>
        <line x1={r1(a.x)} y1={r1(a.y)} x2={r1(nx)} y2={r1(ny)} strokeOpacity=".6" strokeWidth="1.25" />
        <circle cx={r1(nx)} cy={r1(ny)} r={S.small ? 2 : 2.6} fill="#c8ff00" stroke="none" />
      </g>; })}
    </g>
  </>;
}

function Stage({ concept, size, uid }) {
  const S = STAGE[size], [, cy] = centre(S), f = frameAt(concept, size, 1);
  const lockupTop = S.small ? (concept === 'a' ? S.H * 0.8 : S.H * 0.905) : concept === 'a' ? S.H * 0.87 : cy + S.W * 0.16;
  return <figure className={`dxe-stage dxe-${size}`} role="img" aria-label={CONCEPTS[concept].label} data-concept={concept} data-size={size} style={{ aspectRatio: `${S.W} / ${S.H}` }}>
    <div className="dxe-spot" data-part="spot" style={{ top: px(cy) }} aria-hidden="true" />
    <svg className="dxe-fx" viewBox={`0 0 ${S.W} ${S.H}`} aria-hidden="true" focusable="false">
      {concept === 'a' ? <GravityLines S={S} uid={uid} /> : <FieldLines S={S} uid={uid} />}
    </svg>
    <div className="dxe-socket" data-part="socket" style={{ top: px(cy), opacity: f.socket }} aria-hidden="true" />
    {f.chips.map((c, i) => <div key={`s${i}`} className="dxe-silo" data-silo={i} style={siloStyle(c)} aria-hidden="true" />)}
    <div className="dxe-core" data-part="core" style={coreStyle(f, cy)} aria-hidden="true">
      <div className="dxe-halo" />
      <img className="dxe-stone" src={STONE} alt="" width="600" height="600" decoding="async" />
      <div className="dxe-plinth" />
    </div>
    <div className="dxe-lockup" style={{ top: px(lockupTop) }} aria-hidden="true">
      <img className="dxe-word" src={WORDMARK} alt="" width="800" height="160" />
      <div className="dxe-label" data-part="label">{LABEL}</div>
    </div>
    {f.chips.map((c, i) => <div key={`c${i}`} className={`dxe-chip${c.lit ? ' is-lit' : ''}`} data-chip={i} style={chipStyle(c)} aria-hidden="true">
      <img src={LOGOS + TOOLS[i].file} alt="" style={TOOLS[i].z ? { width: `${TOOLS[i].z * 100}%`, height: `${TOOLS[i].z * 100}%` } : undefined} draggable="false" />
    </div>)}
  </figure>;
}

// Draws one frame straight onto the stage, so the motion runs without re-rendering React 60 times a second.
function paint(stage, p) {
  const { concept, size } = stage.dataset, f = frameAt(concept, size, p), [, cy] = centre(STAGE[size]);
  stage.querySelectorAll('[data-chip]').forEach((el) => {
    const c = f.chips[el.dataset.chip];
    Object.assign(el.style, chipStyle(c));
    el.classList.toggle('is-lit', c.lit);
  });
  stage.querySelectorAll('[data-silo]').forEach((el) => Object.assign(el.style, siloStyle(f.chips[el.dataset.silo])));
  const set = (sel, style) => { const el = stage.querySelector(sel); if (el) Object.assign(el.style, style); };
  set('[data-part="core"]', coreStyle(f, cy));
  set('[data-part="label"]', { opacity: f.label });
  set('[data-part="socket"]', { opacity: f.socket });
  set('[data-part="spot"]', { opacity: f.spot });
  set('[data-fx="rings"]', { opacity: f.rings });
  set('[data-fx="trails"]', { opacity: f.trails });
  set('[data-fx="lattice"]', { opacity: f.lattice });
  set('[data-fx="lines"]', { strokeDasharray: '1 1', strokeDashoffset: String(1 - f.lines) });
}

export function EcosystemIllustration({ concept = 'a', still = false }) {
  const root = useRef(null);
  useBeforePaint(() => {
    const el = root.current;
    if (still || !el || typeof window === 'undefined' || !window.matchMedia) return undefined;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const stages = [...el.querySelectorAll('.dxe-stage')];
    stages.forEach((stage) => paint(stage, 0)); // before the first paint, so the end frame never flashes
    const HOLD = 500, RUN = 2600; // once per page load; the pull-in never loops
    let t0, raf;
    const tick = (now) => {
      t0 ??= now + HOLD;
      const p = clamp((now - t0) / RUN);
      stages.forEach((stage) => paint(stage, p));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); stages.forEach((stage) => paint(stage, 1)); };
  }, [concept, still]);
  return <div ref={root} className={`dxe dxe-${concept}`}>
    <Stage concept={concept} size="desktop" uid={`dxe${concept}d`} />
    <Stage concept={concept} size="mobile" uid={`dxe${concept}m`} />
  </div>;
}

// Preview only (GRE-6554): `?hero=a`, `?hero=b` or `?hero=compare` picks the option, and the switch shows only
// when that query is in the address, so the page without it is unchanged. Remove once John has picked one.
export const HERO_OPTIONS = [['a', 'A · Gravity'], ['b', 'B · Field'], ['compare', 'Side by side']];
export function readHeroOption(search) {
  const value = new URLSearchParams(search || '').get('hero');
  return HERO_OPTIONS.some(([key]) => key === value) ? value : null;
}

export function DxHeroEcosystem({ still = false }) {
  const [option, setOption] = useState(null);
  useBeforePaint(() => { if (!still && typeof window !== 'undefined') setOption(readHeroOption(window.location.search)); }, [still]);
  const current = option || 'a';
  return <>
    {current === 'compare'
      ? <div className="dxe-compare">
        {['a', 'b'].map((key) => <figure key={key}>
          <figcaption className="kicker">Option {key.toUpperCase()} · {CONCEPTS[key].name}</figcaption>
          <EcosystemIllustration concept={key} still={still} />
        </figure>)}
      </div>
      : <EcosystemIllustration key={current} concept={current} still={still} />}
    {option ? <nav className="dxe-switch" aria-label="Hero option (preview only)">
      <span>Hero option</span>
      {HERO_OPTIONS.map(([key, label]) => <a key={key} href={`?hero=${key}`} aria-current={key === option ? 'page' : undefined}>{label}</a>)}
    </nav> : null}
  </>;
}

// --u is one stage pixel: the stage is a size container, so every part scales with its column.
// Sizes from Prism's handoff: desktop stage 660, stone 300, AI chips 68, business chips 58, wordmark 140;
// phone stage 350 x 440, stone 170, chips 44 and 38, wordmark 104.
export const css = `
.dxe{width:100%;max-width:660px;justify-self:end;margin-right:-30px}
.dxe-stage{--u:calc(100cqw / 660);position:relative;width:100%;margin:0;container-type:inline-size;isolation:isolate}
.dxe-stage.dxe-mobile{--u:calc(100cqw / 350);display:none}
.dxe-fx{position:absolute;inset:0;width:100%;height:100%;overflow:hidden;-webkit-mask-image:radial-gradient(closest-side,#000 70%,transparent);mask-image:radial-gradient(closest-side,#000 70%,transparent)}
.dxe-spot{position:absolute;left:50%;width:120%;height:120%;transform:translate(-50%,-50%);pointer-events:none;background:radial-gradient(closest-side,rgba(27,80,57,.62),rgba(14,49,34,.32) 45%,transparent 75%)}
.dxe-socket{position:absolute;left:50%;width:calc(var(--u) * 190);height:calc(var(--u) * 190);transform:translate(-50%,-50%);border-radius:50%;border:1px dashed rgba(255,255,255,.12);z-index:1}
.dxe-core{position:absolute;left:50%;display:flex;flex-direction:column;align-items:center;z-index:20}
.dxe-halo{position:absolute;left:50%;top:44%;width:calc(var(--u) * 340);height:calc(var(--u) * 340);transform:translate(-50%,-50%);border-radius:50%;background:radial-gradient(closest-side,rgba(200,255,0,.20),rgba(200,255,0,.06) 45%,transparent 72%)}
.dxe-stone{position:relative;display:block;width:calc(var(--u) * 300);height:auto;margin:calc(var(--u) * -56) 0 calc(var(--u) * -72);filter:drop-shadow(0 0 22px rgba(200,255,0,.18)) drop-shadow(0 26px 30px rgba(0,0,0,.55))}
.dxe-plinth{position:relative;width:calc(var(--u) * 200);height:calc(var(--u) * 28);margin-top:2px;border-radius:50%;background:radial-gradient(closest-side,rgba(200,255,0,.32),rgba(200,255,0,.08) 55%,transparent);opacity:.9}
.dxe-lockup{position:absolute;left:50%;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;z-index:25}
.dxe-word{display:block;width:calc(var(--u) * 140);height:auto}
.dxe-label{margin-top:calc(var(--u) * 10);font-size:calc(var(--u) * 10);font-weight:800;letter-spacing:.32em;color:var(--gs-accent, #c8ff00);text-transform:uppercase;white-space:nowrap}
.dxe-silo{position:absolute;left:0;top:0;border:1px dashed rgba(255,255,255,.18);border-radius:22%;background:rgba(255,255,255,.02)}
.dxe-chip{position:absolute;left:0;top:0;display:grid;place-items:center;border-radius:50%;transform-origin:50% 50%;background:linear-gradient(160deg,#fff 0%,#f4f6f2 55%,#e6eae3 100%);box-shadow:inset 0 1px 0 #fff,inset 0 -2px 4px rgba(14,22,17,.08),0 0 0 1px rgba(255,255,255,.14),0 0 0 5px rgba(255,255,255,.035),0 18px 30px -14px rgba(0,0,0,.8)}
.dxe-chip.is-lit{box-shadow:inset 0 1px 0 #fff,inset 0 -2px 4px rgba(14,22,17,.08),0 0 0 1.5px rgba(200,255,0,.55),0 0 22px -4px rgba(200,255,0,.35),0 14px 28px -10px rgba(0,0,0,.75)}
.dxe-chip img{display:block;width:56%;height:56%;object-fit:contain;user-select:none}
.dxe-silo,.dxe-chip{will-change:transform,opacity}
.dxe-mobile .dxe-socket{width:calc(var(--u) * 120);height:calc(var(--u) * 120)}
.dxe-mobile .dxe-halo{width:calc(var(--u) * 220);height:calc(var(--u) * 220)}
.dxe-mobile .dxe-stone{width:calc(var(--u) * 170);margin:calc(var(--u) * -32) 0 calc(var(--u) * -40)}
.dxe-mobile .dxe-plinth{width:calc(var(--u) * 130);height:calc(var(--u) * 18)}
.dxe-mobile .dxe-word{width:calc(var(--u) * 104)}
.dxe-mobile .dxe-label{margin-top:calc(var(--u) * 7);font-size:calc(var(--u) * 8)}
.dxe-compare{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:clamp(32px,4vw,64px);align-items:start}
.dxe-compare figure{margin:0;display:grid;gap:20px}
.dxe-compare .dxe{justify-self:stretch;max-width:none;margin-right:0}
.dxe-switch{position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:50;display:flex;align-items:center;gap:4px;padding:5px;border-radius:100px;background:rgba(18,18,18,.92);border:1px solid var(--gs-border-strong, rgba(255,255,255,.2));box-shadow:0 10px 30px rgba(0,0,0,.45);font-size:.8125rem;font-weight:700;white-space:nowrap}
.dxe-switch span{padding:0 10px;color:var(--gs-text-faint, #9ca29b);font-size:.6875rem;letter-spacing:.14em;text-transform:uppercase}
.dxe-switch a{padding:9px 14px;border-radius:100px;color:var(--gs-text, #f5f5f5);text-decoration:none}
.dxe-switch a[aria-current]{background:var(--gs-accent, #c8ff00);color:#111}
.dxe-switch a:focus-visible{outline:2px solid var(--gs-accent, #c8ff00);outline-offset:2px}
@media(max-width:1080px){.dxe{margin-right:0}}
@media(max-width:900px){.dxe-compare{grid-template-columns:minmax(0,1fr)}}
@media(max-width:600px){.dxe{max-width:none;justify-self:stretch}.dxe-desktop{display:none}.dxe-stage.dxe-mobile{display:block}.dxe-switch span{display:none}.dxe-switch a{padding:9px 11px}}
`;
