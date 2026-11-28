import { useEffect, useLayoutEffect, useRef } from 'react';

const useBeforePaint = typeof window === 'undefined' ? useEffect : useLayoutEffect;

// The /consultancy hero: the shield orbit John picked (GRE-6551, 28 Nov 21:09; design by Prism on GRE-6561,
// variant 1). Separate AI and business tools are pulled in from the edges, in straight lines like a magnet, to their
// places on tilted orbits around the Greatstone stone, then a security ring closes around them: two arms leave the shield at the top and meet at the bottom. Logos only, no visible tool
// names and no Greatstone wordmark (John, 28 Nov). The markup IS the end frame, so no-JS, print and reduced motion
// show the whole story. With motion allowed, the 3.0s pull-in plays once on load and never loops; nothing rotates
// (John, 28 Nov 22:27: a pull, not a spin). Once settled, only the security ring breathes softly.
// Logos are the brands' official files, byte for byte (sources: docs/dx-hero-logo-sources.md). Each sits on a light
// chip; a logo is never recoloured, filtered, rotated or faded below 0.78.
const LOGOS = '/assets/dx-hero/logos/';
const STONE = '/motion/stone-shared-still.png';

// ring 0: AI assistants (inner orbit), ring 1: business tools (outer orbit). z: logo size in the chip when the file
// carries extra built-in space (default 56%). The phone shows the first eight: the six assistants, Teams and Excel.
export const TOOLS = [
  { name: 'Claude', file: 'claude.svg', ring: 0 }, { name: 'ChatGPT', file: 'chatgpt-black.svg', ring: 0, z: 0.64 },
  { name: 'Gemini', file: 'gemini.png', ring: 0 }, { name: 'Microsoft Copilot', file: 'copilot.png', ring: 0 },
  { name: 'Perplexity', file: 'perplexity.png', ring: 0 }, { name: 'Midjourney', file: 'midjourney.svg', ring: 0, z: 0.68 },
  { name: 'Microsoft Teams', file: 'teams.svg', ring: 1 }, { name: 'Microsoft Excel', file: 'excel.svg', ring: 1 },
  { name: 'Notion', file: 'notion.svg', ring: 1 }, { name: 'Salesforce', file: 'salesforce.svg', ring: 1, z: 0.72 },
  { name: 'HubSpot', file: 'hubspot.png', ring: 1 }, { name: 'Google Drive', file: 'google-drive.svg', ring: 1 },
];

// Geometry from Prism's prototype (hero.html, v=1), opened up for more room around the stone and between logos
// (John, 28 Nov): smaller chips and stone, wider and rounder orbits. Every number is in stage pixels; CSS scales the
// stage to its column. orbits: radius as a share of W; sq: the perspective squash; ring: the security ring radius.
// Inner orbit and squash set so the inner logos clear the stone (John, 28 Nov 23:34: settle in a nicer position).
export const STAGE = {
  desktop: { W: 660, H: 660, count: 12, orbits: [0.31, 0.42], sq: 0.62, ring: 0.475, chip: [60, 52], rails: 60, gap: 8, badge: 1 },
  mobile: { W: 350, H: 380, count: 8, orbits: [0.36], sq: 0.74, ring: 0.465, chip: [40, 40], rails: 40, gap: 6, badge: 0.82 },
};
const SCATTER = {
  desktop: [[.10, .12, -8], [.46, .06, 6], [.86, .10, -5], [.93, .44, 7], [.88, .84, -6], [.50, .93, 5], [.10, .88, 8], [.06, .50, -7], [.28, .28, 5], [.72, .26, -4], [.74, .70, 6], [.26, .72, -5]],
  mobile: [[.12, .10, -8], [.50, .07, 6], [.88, .12, -5], [.90, .50, 7], [.86, .88, -6], [.50, .93, 5], [.13, .88, 8], [.10, .50, -7]],
};
export const toolsFor = (size) => TOOLS.slice(0, STAGE[size].count);

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (t) => Math.max(0, Math.min(1, t));
const r1 = (n) => Math.round(n * 10) / 10;
const r2 = (n) => Math.round(n * 100) / 100;
const TAU = Math.PI * 2;
// gs-ease, cubic-bezier(.16,1,.3,1), solved numerically
export function ease(t) {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  let lo = 0, hi = 1;
  for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2, x = 3 * 0.16 * m * (1 - m) ** 2 + 3 * 0.3 * m * m * (1 - m) + m ** 3; if (x < t) lo = m; else hi = m; }
  const m = (lo + hi) / 2;
  return 3 * m * (1 - m) ** 2 + 3 * m * m * (1 - m) + m ** 3;
}
// The magnetic pull: starts gently, gathers speed as the stone draws it in, then settles with no overshoot.
export const pull = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : 1 - (1 - t) ** 3 * (1 + 3 * t));

