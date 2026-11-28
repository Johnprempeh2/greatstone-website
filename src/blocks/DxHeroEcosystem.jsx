import { useEffect, useState } from 'react';

// The /consultancy hero, second round (GRE-6554, designs by Prism on GRE-6553): separate AI tools pulled together
// into one ecosystem under Greatstone. Two concepts for John to choose between: A "Orbit" (tools pulled into a ring
// around one core) and B "Foundation" (tools lock into one platform that stands on data, people and strategy).
// The markup IS the end state, so no-JS, print and reduced motion show the whole story. With motion allowed, one
// sequence plays once on load and never loops. Labels inside the drawings are Prism's draft labels, not approved copy.
// Tool logos are placeholders (hatched slot plus the tool name) until official files are approved; swap a slot for
// the official file, unchanged, and keep the name as visible text.
const LIME = 'var(--gs-accent, #c8ff00)';
const TEXT = 'var(--gs-text, #f5f5f5)';
const FAINT = 'var(--gs-text-faint, #9ca29b)';
const TILE = '#161b14';
const LOGO = '/assets/greatstone-logo-web.png'; // 800x160, the real logo, never redrawn or animated

export const TOOLS = ['Claude', 'ChatGPT', 'Gemini', 'Copilot', 'Perplexity', 'Midjourney'];
export const PLACEHOLDER_NOTE = 'Tool logos are placeholders until approved';

// Geometry from Prism's gen2.py. Mobile has its own layout: scaling the desktop one would drop labels under 11px.
export const ORBIT = {
  desktop: { W: 600, H: 600, c: [300, 290], core: 112, rx: 222, ry: 200, tw: 152, th: 50, fs: 14, s: 24, logo: 150, kfs: 10, noteY: 588, nfs: 10.5,
    scatter: [[18, 40, -7], [400, 8, 5], [452, 236, -4], [360, 470, 6], [40, 470, -5], [-10, 250, 4]] },
  mobile: { W: 350, H: 420, c: [175, 200], core: 74, rx: 112, ry: 152, tw: 118, th: 40, fs: 12, s: 18, logo: 100, kfs: 8, noteY: 412, nfs: 9.5,
    scatter: [[4, 10, -6], [220, 0, 5], [232, 170, -4], [214, 330, 6], [8, 326, -5], [-4, 168, 4]] },
};
export const FOUNDATION = {
  desktop: { W: 600, H: 580, cols: 3, tw: 178, th: 58, gap: 21, ty: 26, rowgap: 16, fs: 15, s: 26, inset: 12, barY: 190, layerY: 220, layerH: 72, lgap: 12, baseH: 150, logo: 180, noteY: 572, nfs: 10.5,
    scatter: [[10, 4, -8], [220, 60, 6], [414, 0, -5], [30, 150, 5], [250, 190, -7], [400, 120, 8]] },
  mobile: { W: 350, H: 522, cols: 2, tw: 158, th: 46, gap: 14, ty: 10, rowgap: 12, fs: 13, s: 20, inset: 10, barY: 180, layerY: 204, layerH: 60, lgap: 10, baseH: 126, logo: 130, noteY: 514, nfs: 9.5,
    scatter: [[0, 0, -7], [180, 30, 6], [20, 80, 5], [176, 112, -6], [4, 150, -4], [170, 170, 7]] },
};
const LAYERS = [['Shared data', 'One source of truth'], ['People and process', 'Who does what, and how']];

export const CONCEPTS = {
  a: { name: 'Orbit', title: 'Siloed AI tools pulled into one ecosystem around Greatstone',
    desc: 'Six AI tools, Claude, ChatGPT, Gemini, Copilot, Perplexity and Midjourney, start scattered in separate boxes. They are pulled into one ring around Greatstone and joined to it, forming one ecosystem.' },
  b: { name: 'Foundation', title: 'Siloed AI tools locked into one platform built on Greatstone',
    desc: 'Six AI tools, Claude, ChatGPT, Gemini, Copilot, Perplexity and Midjourney, start loose and scattered. They lock into one platform that stands on shared data, people and process, and Greatstone strategy and consultancy at the base.' },
};

