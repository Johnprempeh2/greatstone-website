import { useEffect, useState } from 'react';

// The /consultancy hero illustration (GRE-6539, design by Prism on GRE-6538): separate AI tools in their own
// boxes, one business goal, then the work that serves that goal joined into one lime path. The markup IS the end
// state, so no-JS, print and reduced motion all show the full story. With motion allowed, one sequence plays once
// on load (about 3.3s): goal, picked tiles, tiles settle onto the path, connectors draw, legend. Labels are Prism's
// draft labels, not approved copy.
const LIME = 'var(--gs-accent, #c8ff00)';
const INK = '#0e1611';
const TEXT = 'var(--gs-text, #f5f5f5)';
const MUTED = 'var(--gs-text-muted, #c4c8c1)';
const FAINT = 'var(--gs-text-faint, #9ca29b)';

const GLYPH = {
  PEOPLE: <><circle cx="9" cy="8" r="3.25" /><path d="M3.5 19.5v-1A4.5 4.5 0 0 1 8 14h2a4.5 4.5 0 0 1 4.5 4.5v1" /><path d="M15.5 4.9a3.25 3.25 0 0 1 0 6.2" /><path d="M17.5 14.2a4.5 4.5 0 0 1 3 4.3v1" /></>,
  DATA: <><ellipse cx="12" cy="5.5" rx="7.5" ry="2.75" /><path d="M4.5 5.5v13c0 1.5 3.4 2.75 7.5 2.75s7.5-1.25 7.5-2.75v-13" /><path d="M4.5 12c0 1.5 3.4 2.75 7.5 2.75s7.5-1.25 7.5-2.75" /></>,
  DECISION: <><path d="M12 2.8 21.2 12 12 21.2 2.8 12z" /><path d="m8.6 12 2.3 2.3 4.5-4.6" /></>,
  TOOL: <><rect x="3" y="4" width="18" height="16" rx="2.5" /><path d="M3 9h18" /><path d="M6.5 6.5h.01M9.5 6.5h.01" /></>,
  GOAL: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1.25" /></>,
};

const PATH = [['PEOPLE', 'Support team'], ['DATA', 'Customer history'], ['TOOL', 'AI drafts the reply'], ['DECISION', 'A person approves'], ['TOOL', 'Help desk sends it']];
const OFF = [['TOOL', 'Image maker'], ['TOOL', 'Slide writer'], ['TOOL', 'Note taker'], ['DATA', 'Spreadsheet'], ['TOOL', 'Social posts']];
const GOAL = 'Faster customer response';

// Geometry from Prism's gen.py. Mobile has its own layout: scaling the desktop one would drop labels under 11px.
export const LAYOUT = {
  desktop: { W: 600, H: 650, nw: 270, nh: 66, nx: 165, ny: [18, 112, 206, 300, 394], jitter: [[-22, 6], [18, -4], [-12, 8], [22, -6], [-18, 4]], goal: [100, 500, 400, 80], gfs: 21, off: [[470, 30, 130, 58], [0, 128, 130, 58], [470, 222, 130, 58], [0, 318, 130, 58], [470, 410, 130, 58]], lfs: 15, ofs: 13, legendY: 622, pad: 18 },
  mobile: { W: 350, H: 680, nw: 212, nh: 66, nx: 0, ny: [0, 94, 188, 282, 376], jitter: [[4, 4], [12, -3], [2, 5], [10, -4], [6, 3]], goal: [0, 480, 350, 80], gfs: 18, off: [[230, 8, 120, 56], [230, 100, 120, 56], [230, 192, 120, 56], [230, 284, 120, 56], [230, 376, 120, 56]], lfs: 14.5, ofs: 12, legendY: 600, pad: 14 },
};

export const ALT_TITLE = 'From AI one task at a time to one joined-up workflow';
export const ALT_DESC = `Separate AI tools each sit in their own box. Greatstone takes one business goal, ${GOAL.toLowerCase()}, and connects the support team, customer history, an AI that drafts the reply, a person who approves it and the help desk into one path to that goal. Tools that do not serve the goal stay outside the path, in grey.`;

function Glyph({ kind, x, y, size, color }) {
  return <g transform={`translate(${x} ${y}) scale(${size / 24})`} fill="none" style={{ stroke: color }} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">{GLYPH[kind]}</g>;
}