const centre = (S) => [S.W / 2, S.H / 2];
const chipSize = (S, t) => S.chip[t.ring];

// Level orbits with a perspective squash; the back half of each orbit sits behind the stone.
export function orbitPoint(S, R, a) {
  const [cx, cy] = centre(S);
  return [cx + R * Math.cos(a), cy + R * S.sq * Math.sin(a), Math.sin(a)];
}
// Angles that split an orbit into n equal lengths, starting `phase` steps after 3 o'clock, so the gaps between
// logos look even on the squashed ellipse (equal angles bunch the logos at the left and right ends).
function evenAngles(S, R, n, phase) {
  const N = 720, len = [0];
  for (let j = 1; j <= N; j++) {
    const a0 = ((j - 1) / N) * TAU, a1 = (j / N) * TAU;
    len.push(len[j - 1] + Math.hypot(R * (Math.cos(a1) - Math.cos(a0)), R * S.sq * (Math.sin(a1) - Math.sin(a0))));
  }
  return Array.from({ length: n }, (_, k) => {
    const goal = ((k + phase) / n) * len[N];
    let j = 1;
    while (len[j] < goal) j++;
    return ((j - 1 + (goal - len[j - 1]) / (len[j] - len[j - 1])) / N) * TAU;
  });
}
// The end positions (John, 28 Nov 23:34): every logo sits on its orbit line at an even step, the outer orbit half a
// step round from the inner one so no logo hides behind another. The phone has one orbit of eight.
function orbitOf(S, t, i) {
  if (S.orbits.length === 1) return { R: S.orbits[0] * S.W, a: evenAngles(S, S.orbits[0] * S.W, S.count, 0.5)[i] };
  const R = S.orbits[t.ring] * S.W, k = t.ring ? i - 6 : i;
  return { R, a: evenAngles(S, R, 6, t.ring ? 0.5 : 0)[k] };
}
export function endPoint(size, i) {
  const S = STAGE[size], { R, a } = orbitOf(S, TOOLS[i], i), [x, y, z] = orbitPoint(S, R, a);
  return { x, y, a, R, z, sc: 1, op: 1 };
}
// Each logo starts from the scatter spot on its own side of the stone, so the straight pull-in lines do not cross:
// both lists are put in clockwise order and matched at the turn that keeps every logo closest to its own direction.
const startCache = {};
export function startSlot(size, i) {
  if (!startCache[size]) {
    const S = STAGE[size], [cx, cy] = centre(S), n = S.count;
    const turn = (x, y) => Math.atan2(y - cy, x - cx);
    const ends = Array.from({ length: n }, (_, k) => k).sort((a, b) => turn(endPoint(size, a).x, endPoint(size, a).y) - turn(endPoint(size, b).x, endPoint(size, b).y));
    const slots = SCATTER[size].map((_, k) => k).sort((a, b) => turn(SCATTER[size][a][0] * S.W, SCATTER[size][a][1] * S.H) - turn(SCATTER[size][b][0] * S.W, SCATTER[size][b][1] * S.H));
    const miss = (k, j) => { const e = endPoint(size, ends[k]), [sx, sy] = SCATTER[size][slots[(k + j) % n]], d = turn(sx * S.W, sy * S.H) - turn(e.x, e.y); return Math.abs(Math.atan2(Math.sin(d), Math.cos(d))); };
    let best = 0, bestCost = Infinity;
    for (let j = 0; j < n; j++) { const cost = ends.reduce((sum, _, k) => sum + miss(k, j), 0); if (cost < bestCost) { bestCost = cost; best = j; } }
    startCache[size] = [];
    ends.forEach((tool, k) => { startCache[size][tool] = slots[(k + best) % n]; });
  }
  return SCATTER[size][startCache[size][i]];
}