const r1 = (n) => Math.round(n * 10) / 10;

// Placeholder logo slot: a hatched, dashed square. One grey copy (loose) and one lime copy (joined) cross-fade.
function Slot({ id, x, y, s, lit }) {
  const stroke = lit ? 'rgba(200,255,0,.55)' : 'rgba(255,255,255,.3)';
  const rx = r1(s * 0.26);
  const lines = [];
  for (let i = -Math.trunc(s); i < Math.trunc(s); i += 4) lines.push(<path key={i} d={`M${r1(x + i)} ${y + s}L${r1(x + i + s)} ${y}`} />);
  return <>
    <clipPath id={id}><rect x={x} y={y} width={s} height={s} rx={rx} /></clipPath>
    <g clipPath={`url(#${id})`} stroke={stroke} strokeWidth=".8" opacity=".7">{lines}</g>
    <rect x={x} y={y} width={s} height={s} rx={rx} fill="none" stroke={stroke} strokeDasharray="2.5 2" />
  </>;
}

// One tool tile, drawn at its end position. The scatter offset and tilt are CSS variables the motion starts from.
function Tile({ uid, i, x, y, w, h, name, fs, s, from }) {
  const cx = x + w / 2, cy = y + h / 2, pad = (h - s) / 2, rx = r1(h * 0.3);
  const [sx, sy, rot] = from;
  return <g className="dxe-tile" style={{ '--i': i, '--dx': `${r1(sx - x)}px`, '--dy': `${r1(sy - y)}px`, '--r': `${rot}deg`, transformOrigin: `${r1(cx)}px ${r1(cy)}px` }}>
    <g className="dxe-loose" aria-hidden="true">
      <rect x={x} y={y} width={w} height={h} rx={rx} fill="rgba(255,255,255,.035)" stroke="rgba(255,255,255,.24)" strokeDasharray="4 4" />
      <Slot id={`${uid}-${i}-0`} x={x + pad} y={y + pad} s={s} lit={false} />
    </g>
    <g className="dxe-lit">
      <rect x={x} y={y} width={w} height={h} rx={rx} fill={TILE} stroke="rgba(200,255,0,.6)" strokeWidth="1.25" />
      <Slot id={`${uid}-${i}-1`} x={x + pad} y={y + pad} s={s} lit />
    </g>
    <text x={r1(x + pad + s + 9)} y={r1(cy + fs * 0.36)} fontSize={fs} fontWeight="700" style={{ fill: TEXT }}>{name}</text>
  </g>;
}

function Frame({ uid, size, concept, W, H, children, noteY, nfs }) {
  const c = CONCEPTS[concept];
  return <svg className={`dxe-svg dxe-${size}`} viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-labelledby={`${uid}-t ${uid}-d`}>
    <title id={`${uid}-t`}>{c.title}</title>
    <desc id={`${uid}-d`}>{c.desc}</desc>
    {children}
    <text x={W / 2} y={noteY} textAnchor="middle" fontSize={nfs} fontWeight="600" style={{ fill: FAINT }}>{PLACEHOLDER_NOTE}</text>
  </svg>;
}

export function orbitSlots(L) {
  const [cx, cy] = L.c;
  return TOOLS.map((_, i) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / TOOLS.length;
    return { x: r1(cx + L.rx * Math.cos(a) - L.tw / 2), y: r1(cy + L.ry * Math.sin(a) - L.th / 2), a };
  });
}