function Illustration({ size }) {
  const L = LAYOUT[size];
  const cx = L.nx + L.nw / 2;
  const [gx, gy, gw, gh] = L.goal;
  const ly = L.legendY;
  const lx = size === 'desktop' ? 200 : 0;
  const lyy = size === 'desktop' ? ly : ly + 28;
  const t = `dxh-${size}-t`, d = `dxh-${size}-d`;
  return <svg className={`dxh-svg dxh-${size}`} viewBox={`0 0 ${L.W} ${L.H}`} width={L.W} height={L.H} role="img" aria-labelledby={`${t} ${d}`}>
    <title id={t}>{ALT_TITLE}</title>
    <desc id={d}>{ALT_DESC}</desc>

    {/* connectors, behind the tiles */}
    {L.ny.map((y, i) => {
      const y1 = y + L.nh;
      const y2 = i + 1 < L.ny.length ? L.ny[i + 1] : gy;
      return <g key={`c${i}`} className="dxh-link" style={{ '--i': i }}>
        <line className="dxh-draw" pathLength="1" x1={cx} y1={y1} x2={cx} y2={y2 - 3} style={{ stroke: LIME }} strokeWidth="2" strokeLinecap="round" />
        <circle className="dxh-dot-start" cx={cx} cy={y1} r="3" style={{ fill: LIME }} />
        <path className="dxh-chev" d={`M${cx - 5} ${y2 - 9} L${cx} ${y2 - 3} L${cx + 5} ${y2 - 9}`} fill="none" style={{ stroke: LIME }} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </g>;
    })}

    {/* tiles that do not serve the goal: always their own dashed box, grey once the path is joined */}
    {OFF.map(([kind, label], i) => {
      const [x, y, w, h] = L.off[i];
      const p = 12;
      return <g key={`o${i}`} className="dxh-off">
        <rect x={x + 0.5} y={y + 0.5} width={w - 1} height={h - 1} rx="12" fill="rgba(255,255,255,.015)" stroke="rgba(255,255,255,.14)" strokeDasharray="4 4" />
        <rect className="dxh-off-lit" x={x + 0.5} y={y + 0.5} width={w - 1} height={h - 1} rx="12" fill="rgba(255,255,255,.02)" stroke="rgba(255,255,255,.22)" strokeDasharray="4 4" />
        <Glyph kind={kind} x={x + p} y={y + 11} size={12} color={FAINT} />
        <text x={x + p + 17} y={y + 21} fontSize="9" fontWeight="700" letterSpacing="1.6" style={{ fill: FAINT }}>{kind}</text>
        <text x={x + p} y={y + h - 14} fontSize={L.ofs} fontWeight="600" style={{ fill: FAINT }}>{label}</text>
        <text className="dxh-off-lit" x={x + p} y={y + h - 14} fontSize={L.ofs} fontWeight="600" style={{ fill: TEXT }} aria-hidden="true">{label}</text>
      </g>;
    })}

    {/* the path: the work that serves the goal, in order */}
    {PATH.map(([kind, label], i) => {
      const x = L.nx, y = L.ny[i], w = L.nw, h = L.nh, p = L.pad;
      const [dx, dy] = L.jitter[i];
      return <g key={`p${i}`} className="dxh-node" style={{ '--i': i, '--dx': `${dx}px`, '--dy': `${dy}px` }}>
        <rect className="dxh-node-loose" x={x + 0.5} y={y + 0.5} width={w - 1} height={h - 1} rx="14" fill="rgba(255,255,255,.035)" stroke="rgba(255,255,255,.22)" strokeDasharray="4 4" />
        <rect className="dxh-node-set" x={x + 0.75} y={y + 0.75} width={w - 1.5} height={h - 1.5} rx="14" fill="#161b14" style={{ stroke: LIME }} strokeWidth="1.5" />
        <g className="dxh-node-grey" aria-hidden="true">
          <Glyph kind={kind} x={x + p} y={y + 12} size={13} color={FAINT} />
          <text x={x + p + 19} y={y + 23} fontSize="9.5" fontWeight="700" letterSpacing="1.7" style={{ fill: FAINT }}>{kind}</text>
        </g>
        <g className="dxh-node-lime">
          <Glyph kind={kind} x={x + p} y={y + 12} size={13} color={LIME} />
          <text x={x + p + 19} y={y + 23} fontSize="9.5" fontWeight="700" letterSpacing="1.7" style={{ fill: LIME }}>{kind}</text>
        </g>
        <circle className="dxh-pick" cx={x + w - p - 3} cy={y + 19} r="3.5" style={{ fill: LIME }} />
        <text className="dxh-num" x={x + w - p} y={y + 23} textAnchor="end" fontSize="10" fontWeight="800" letterSpacing="1" style={{ fill: LIME }}>0{i + 1}</text>
        <text x={x + p} y={y + h - 16} fontSize={L.lfs} fontWeight="700" style={{ fill: TEXT }}>{label}</text>
      </g>;
    })}

    {/* the goal: an empty slot first, then one clear business goal */}
    <g className="dxh-goal-empty" aria-hidden="true">
      <rect x={gx + 0.5} y={gy + 0.5} width={gw - 1} height={gh - 1} rx="18" fill="none" stroke="rgba(255,255,255,.07)" />
      <text x={gx + gw / 2} y={gy + gh / 2 + 4} textAnchor="middle" fontSize="11" fontWeight="700" letterSpacing="2" style={{ fill: FAINT }} fillOpacity=".7">NO SHARED GOAL</text>
    </g>
    <g className="dxh-goal">
      <rect x={gx} y={gy} width={gw} height={gh} rx="18" style={{ fill: LIME }} />
      <Glyph kind="GOAL" x={gx + 20} y={gy + gh / 2 - 14} size={28} color={INK} />
      <text x={gx + 62} y={gy + 32} fontSize="10" fontWeight="800" letterSpacing="2.2" fill={INK} fillOpacity=".72">THE GOAL</text>
      <text x={gx + 62} y={gy + 57} fontSize={L.gfs} fontWeight="800" fill={INK}>{GOAL}</text>
    </g>

    {/* legend: the still explains itself */}
    <g className="dxh-legend">
      <rect x="0.5" y={ly - 11.5} width="22" height="15" rx="4" fill="none" stroke="rgba(255,255,255,.3)" strokeDasharray="3 3" />
      <text x="32" y={ly + 1} fontSize="12.5" fontWeight="600" style={{ fill: MUTED }}>One task at a time</text>
      <line x1={lx} y1={lyy - 4} x2={lx + 22} y2={lyy - 4} style={{ stroke: LIME }} strokeWidth="2" strokeLinecap="round" />
      <circle cx={lx + 22} cy={lyy - 4} r="3" style={{ fill: LIME }} />
      <text x={lx + 34} y={lyy + 1} fontSize="12.5" fontWeight="600" style={{ fill: MUTED }}>Joined up around one goal</text>
    </g>
  </svg>;
}