// The security ring. Angles run clockwise from 12 o'clock, where the shield badge sits.
const ringPt = (S, R, th) => { const [cx, cy] = centre(S); return [cx + R * Math.sin(th), cy - R * Math.cos(th)]; };
const BADGE_GAP = { desktop: 0.11, mobile: 0.16 };
export function rails(size) {
  const S = STAGE[size], step = TAU / S.rails;
  return Array.from({ length: S.rails }, (_, i) => ({ i, th: (i + 0.5) * step, post: i % 3 === 0 }))
    .filter(({ th }) => Math.min(th, TAU - th) >= BADGE_GAP[size]);
}
// How far a rail at angle th is drawn when the two arms have travelled r (0 to 1, top to bottom).
const railShown = (S, th, r) => clamp((r * Math.PI - Math.min(th, TAU - th)) / (TAU / S.rails));

// Where every moving part is at progress p (0 start frame, 1 end frame). Only transform, opacity and a dash
// offset change; Prism's timings for variant 1 over 3.0s.
export function frameAt(size, p) {
  const S = STAGE[size], [cx, cy] = centre(S);
  const chips = toolsFor(size).map((t, i) => {
    const s = chipSize(S, t), e = endPoint(size, i), [sx, sy, rot] = startSlot(size, i);
    const x0 = sx * S.W, y0 = sy * S.H;
    // pulled in: a straight line from the edge to the logo's place, no sweep around the centre
    const lt = pull(clamp((p - 0.04 - i * 0.015) / 0.72));
    const [x, y] = lt >= 1 ? [e.x, e.y] : [lerp(x0, e.x, lt), lerp(y0, e.y, lt)];
    // every logo stays in front: none overlaps the stone, so none is dimmed behind its halo
    return { x, y, s, sc: lerp(1, e.sc, lt), op: lerp(0.92, e.op, lt), zIndex: 30, lit: lt > 0.97 && !t.ring, silo: { x: x0, y: y0, rot, op: clamp(1 - p * 2.4) } };
  });
  const co = ease(clamp((p - 0.4) / 0.5));
  return {
    chips, core: { op: co, sc: lerp(0.9, 1, co) }, socket: clamp(1 - p * 1.6), spot: lerp(0.35, 1, ease(clamp(p / 0.9))),
    orbits: clamp((p - 0.3) / 0.45), trails: r2(Math.sin(Math.PI * clamp((p - 0.06) / 0.8))), meridian: clamp((p - 0.75) / 0.25),
    ring: ease(clamp((p - 0.66) / 0.3)), badge: clamp((p - 0.9) / 0.1),
  };
}

const px = (n) => `calc(var(--u) * ${r1(n)})`;
function chipStyle(c) {
  return { width: px(c.s), height: px(c.s), transform: `translate(${px(c.x - c.s / 2)}, ${px(c.y - c.s / 2)}) scale(${r2(c.sc)})`, opacity: r2(c.op), zIndex: c.zIndex };
}
function siloStyle(c) {
  const ss = c.s * 1.55;
  return { width: px(ss), height: px(ss), transform: `translate(${px(c.silo.x - ss / 2)}, ${px(c.silo.y - ss / 2)}) rotate(${c.silo.rot}deg)`, opacity: c.silo.op };
}
const coreStyle = (f) => ({ opacity: f.core.op, transform: `translate(-50%, -50%) scale(${r2(f.core.sc)})` });
const railStyle = (v) => ({ opacity: r2(v), transform: `scale(${r2(v)})` });
const badgeStyle = (S, b) => ({ opacity: r2(clamp(b * 1.4)), transform: `scale(${r2(S.badge * lerp(0.6, 1, ease(b)))})` });

function path(points) { return points.map(([x, y], i) => `${i ? 'L' : 'M'}${r1(x)} ${r1(y)}`).join(''); }

