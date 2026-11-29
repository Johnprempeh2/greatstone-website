import { useEffect, useLayoutEffect, useRef } from 'react';

const useBeforePaint = typeof window === 'undefined' ? useEffect : useLayoutEffect;

// The /consultancy hero: "Gravity" (GRE-6556, design by Prism on GRE-6555), back by John's choice over the shield
// orbit (GRE-6587, 28 Nov 23:58: "I prefer the gravity option"). Separate AI and business tools are pulled in, in
// straight lines, and settle on two tilted orbits around the Greatstone stone: one ecosystem. Nothing spins (John,
// 29 Nov 12:29: "I prefer the pull in ... pull into that shape, the ring shape"; GRE-6635).
// The markup IS the end frame, so no-JS, print and reduced motion show the whole story. With motion allowed, the
// logos float for a moment, then the 2.6s pull-in plays once on load and never loops. On a desktop with a mouse only,
// each logo is pushed away from the pointer as if it bends the gravity, and springs back when the pointer leaves (John,
// 29 Nov 12:49). "One ecosystem" is Prism's draft label, not approved copy.
// Logos are the brands' official files, byte for byte (sources: docs/dx-hero-logo-sources.md). Each sits on a light
// chip; a logo is never recoloured, filtered, rotated or faded below 0.78. No Greatstone wordmark in the hero (John, 28 Nov).
const LOGOS = '/assets/dx-hero/logos/';
// The stone: the same mark as the GSAM sidebar's top icon (John, 29 Nov 12:49), rendered as cut emerald glass like
// John's close-up (29 Nov 13:18): thick round rim, deep dark grooves, inner bevel, faceted crown, bright edge light.
// A 2x WebP render of the favicon polygons (scripts/render-dx-stone.mjs) with a transparent background. No wordmark.
const STONE = '/assets/dx-hero/greatstone-stone.webp';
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

export const DESCRIPTION = 'Twelve separate AI and business tools, including Claude, ChatGPT, Gemini, Microsoft Copilot, Perplexity, Midjourney, Microsoft Teams and Excel, are pulled inwards and settle on two rings around the Greatstone stone: one ecosystem.';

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
// The magnetic pull (GRE-6567): starts gently, gathers speed as the stone draws it in, then settles with no overshoot.
export const pull = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : 1 - (1 - t) ** 3 * (1 + 3 * t));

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
export function endPoint(size, i) { return endA(STAGE[size], TOOLS[i], i); }
// Each logo starts from a scatter spot on its own side of the stone, so the straight pull lines do not cross
// (GRE-6567). Start from the matching that keeps every logo closest to its own direction, then, while two lines
// cross, swap their starts: each swap makes the lines shorter in total, so it always ends with no crossings.
const startCache = {};
const crosses = ([ax, ay, bx, by], [cx, cy, dx, dy]) => {
  const side = (px, py, qx, qy, rx, ry) => Math.sign((qx - px) * (ry - py) - (qy - py) * (rx - px));
  return side(ax, ay, bx, by, cx, cy) * side(ax, ay, bx, by, dx, dy) < 0 && side(cx, cy, dx, dy, ax, ay) * side(cx, cy, dx, dy, bx, by) < 0;
};
export function startSlot(size, i) {
  if (!startCache[size]) {
    const S = STAGE[size], [cx, cy] = centre(S), sc = SCATTER[size];
    const turn = (x, y) => Math.atan2(y - cy, x - cx);
    const ends = TOOLS.map((_, k) => endPoint(size, k)), from = (k) => [sc[k][0] * S.W, sc[k][1] * S.H];
    const slot = ends.map(() => -1), free = sc.map((_, k) => k);
    ends.map((e, k) => k).sort((a, b) => turn(ends[a].x, ends[a].y) - turn(ends[b].x, ends[b].y)).forEach((k) => {
      const miss = (j) => { const d = turn(...from(j)) - turn(ends[k].x, ends[k].y); return Math.abs(Math.atan2(Math.sin(d), Math.cos(d))); };
      const j = free.reduce((a, b) => (miss(b) < miss(a) ? b : a));
      slot[k] = j; free.splice(free.indexOf(j), 1);
    });
    const line = (k) => [...from(slot[k]), ends[k].x, ends[k].y];
    for (let swapped = true, guard = 0; swapped && guard < 500; guard++) {
      swapped = false;
      for (let a = 0; a < ends.length; a++) for (let b = a + 1; b < ends.length; b++) {
        if (crosses(line(a), line(b))) { [slot[a], slot[b]] = [slot[b], slot[a]]; swapped = true; }
      }
    }
    startCache[size] = slot;
  }
  return SCATTER[size][startCache[size][i]];
}