export function DxHeroWorkflow({ still = false }) {
  const [play, setPlay] = useState(false);
  useEffect(() => {
    if (still || typeof window === 'undefined' || !window.matchMedia) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    setPlay(true); // once per page load; the sequence never loops
  }, [still]);
  return <div className={`dxh${play ? ' is-play' : ''}`}>
    <Illustration size="desktop" />
    <Illustration size="mobile" />
  </div>;
}

// Timing from Prism's note: goal 700ms, picks 900ms (stagger 90), settle 1700ms (stagger 90), connectors draw
// 2100 to 3000ms, legend 3000ms. Every animation runs from the frame 1 look to the end state markup.
export const css = `
.dxh{width:100%;max-width:600px;justify-self:end}
.dxh-svg{display:block;width:100%;height:auto;overflow:visible;font-family:inherit}
.dxh-svg text{font-family:inherit}
.dxh-mobile{display:none}
.dxh-off-lit,.dxh-node-loose,.dxh-node-grey,.dxh-pick,.dxh-goal-empty{opacity:0}
.dxh-draw{stroke-dasharray:1 1;stroke-dashoffset:0}
.dxh.is-play .dxh-goal-empty{animation:dxh-out 600ms var(--gs-ease) 700ms both}
.dxh.is-play .dxh-goal{animation:dxh-rise 600ms var(--gs-ease) 700ms both}
.dxh.is-play .dxh-node{animation:dxh-settle 600ms var(--gs-ease) calc(1700ms + var(--i) * var(--gs-stagger, 90ms)) both}
.dxh.is-play .dxh-node-grey{animation:dxh-out 300ms var(--gs-ease) calc(900ms + var(--i) * var(--gs-stagger, 90ms)) both}
.dxh.is-play .dxh-node-lime{animation:dxh-in 300ms var(--gs-ease) calc(900ms + var(--i) * var(--gs-stagger, 90ms)) both}
.dxh.is-play .dxh-pick{animation:dxh-pick 1100ms var(--gs-ease) calc(900ms + var(--i) * var(--gs-stagger, 90ms)) both}
.dxh.is-play .dxh-node-loose{animation:dxh-out 600ms var(--gs-ease) calc(1700ms + var(--i) * var(--gs-stagger, 90ms)) both}
.dxh.is-play .dxh-node-set,.dxh.is-play .dxh-num{animation:dxh-in 600ms var(--gs-ease) calc(1700ms + var(--i) * var(--gs-stagger, 90ms)) both}
.dxh.is-play .dxh-off-lit{animation:dxh-out 600ms var(--gs-ease) 1700ms both}
.dxh.is-play .dxh-draw{animation:dxh-draw 180ms var(--gs-ease-inout) calc(2100ms + var(--i) * 180ms) both}
.dxh.is-play .dxh-dot-start{animation:dxh-in 120ms linear calc(2100ms + var(--i) * 180ms) both}
.dxh.is-play .dxh-chev{animation:dxh-in 120ms linear calc(2240ms + var(--i) * 180ms) both}
.dxh.is-play .dxh-legend{animation:dxh-in 300ms var(--gs-ease) 3000ms both}
@keyframes dxh-in{from{opacity:0}to{opacity:1}}
@keyframes dxh-out{from{opacity:1}to{opacity:0}}
@keyframes dxh-rise{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
@keyframes dxh-settle{from{transform:translate(var(--dx),var(--dy))}to{transform:none}}
@keyframes dxh-pick{0%{opacity:0}27%{opacity:1}73%{opacity:1}100%{opacity:0}}
@keyframes dxh-draw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}
@media(prefers-reduced-motion:reduce){.dxh.is-play *{animation:none!important}}
@media(max-width:600px){.dxh{max-width:none;justify-self:stretch}.dxh-desktop{display:none}.dxh-mobile{display:block}}
`;