// The drawn lines, built once in their end state. Motion only fades groups or moves a dash offset.
function OrbitLines({ S, size, uid }) {
  const arc = (R, a0, a1, n) => path(Array.from({ length: n + 1 }, (_, i) => orbitPoint(S, R, lerp(a0, a1, i / n))));
  const [cx, cy] = centre(S), mr = S.ring * S.W - S.gap;
  return <>
    <g data-fx="orbits">
      {S.orbits.map((k) => [[Math.PI, TAU, 0.10], [0, Math.PI, 0.26]].map(([a0, a1, op]) => <path key={`${k}-${a0}`} d={arc(k * S.W, a0, a1, 60)} fill="none" stroke="#c8ff00" strokeOpacity={op} />))}
    </g>
    {/* the meridian: a faint ellipse that turns the ring into a protective globe */}
    <ellipse data-fx="meridian" cx={r1(cx)} cy={r1(cy)} rx={r1(mr * 0.34)} ry={r1(mr)} fill="none" stroke="#fff" strokeOpacity=".05" />
    {/* pull lines: faint straight streaks from each logo's place back towards where it came from. They show only
        while the logos are drawn in, so the end frame has none. */}
    <g data-fx="trails" style={{ opacity: 0 }}>
      {toolsFor(size).map((t, i) => {
        const e = endPoint(size, i), [sx, sy] = startSlot(size, i), dx = sx * S.W - e.x, dy = sy * S.H - e.y;
        const k = Math.min(1, (S.W * 0.2) / Math.hypot(dx, dy)), tx = e.x + dx * k, ty = e.y + dy * k;
        return <g key={i}>
          <defs><linearGradient id={`${uid}-tr${i}`} gradientUnits="userSpaceOnUse" x1={r1(tx)} y1={r1(ty)} x2={r1(e.x)} y2={r1(e.y)}>
            <stop offset="0" stopColor="#c8ff00" stopOpacity="0" /><stop offset="1" stopColor="#c8ff00" stopOpacity=".4" />
          </linearGradient></defs>
          <path d={`M${r1(tx)} ${r1(ty)}L${r1(e.x)} ${r1(e.y)}`} fill="none" stroke={`url(#${uid}-tr${i})`} strokeWidth={S.W < 500 ? 1.2 : 1.6} strokeLinecap="round" />
        </g>;
      })}
    </g>
  </>;
}

// Prism's guardrail ring (security-ring.svg): an outer and an inner hairline, short rails between them with a post
// every third rail, and the shield badge at 12 o'clock. Lime, no glow; the stone's halo stays the only glow.
function SecurityRing({ S, size, f }) {
  const R = S.ring * S.W, step = TAU / S.rails, span = step * 0.58;
  const arcD = (RR, a0, a1) => { const n = Math.max(2, Math.ceil(Math.abs(a1 - a0) / 0.03)); return path(Array.from({ length: n + 1 }, (_, i) => ringPt(S, RR, lerp(a0, a1, i / n)))); };
  const hair = (RR, op) => [1, -1].map((dir) => <path key={dir} data-arm="" pathLength="1" d={arcD(RR, 0, dir * Math.PI)} fill="none" stroke="#c8ff00" strokeOpacity={op} strokeDasharray="1 1" style={{ strokeDashoffset: r2(1 - f.ring) }} />);
  const [bx, by] = ringPt(S, R, 0);
  return <>
    {hair(R + S.gap, 0.30)}
    {hair(R - S.gap, 0.12)}
    {rails(size).map(({ i, th, post }) => {
      const v = railShown(S, th, f.ring), [x0, y0] = ringPt(S, R - S.gap, i * step), [x1, y1] = ringPt(S, R + S.gap, i * step);
      return <g key={i} className="dxe-rail" data-rail={r2(th)} style={railStyle(v)}>
        <path d={arcD(R, th - span / 2, th + span / 2)} fill="none" stroke="#c8ff00" strokeOpacity=".5" strokeWidth={S.W < 500 ? 1.8 : 2.2} strokeLinecap="round" />
        {post ? <line x1={r1(x0)} y1={r1(y0)} x2={r1(x1)} y2={r1(y1)} stroke="#c8ff00" strokeOpacity=".38" /> : null}
      </g>;
    })}
    <g transform={`translate(${r1(bx)} ${r1(by)})`}>
      <g className="dxe-badge" data-part="badge" style={badgeStyle(S, f.badge)}>
        <circle r="17" fill="#0f1a14" stroke="#c8ff00" strokeWidth="1.4" strokeOpacity=".85" />
        <path d="M0 -9 L7.5 -6.2 V0.6 C7.5 5 4.2 7.8 0 9.4 C-4.2 7.8 -7.5 5 -7.5 0.6 V-6.2 Z" fill="none" stroke="#c8ff00" strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M-3.2 0.2 L-0.8 2.7 L3.6 -2.1" fill="none" stroke="#c8ff00" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </g>
  </>;
}

export const DESCRIPTION = (n) => `${n} separate AI and business tools are drawn together on orbits around the Greatstone stone, inside one security ring with a shield.`;