// The float before the pull: each logo drifts slowly on its own small loop, in stage pixels, at time t seconds.
export const FLOAT = 1300;
export function drift(size, i, t) {
  if (t == null) return [0, 0];
  const A = STAGE[size].small ? 7 : 11, w1 = 1.5 + (i % 3) * 0.3, w2 = 1.2 + (i % 4) * 0.25, ph = i * 1.7;
  return [A * Math.sin(t * w1 + ph), A * 0.8 * Math.cos(t * w2 + ph * 1.3)];
}

// Where every moving part is at progress p (0 start frame, 1 end frame), with the float at time (seconds) if given.
// Only transform and opacity change.
export function frameAt(size, p, time) {
  const S = STAGE[size];
  const chips = TOOLS.map((t, i) => {
    const s = chipSize(S.small, t), e = endPoint(size, i), [sx, sy, rot] = startSlot(size, i);
    const [fx, fy] = drift(size, i, time), x0 = sx * S.W + fx, y0 = sy * S.H + fy;
    // pulled in: a straight line from the logo's own side to its place on the ring, no sweep around the centre
    const lt = pull(clamp((p - 0.04 - i * 0.015) / 0.76));
    const [x, y] = lt >= 1 ? [e.x, e.y] : [lerp(x0, e.x, lt), lerp(y0, e.y, lt)];
    const sc = lerp(1, e.sc, lt), op = lerp(0.92, e.op, lt);
    const front = lt <= 0.5 || e.z >= 0;
    return { x, y, s, sc, op, zIndex: front ? 30 : 10, lit: lt > 0.97, silo: { x: x0, y: y0, rot, op: clamp(1 - p * 2.4) } };
  });
  const co = ease(clamp((p - 0.45) / 0.5));
  return {
    chips, core: { op: co, sc: lerp(0.9, 1, co) }, label: clamp((p - 0.85) / 0.15), socket: clamp(1 - p * 1.6),
    spot: lerp(0.35, 1, ease(clamp(p / 0.9))), rings: clamp((p - 0.35) / 0.5),
    trails: r1(Math.sin(Math.PI * clamp((p - 0.06) / 0.8)) * 100) / 100,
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
function GravityLines({ S, size, uid }) {
  const arc = (R, a0, a1, n) => path(Array.from({ length: n + 1 }, (_, i) => ringPoint(S, R, lerp(a0, a1, i / n))));
  return <>
    <g data-fx="rings">
      {[0.325, 0.46].map((k) => [[Math.PI, 2 * Math.PI, 0.10], [0, Math.PI, 0.26]].map(([a0, a1, op]) => <path key={`${k}-${a0}`} d={arc(k * S.W, a0, a1, 60)} fill="none" stroke="#c8ff00" strokeOpacity={op} />))}
      {[1, 2, 3, 4, 5].map((k) => <path key={`w${k}`} d={arc(S.W * (0.08 + k * 0.085), 0, Math.PI * 2, 72)} fill="none" stroke="#fff" strokeOpacity={r1((0.065 - k * 0.006) * 1000) / 1000} />)}
    </g>
    {/* pull lines: faint straight streaks from each logo's place back towards where it came from. They show only
        while the logos are drawn in, so the end frame has none. */}
    <g data-fx="trails" style={{ opacity: 0 }}>
      {TOOLS.map((_, i) => {
        const e = endPoint(size, i), [sx, sy] = startSlot(size, i), dx = sx * S.W - e.x, dy = sy * S.H - e.y;
        const k = Math.min(1, (S.W * 0.2) / Math.hypot(dx, dy)), tx = e.x + dx * k, ty = e.y + dy * k;
        return <g key={i}>
          <defs><linearGradient id={`${uid}-tr${i}`} gradientUnits="userSpaceOnUse" x1={r1(tx)} y1={r1(ty)} x2={r1(e.x)} y2={r1(e.y)}>
            <stop offset="0" stopColor="#c8ff00" stopOpacity="0" /><stop offset="1" stopColor="#c8ff00" stopOpacity=".4" />
          </linearGradient></defs>
          <path d={`M${r1(tx)} ${r1(ty)}L${r1(e.x)} ${r1(e.y)}`} fill="none" stroke={`url(#${uid}-tr${i})`} strokeWidth={S.small ? 1.2 : 1.6} strokeLinecap="round" />
        </g>;
      })}
    </g>
  </>;
}

function Stage({ size, uid }) {
  const S = STAGE[size], [, cy] = centre(S), f = frameAt(size, 1);
  const lockupTop = S.small ? S.H * 0.8 : S.H * 0.87;
  return <figure className={`dxe-stage dxe-${size}`} role="img" aria-label={DESCRIPTION} data-size={size} style={{ aspectRatio: `${S.W} / ${S.H}` }}>
    <div className="dxe-spot" data-part="spot" style={{ top: px(cy) }} aria-hidden="true" />
    <svg className="dxe-fx" viewBox={`0 0 ${S.W} ${S.H}`} aria-hidden="true" focusable="false">
      <GravityLines S={S} size={size} uid={uid} />
    </svg>
    <div className="dxe-socket" data-part="socket" style={{ top: px(cy), opacity: f.socket }} aria-hidden="true" />
    {f.chips.map((c, i) => <div key={`s${i}`} className="dxe-silo" data-silo={i} style={siloStyle(c)} aria-hidden="true" />)}
    <div className="dxe-core" data-part="core" style={coreStyle(f, cy)} aria-hidden="true">
      <div className="dxe-halo" />
      <img className="dxe-stone" src={STONE} alt="" width="312" height="448" decoding="async" />
      <div className="dxe-plinth" />
    </div>
    <div className="dxe-lockup" style={{ top: px(lockupTop) }} aria-hidden="true">
      <div className="dxe-label" data-part="label">{LABEL}</div>
    </div>
    {f.chips.map((c, i) => <div key={`c${i}`} className={`dxe-chip${c.lit ? ' is-lit' : ''}`} data-chip={i} style={chipStyle(c)} aria-hidden="true">
      <img src={LOGOS + TOOLS[i].file} alt="" style={TOOLS[i].z ? { width: `${TOOLS[i].z * 100}%`, height: `${TOOLS[i].z * 100}%` } : undefined} draggable="false" />
    </div>)}
  </figure>;
}

export const POINTER = '(hover: hover) and (pointer: fine)';

// The mouse bends the gravity (GRE-6635): a logo is pushed straight away from the pointer, most when the pointer is on
// it and fading to nothing by REACH stage pixels away. Returns the push in stage pixels for a pointer (dx, dy) from the logo.
export const REACH = { desktop: 190, mobile: 110 };
export function repel(size, dx, dy) {
  const d = Math.hypot(dx, dy), R = REACH[size], max = STAGE[size].small ? 16 : 28;
  if (d >= R) return [0, 0];
  const k = (max * (1 - d / R) ** 2) / Math.max(d, 1);
  return [-dx * k, -dy * k];
}

// Desktop and mouse only, never on touch or with reduced motion. Each logo springs towards its push, so it eases away
// and springs back when the pointer leaves. The ring, the socket and the stone also shift a few pixels (--mx, --my).
const base = new WeakMap(); // the logos' places in the last painted frame, per stage
function followPointer(el, stages) {
  if (!window.matchMedia(POINTER).matches) return () => {};
  const area = el.closest('section') || el;
  let ptr = null, raf = 0, last = 0, mx = 0, my = 0;
  const state = stages.map((stage) => ({ stage, chips: [...stage.querySelectorAll('[data-chip]')].map((node) => ({ node, x: 0, y: 0, vx: 0, vy: 0 })) }));
  const step = (now) => {
    const dt = Math.min(now - (last || now), 50) / 1000;
    last = now;
    let busy = !!ptr;
    const tx = ptr ? ptr.nx : 0, ty = ptr ? ptr.ny : 0, k = 1 - Math.exp(-dt / 0.16);
    mx += (tx - mx) * k; my += (ty - my) * k;
    if (Math.abs(tx - mx) + Math.abs(ty - my) > 0.002) busy = true;
    state.forEach(({ stage, chips }) => {
      stage.style.setProperty('--mx', mx.toFixed(3)); stage.style.setProperty('--my', my.toFixed(3));
      const { size } = stage.dataset, r = stage.getBoundingClientRect(), places = base.get(stage);
      const S = STAGE[size], sx = ptr && r.width ? ((ptr.x - r.left) / r.width) * S.W : 0, sy = ptr && r.width ? ((ptr.y - r.top) / r.width) * S.W : 0;
      chips.forEach((c, i) => {
        const [gx, gy] = ptr && places ? repel(size, sx - places[i].x, sy - places[i].y) : [0, 0];
        // a soft spring with a little bounce: stiffness 90, damping 13
        c.vx += ((gx - c.x) * 90 - c.vx * 13) * dt; c.vy += ((gy - c.y) * 90 - c.vy * 13) * dt;
        c.x += c.vx * dt; c.y += c.vy * dt;
        if (Math.abs(gx - c.x) + Math.abs(gy - c.y) + Math.abs(c.vx) + Math.abs(c.vy) > 0.05) busy = true;
        c.node.style.translate = `${px(c.x)} ${px(c.y)}`;
      });
    });
    raf = busy ? requestAnimationFrame(step) : 0;
    if (!raf) last = 0;
  };
  const wake = () => { if (!raf) raf = requestAnimationFrame(step); };
  const move = (e) => {
    if (e.pointerType !== 'mouse') return;
    const r = el.getBoundingClientRect();
    ptr = { x: e.clientX, y: e.clientY, nx: clamp((e.clientX - r.left) / r.width) * 2 - 1, ny: clamp((e.clientY - r.top) / r.height) * 2 - 1 };
    wake();
  };
  const leave = () => { ptr = null; wake(); };
  area.addEventListener('pointermove', move);
  area.addEventListener('pointerleave', leave);
  return () => {
    cancelAnimationFrame(raf); area.removeEventListener('pointermove', move); area.removeEventListener('pointerleave', leave);
    state.forEach(({ chips }) => chips.forEach((c) => { c.node.style.translate = ''; }));
  };
}

// Draws one frame straight onto the stage, so the motion runs without re-rendering React 60 times a second.
function paint(stage, p, t) {
  const { size } = stage.dataset, f = frameAt(size, p, t), [, cy] = centre(STAGE[size]);
  base.set(stage, f.chips);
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
}

export function DxHeroEcosystem({ still = false }) {
  const root = useRef(null);
  useBeforePaint(() => {
    const el = root.current;
    if (still || !el || typeof window === 'undefined' || !window.matchMedia) return undefined;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const stages = [...el.querySelectorAll('.dxe-stage')];
    stages.forEach((stage) => paint(stage, 0, 0)); // before the first paint, so the end frame never flashes
    const RUN = 2600; // the logos float for FLOAT ms, then the pull-in plays once per page load; it never loops
    let t0, raf;
    const tick = (now) => {
      t0 ??= now;
      const p = clamp((now - t0 - FLOAT) / RUN);
      stages.forEach((stage) => paint(stage, p, (now - t0) / 1000));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const unfollow = followPointer(el, stages);
    return () => { cancelAnimationFrame(raf); unfollow(); stages.forEach((stage) => paint(stage, 1)); };
  }, [still]);
  return <div ref={root} className="dxe dxe-a">
    <Stage size="desktop" uid="dxead" />
    <Stage size="mobile" uid="dxeam" />
  </div>;
}

// --u is one stage pixel: the stage is a size container, so every part scales with its column.
// Sizes from Prism's handoff: desktop stage 660, stone 300, AI chips 68, business chips 58;
// phone stage 350 x 440, stone 170, chips 44 and 38.
export const css = `
.dxe{width:100%;max-width:660px;justify-self:end;margin-right:-30px}
.dxe-stage{--u:calc(100cqw / 660);position:relative;width:100%;margin:0;container-type:inline-size;isolation:isolate}
.dxe-stage.dxe-mobile{--u:calc(100cqw / 350);display:none}
.dxe-fx{position:absolute;inset:0;width:100%;height:100%;overflow:hidden;-webkit-mask-image:radial-gradient(closest-side,#000 70%,transparent);mask-image:radial-gradient(closest-side,#000 70%,transparent)}
.dxe-spot{position:absolute;left:50%;width:120%;height:120%;transform:translate(-50%,-50%);pointer-events:none;background:radial-gradient(closest-side,rgba(27,80,57,.62),rgba(14,49,34,.32) 45%,transparent 75%)}
.dxe-socket{position:absolute;left:50%;width:calc(var(--u) * 190);height:calc(var(--u) * 190);transform:translate(-50%,-50%);border-radius:50%;border:1px dashed rgba(255,255,255,.12);z-index:1}
.dxe-core{position:absolute;left:50%;display:flex;flex-direction:column;align-items:center;z-index:20}
.dxe-halo{position:absolute;left:50%;top:44%;width:calc(var(--u) * 340);height:calc(var(--u) * 340);transform:translate(-50%,-50%);border-radius:50%;background:radial-gradient(closest-side,rgba(200,255,0,.20),rgba(200,255,0,.06) 45%,transparent 72%)}
.dxe-stone{position:relative;display:block;width:calc(var(--u) * 132);height:auto;margin-top:calc(var(--u) * 10);filter:drop-shadow(0 0 22px rgba(120,230,90,.22)) drop-shadow(0 22px 26px rgba(0,0,0,.55))}
.dxe-plinth{position:relative;width:calc(var(--u) * 200);height:calc(var(--u) * 28);margin-top:2px;border-radius:50%;background:radial-gradient(closest-side,rgba(200,255,0,.32),rgba(200,255,0,.08) 55%,transparent);opacity:.9}
.dxe-lockup{position:absolute;left:50%;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;z-index:25}
.dxe-label{font-size:calc(var(--u) * 10);font-weight:800;letter-spacing:.32em;color:var(--gs-accent, #c8ff00);text-transform:uppercase;white-space:nowrap}
.dxe-silo{position:absolute;left:0;top:0;border:1px dashed rgba(255,255,255,.18);border-radius:22%;background:rgba(255,255,255,.02)}
.dxe-chip{position:absolute;left:0;top:0;display:grid;place-items:center;border-radius:50%;transform-origin:50% 50%;background:linear-gradient(160deg,#fff 0%,#f4f6f2 55%,#e6eae3 100%);box-shadow:inset 0 1px 0 #fff,inset 0 -2px 4px rgba(14,22,17,.08),0 0 0 1px rgba(255,255,255,.14),0 0 0 5px rgba(255,255,255,.035),0 18px 30px -14px rgba(0,0,0,.8)}
.dxe-chip.is-lit{box-shadow:inset 0 1px 0 #fff,inset 0 -2px 4px rgba(14,22,17,.08),0 0 0 1.5px rgba(200,255,0,.55),0 0 22px -4px rgba(200,255,0,.35),0 14px 28px -10px rgba(0,0,0,.75)}
.dxe-chip img{display:block;width:56%;height:56%;object-fit:contain;user-select:none}
.dxe-fx,.dxe-socket{translate:calc(var(--u) * var(--mx, 0) * -5) calc(var(--u) * var(--my, 0) * -4)}
.dxe-spot{translate:calc(var(--u) * var(--mx, 0) * 14) calc(var(--u) * var(--my, 0) * 10)}
.dxe-core{translate:calc(var(--u) * var(--mx, 0) * 5) calc(var(--u) * var(--my, 0) * 4)}
.dxe-stone{transform:perspective(calc(var(--u) * 1100)) rotateY(calc(var(--mx, 0) * 7deg)) rotateX(calc(var(--my, 0) * -6deg))}
.dxe-silo,.dxe-chip{will-change:transform,opacity}
.dxe-mobile .dxe-socket{width:calc(var(--u) * 120);height:calc(var(--u) * 120)}
.dxe-mobile .dxe-halo{width:calc(var(--u) * 220);height:calc(var(--u) * 220)}
.dxe-mobile .dxe-stone{width:calc(var(--u) * 76);margin-top:calc(var(--u) * 6)}
.dxe-mobile .dxe-plinth{width:calc(var(--u) * 130);height:calc(var(--u) * 18)}
.dxe-mobile .dxe-label{font-size:calc(var(--u) * 8)}
@media(max-width:1080px){.dxe{margin-right:0}}
@media(prefers-reduced-motion:reduce){.dxe-fx,.dxe-socket,.dxe-spot,.dxe-core,.dxe-chip{translate:none}.dxe-stone{transform:none}}
@media(max-width:600px){.dxe{max-width:none;justify-self:stretch}.dxe-desktop{display:none}.dxe-stage.dxe-mobile{display:block}}
`;