function Orbit({ size, uid }) {
  const L = ORBIT[size];
  const [cx, cy] = L.c;
  const slots = orbitSlots(L);
  return <Frame uid={uid} size={size} concept="a" W={L.W} H={L.H} noteY={L.noteY} nfs={L.nfs}>
    <circle className="dxe-empty" cx={cx} cy={cy} r={L.core} fill="none" stroke="rgba(255,255,255,.07)" strokeDasharray="3 5" aria-hidden="true" />
    <ellipse className="dxe-ring" cx={cx} cy={cy} rx={L.rx} ry={L.ry} fill="none" stroke="rgba(200,255,0,.22)" />
    {slots.map(({ x, y, a }, i) => {
      const x1 = r1(cx + L.core * Math.cos(a)), y1 = r1(cy + L.core * Math.sin(a));
      return <g key={`s${i}`} style={{ '--i': i }}>
        <path className="dxe-draw" pathLength="1" d={`M${x1} ${y1}L${r1(x + L.tw / 2)} ${r1(y + L.th / 2)}`} style={{ stroke: LIME }} strokeWidth="1.5" />
        <circle className="dxe-dot" cx={x1} cy={y1} r="3" style={{ fill: LIME }} />
      </g>;
    })}
    <g className="dxe-core" style={{ transformOrigin: `${cx}px ${cy}px` }}>
      <circle cx={cx} cy={cy} r={L.core + 14} fill="rgba(200,255,0,.05)" />
      <circle cx={cx} cy={cy} r={L.core} fill={TILE} style={{ stroke: LIME }} strokeWidth="1.5" />
      <image href={LOGO} x={r1(cx - L.logo / 2)} y={r1(cy - L.logo / 10 - L.core * 0.12)} width={L.logo} height={L.logo / 5} />
      <text x={cx} y={r1(cy + L.core * 0.38)} textAnchor="middle" fontSize={L.kfs} fontWeight="800" letterSpacing={r1(L.kfs * 0.2)} style={{ fill: LIME }}>ONE ECOSYSTEM</text>
    </g>
    {slots.map(({ x, y }, i) => <Tile key={`t${i}`} uid={uid} i={i} x={x} y={y} w={L.tw} h={L.th} name={TOOLS[i]} fs={L.fs} s={L.s} from={L.scatter[i]} />)}
  </Frame>;
}

export function foundationGrid(L) {
  return TOOLS.map((_, i) => ({ x: L.inset + (i % L.cols) * (L.tw + L.gap), y: L.ty + Math.floor(i / L.cols) * (L.th + L.rowgap) }));
}

function Foundation({ size, uid }) {
  const L = FOUNDATION[size];
  const big = size === 'desktop';
  const grid = foundationGrid(L);
  const lastY = grid[grid.length - 1].y;
  const layers = LAYERS.map(([label, sub], k) => ({ y: L.layerY + k * (L.layerH + L.lgap), label, sub, k }));
  const baseY = L.layerY + LAYERS.length * (L.layerH + L.lgap);
  const top = L.ty - L.inset;
  const draw = { style: { stroke: LIME }, strokeWidth: 1.5, pathLength: 1 };
  return <Frame uid={uid} size={size} concept="b" W={L.W} H={L.H} noteY={L.noteY} nfs={L.nfs}>
    {/* empty outlines: where the base and layers will stand */}
    <g className="dxe-empty" aria-hidden="true" fill="none" stroke="rgba(255,255,255,.07)" strokeDasharray="3 5">
      {layers.map(({ y, k }) => <rect key={k} x="0" y={y} width={L.W} height={L.layerH} rx="16" />)}
      <rect x="0" y={baseY} width={L.W} height={L.baseH} rx="20" />
    </g>
    {/* the platform frame that holds the tool layer */}
    <rect className="dxe-frame" x="0" y={top} width={L.W} height={L.barY - top + 10} rx="22" fill="rgba(200,255,0,.04)" stroke="rgba(200,255,0,.25)" />
    {/* the bus: every column drops into one line, which runs down into the layers */}
    {grid.map(({ x, y }, i) => y === lastY
      ? <g key={`d${i}`}><path className="dxe-draw dxe-b1" d={`M${r1(x + L.tw / 2)} ${y + L.th}V${L.barY}`} {...draw} /><circle className="dxe-dot dxe-b2" cx={r1(x + L.tw / 2)} cy={L.barY} r="3" style={{ fill: LIME }} /></g>
      : <path key={`d${i}`} className="dxe-draw dxe-b1" d={`M${r1(x + L.tw / 2)} ${y + L.th}V${y + L.th + L.rowgap}`} {...draw} />)}
    <path className="dxe-draw dxe-b2" d={`M${r1(L.inset + L.tw / 2)} ${L.barY}H${r1(L.W - L.inset - L.tw / 2)}`} {...draw} />
    <path className="dxe-draw dxe-b3" d={`M${L.W / 2} ${L.barY}V${L.layerY}`} {...draw} />
    {grid.map(({ x, y }, i) => <Tile key={`t${i}`} uid={uid} i={i} x={x} y={y} w={L.tw} h={L.th} name={TOOLS[i]} fs={L.fs} s={L.s} from={L.scatter[i]} />)}
    {layers.map(({ y, label, sub, k }) => <g key={`l${k}`} className="dxe-rise" style={{ '--i': LAYERS.length - k }}>
      <rect x="0" y={y} width={L.W} height={L.layerH} rx="16" fill={TILE} stroke="rgba(255,255,255,.14)" />
      <text x={big ? 24 : 16} y={r1(y + L.layerH / 2 + 5.5)} fontSize={big ? 16 : 14} fontWeight="800" style={{ fill: TEXT }}>{label}</text>
      <text x={L.W - (big ? 24 : 16)} y={r1(y + L.layerH / 2 + 4.5)} textAnchor="end" fontSize={big ? 12.5 : 11} fontWeight="600" style={{ fill: FAINT }}>{sub}</text>
    </g>)}
    <g className="dxe-rise" style={{ '--i': 0 }}>
      <rect x="0" y={baseY} width={L.W} height={L.baseH} rx="20" fill="#16200f" style={{ stroke: LIME }} strokeWidth="1.5" />
      <image href={LOGO} x={L.W / 2 - L.logo / 2} y={r1(baseY + L.baseH * 0.26)} width={L.logo} height={L.logo / 5} />
      <text x={L.W / 2} y={r1(baseY + L.baseH * 0.74)} textAnchor="middle" fontSize={big ? 11 : 9.5} fontWeight="800" letterSpacing={big ? 2.2 : 1.8} style={{ fill: LIME }}>STRATEGY AND CONSULTANCY</text>
    </g>
  </Frame>;
}