function Stage({ size, uid }) {
  const S = STAGE[size], f = frameAt(size, 1), tools = toolsFor(size);
  return <figure className={`dxe-stage dxe-${size}`} role="group" aria-label={DESCRIPTION(tools.length)} data-size={size} style={{ aspectRatio: `${S.W} / ${S.H}` }}>
    <div className="dxe-spot" data-part="spot" aria-hidden="true" />
    <svg className="dxe-fx" viewBox={`0 0 ${S.W} ${S.H}`} aria-hidden="true" focusable="false"><OrbitLines S={S} size={size} uid={uid} /></svg>
    <svg className="dxe-ring" viewBox={`0 0 ${S.W} ${S.H}`} aria-hidden="true" focusable="false"><SecurityRing S={S} size={size} f={f} /></svg>
    <div className="dxe-socket" data-part="socket" style={{ opacity: f.socket }} aria-hidden="true" />
    {f.chips.map((c, i) => <div key={`s${i}`} className="dxe-silo" data-silo={i} style={siloStyle(c)} aria-hidden="true" />)}
    <div className="dxe-core" data-part="core" style={coreStyle(f)} aria-hidden="true">
      <div className="dxe-halo" />
      <img className="dxe-stone" src={STONE} alt="" width="600" height="600" decoding="async" />
      <div className="dxe-plinth" />
    </div>
    {f.chips.map((c, i) => <div key={`c${i}`} className={`dxe-chip${c.lit ? ' is-lit' : ''}`} data-chip={i} style={chipStyle(c)}>
      <img src={LOGOS + tools[i].file} alt={tools[i].name} style={tools[i].z ? { width: `${tools[i].z * 100}%`, height: `${tools[i].z * 100}%` } : undefined} draggable="false" />
    </div>)}
  </figure>;
}

// Draws one frame straight onto the stage, so the motion runs without re-rendering React 60 times a second.
function paint(stage, p) {
  const size = stage.dataset.size, S = STAGE[size], f = frameAt(size, p);
  stage.querySelectorAll('[data-chip]').forEach((el) => {
    const c = f.chips[el.dataset.chip];
    Object.assign(el.style, chipStyle(c));
    el.classList.toggle('is-lit', c.lit);
  });
  stage.querySelectorAll('[data-silo]').forEach((el) => Object.assign(el.style, siloStyle(f.chips[el.dataset.silo])));
  stage.querySelectorAll('[data-rail]').forEach((el) => Object.assign(el.style, railStyle(railShown(S, +el.dataset.rail, f.ring))));
  stage.querySelectorAll('[data-arm]').forEach((el) => { el.style.strokeDashoffset = String(r2(1 - f.ring)); });
  const set = (sel, style) => { const el = stage.querySelector(sel); if (el) Object.assign(el.style, style); };
  set('[data-part="core"]', coreStyle(f));
  set('[data-part="socket"]', { opacity: f.socket });
  set('[data-part="spot"]', { opacity: f.spot });
  set('[data-part="badge"]', badgeStyle(S, f.badge));
  set('[data-fx="orbits"]', { opacity: f.orbits });
  set('[data-fx="trails"]', { opacity: f.trails });
  set('[data-fx="meridian"]', { opacity: f.meridian });
}

export function DxHeroEcosystem({ still = false }) {
  const root = useRef(null);
  useBeforePaint(() => {
    const el = root.current;
    if (still || !el || typeof window === 'undefined' || !window.matchMedia) return undefined;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const stages = [...el.querySelectorAll('.dxe-stage')];
    stages.forEach((stage) => paint(stage, 0)); // before the first paint, so the end frame never flashes
    el.classList.add('is-playing');
    const HOLD = 400, RUN = 3000; // once per page load; the pull-in never loops
    let t0, raf;
    const done = () => { stages.forEach((stage) => paint(stage, 1)); el.classList.remove('is-playing'); };
    const tick = (now) => {
      t0 ??= now + HOLD;
      const p = clamp((now - t0) / RUN);
      stages.forEach((stage) => paint(stage, p));
      if (p < 1) raf = requestAnimationFrame(tick);
      else done();
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); done(); };
  }, [still]);
  return <div ref={root} className="dxe">
    <Stage size="desktop" uid="dxed" />
    <Stage size="mobile" uid="dxem" />
  </div>;
}