const DRAW = { a: Orbit, b: Foundation };

export function EcosystemIllustration({ concept = 'a', still = false }) {
  const [play, setPlay] = useState(false);
  useEffect(() => {
    if (still || typeof window === 'undefined' || !window.matchMedia) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    setPlay(true); // once per page load; the sequence never loops
  }, [still]);
  const Draw = DRAW[concept] || Orbit;
  return <div className={`dxe dxe-${concept}${play ? ' is-play' : ''}`}>
    <Draw size="desktop" uid={`dxe${concept}d`} />
    <Draw size="mobile" uid={`dxe${concept}m`} />
  </div>;
}

// Preview only (GRE-6554): `?hero=a`, `?hero=b` or `?hero=compare` picks the option, and the switch shows only
// when that query is in the address, so the page without it is unchanged. Remove once John has picked one.
export const HERO_OPTIONS = [['a', 'A · Orbit'], ['b', 'B · Foundation'], ['compare', 'Side by side']];
export function readHeroOption(search) {
  const value = new URLSearchParams(search || '').get('hero');
  return HERO_OPTIONS.some(([key]) => key === value) ? value : null;
}

export function DxHeroEcosystem({ still = false }) {
  const [option, setOption] = useState(null);
  useEffect(() => { if (!still && typeof window !== 'undefined') setOption(readHeroOption(window.location.search)); }, [still]);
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

// Timings from Prism's note. A (about 2.6s): core 400ms, tiles travel 700ms (stagger 80), borders 1300ms, spokes
// 1500ms, ring 2100ms. B (about 2.8s): base 300ms then layers (stagger 120), tiles drop 900ms (stagger 70),
// borders and frame 1600ms, bus 1900 to 2600ms. Every animation runs from the start look to the end state markup.
export const css = `
.dxe{width:100%;max-width:600px;justify-self:end}
.dxe-svg{display:block;width:100%;height:auto;overflow:visible;font-family:inherit}
.dxe-svg text{font-family:inherit}
.dxe-mobile{display:none}
.dxe-empty,.dxe-loose{opacity:0}
.dxe-draw{fill:none;stroke-dasharray:1 1;stroke-dashoffset:0}
.dxe.is-play .dxe-empty{animation:dxe-out 500ms var(--gs-ease) 400ms both}
.dxe.is-play .dxe-loose{animation:dxe-out 300ms var(--gs-ease) var(--lit, 1300ms) both}
.dxe.is-play .dxe-lit{animation:dxe-in 300ms var(--gs-ease) var(--lit, 1300ms) both}
.dxe.is-play .dxe-tile{animation:dxe-travel 800ms var(--gs-ease-inout) calc(700ms + var(--i) * 80ms) both}
.dxe-a.is-play .dxe-core{animation:dxe-core 500ms var(--gs-ease) 400ms both}
.dxe-a.is-play .dxe-draw{animation:dxe-draw 600ms var(--gs-ease) 1500ms both}
.dxe-a.is-play .dxe-dot{animation:dxe-in 200ms var(--gs-ease) 1500ms both}
.dxe-a.is-play .dxe-ring{animation:dxe-in 400ms var(--gs-ease) 2100ms both}
.dxe-b{--lit:1600ms}
.dxe-b.is-play .dxe-empty{animation-delay:900ms}
.dxe-b.is-play .dxe-rise{animation:dxe-rise 500ms var(--gs-ease) calc(300ms + var(--i) * 120ms) both}
.dxe-b.is-play .dxe-tile{animation-duration:700ms;animation-delay:calc(900ms + var(--i) * 70ms)}
.dxe-b.is-play .dxe-frame{animation:dxe-in 300ms var(--gs-ease) 1600ms both}
.dxe-b.is-play .dxe-b1{animation:dxe-draw 250ms var(--gs-ease) 1900ms both}
.dxe-b.is-play .dxe-b2{animation:dxe-draw 250ms var(--gs-ease) 2150ms both}
.dxe-b.is-play .dxe-dot.dxe-b2{animation-name:dxe-in}
.dxe-b.is-play .dxe-b3{animation:dxe-draw 200ms var(--gs-ease) 2400ms both}
@keyframes dxe-in{from{opacity:0}to{opacity:1}}
@keyframes dxe-out{from{opacity:1}to{opacity:0}}
@keyframes dxe-core{from{opacity:0;transform:scale(.92)}to{opacity:1;transform:none}}
@keyframes dxe-rise{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:none}}
@keyframes dxe-travel{from{transform:translate(var(--dx),var(--dy)) rotate(var(--r))}to{transform:none}}
@keyframes dxe-draw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}
@media(prefers-reduced-motion:reduce){.dxe.is-play *{animation:none!important}}
.dxe-compare{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:clamp(32px,4vw,64px);align-items:start}
.dxe-compare figure{margin:0;display:grid;gap:20px}
.dxe-compare .dxe{justify-self:stretch;max-width:none}
.dxe-switch{position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:50;display:flex;align-items:center;gap:4px;padding:5px;border-radius:100px;background:rgba(18,18,18,.92);border:1px solid var(--gs-border-strong, rgba(255,255,255,.2));box-shadow:0 10px 30px rgba(0,0,0,.45);font-size:.8125rem;font-weight:700;white-space:nowrap}
.dxe-switch span{padding:0 10px;color:var(--gs-text-faint, #9ca29b);font-size:.6875rem;letter-spacing:.14em;text-transform:uppercase}
.dxe-switch a{padding:9px 14px;border-radius:100px;color:var(--gs-text, #f5f5f5);text-decoration:none}
.dxe-switch a[aria-current]{background:var(--gs-accent, #c8ff00);color:#111}
.dxe-switch a:focus-visible{outline:2px solid var(--gs-accent, #c8ff00);outline-offset:2px}
@media(max-width:900px){.dxe-compare{grid-template-columns:minmax(0,1fr)}}
@media(max-width:600px){.dxe{max-width:none;justify-self:stretch}.dxe-desktop{display:none}.dxe-mobile{display:block}.dxe-switch span{display:none}.dxe-switch a{padding:9px 11px}}
`;