// --u is one stage pixel: the stage is a size container, so every part scales with its column.
// Desktop stage 660, stone 260, AI chips 60, business chips 52; phone stage 350 x 380 (never wider than the
// screen, overflow hidden), stone 140, chips 40.
export const css = `
.dxe{width:100%;max-width:660px;justify-self:end;margin-right:-30px}
.dxe-stage{--u:calc(100cqw / 660);position:relative;width:100%;margin:0;container-type:inline-size;isolation:isolate}
.dxe-stage.dxe-mobile{--u:calc(100cqw / 350);display:none;overflow:hidden}
.dxe-fx{position:absolute;inset:0;width:100%;height:100%;overflow:hidden;-webkit-mask-image:radial-gradient(closest-side,#000 70%,transparent);mask-image:radial-gradient(closest-side,#000 70%,transparent)}
.dxe-ring{position:absolute;inset:0;width:100%;height:100%;overflow:visible;z-index:5}
.dxe-rail,.dxe-badge{transform-box:fill-box;transform-origin:center}
@media(prefers-reduced-motion:no-preference){.dxe:not(.is-playing) .dxe-ring{animation:dxe-breathe 6s ease-in-out infinite}}
@keyframes dxe-breathe{50%{opacity:.7}}
.dxe-spot{position:absolute;left:50%;top:50%;width:120%;height:120%;transform:translate(-50%,-50%);pointer-events:none;background:radial-gradient(closest-side,rgba(27,80,57,.62),rgba(14,49,34,.32) 45%,transparent 75%)}
.dxe-socket{position:absolute;left:50%;top:50%;width:calc(var(--u) * 170);height:calc(var(--u) * 170);transform:translate(-50%,-50%);border-radius:50%;border:1px dashed rgba(255,255,255,.12);z-index:1}
.dxe-core{position:absolute;left:50%;top:50%;display:flex;flex-direction:column;align-items:center;z-index:20}
.dxe-halo{position:absolute;left:50%;top:44%;width:calc(var(--u) * 300);height:calc(var(--u) * 300);transform:translate(-50%,-50%);border-radius:50%;background:radial-gradient(closest-side,rgba(200,255,0,.20),rgba(200,255,0,.06) 45%,transparent 72%)}
.dxe-stone{position:relative;display:block;width:calc(var(--u) * 260);height:auto;margin:calc(var(--u) * -50) 0 calc(var(--u) * -64);filter:drop-shadow(0 0 22px rgba(200,255,0,.18)) drop-shadow(0 26px 30px rgba(0,0,0,.55))}
.dxe-plinth{position:relative;width:calc(var(--u) * 170);height:calc(var(--u) * 24);margin-top:2px;border-radius:50%;background:radial-gradient(closest-side,rgba(200,255,0,.30),rgba(200,255,0,.08) 55%,transparent);opacity:.9}
.dxe-silo{position:absolute;left:0;top:0;border:1px dashed rgba(255,255,255,.18);border-radius:22%;background:rgba(255,255,255,.02)}
.dxe-chip{position:absolute;left:0;top:0;display:grid;place-items:center;border-radius:50%;transform-origin:50% 50%;background:linear-gradient(160deg,#fff 0%,#f4f6f2 55%,#e6eae3 100%);box-shadow:inset 0 1px 0 #fff,inset 0 -2px 4px rgba(14,22,17,.08),0 0 0 1px rgba(255,255,255,.14),0 0 0 5px rgba(255,255,255,.035),0 18px 30px -14px rgba(0,0,0,.8)}
.dxe-chip.is-lit{box-shadow:inset 0 1px 0 #fff,inset 0 -2px 4px rgba(14,22,17,.08),0 0 0 1.5px rgba(200,255,0,.55),0 0 22px -4px rgba(200,255,0,.35),0 14px 28px -10px rgba(0,0,0,.75)}
.dxe-chip img{display:block;width:56%;height:56%;object-fit:contain;user-select:none}
.dxe.is-playing .dxe-silo,.dxe.is-playing .dxe-chip,.dxe.is-playing .dxe-core{will-change:transform,opacity}
.dxe-mobile .dxe-socket{width:calc(var(--u) * 104);height:calc(var(--u) * 104)}
.dxe-mobile .dxe-halo{width:calc(var(--u) * 180);height:calc(var(--u) * 180)}
.dxe-mobile .dxe-stone{width:calc(var(--u) * 140);margin:calc(var(--u) * -26) 0 calc(var(--u) * -34)}
.dxe-mobile .dxe-plinth{width:calc(var(--u) * 100);height:calc(var(--u) * 15)}
@media(max-width:1080px){.dxe{margin-right:0}}
@media(max-width:600px){.dxe{max-width:350px;justify-self:center;margin:0 auto}.dxe-desktop{display:none}.dxe-stage.dxe-mobile{display:block}}
`;
