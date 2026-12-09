// Renders the DX hero stone (public/assets/dx-hero/greatstone-stone.webp) from the five favicon polygons as cut
// emerald (GRE-6635): thick round rim, deep groove, inner bevel, faceted crown. A heightfield lit with two lights and
// two softbox reflections. Run from the repo root: node scripts/render-dx-stone.mjs out.png, then convert to WebP.
import { createRequire } from 'node:module';
const require = createRequire(process.cwd() + '/package.json');
const sharp = require('sharp');

const P = process.env.P ? JSON.parse(process.env.P) : {};
const W = 624, H = 896, S = 2, OX = 28, OY = 27, SS = 2; // supersample
const polys = [
  [209,295,223,298,253,333,252,337,225,374,217,392,204,398,201,388,144,420,132,419,86,399,73,406,22,355,112,300],
  [262,216,265,216,265,223,259,317,223,277,123,281,26,338,0,249],
  [30,149,218,208,10,235,13,174,24,153],
  [98,69,116,71,155,114,264,116,284,179,202,189,40,137,36,127,42,116,85,77],
  [179,0,189,0,246,28,265,92,154,91,143,84,106,41,121,26],
].map((a) => { const o = []; for (let i = 0; i < a.length; i += 2) o.push([OX + a[i] * S, OY + a[i + 1] * S]); return o; });

function inside(poly, x, y) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
function edgeDist(poly, x, y) {
  let m = 1e9;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = poly[j], [bx, by] = poly[i];
    const dx = bx - ax, dy = by - ay; const L = dx * dx + dy * dy;
    let t = ((x - ax) * dx + (y - ay) * dy) / L; t = Math.max(0, Math.min(1, t));
    const ex = ax + t * dx - x, ey = ay + t * dy - y; const d = Math.hypot(ex, ey);
    if (d < m) m = d;
  }
  return m;
}
// signed distance (positive inside) to the union, plus which polygon
function sdf(x, y) {
  let best = -1e9;
  for (const p of polys) { const d = edgeDist(p, x, y); const s = inside(p, x, y) ? d : -d; if (s > best) best = s; }
  return best;
}

// Height profile across the piece, d = px in from the outer edge.
const R = P.R ?? 12;          // outer rounded rim radius (thick, round)
const G1 = P.G1 ?? 6;         // first groove width
const R2 = P.R2 ?? 5;         // inner bevel ridge radius
const G2 = P.G2 ?? 5;         // second groove
const SL = P.SL ?? 0.55;      // crown facet slope
const CAP = P.CAP ?? 26;      // crown table height
function hp(d) {
  if (d <= 0) return 0;
  let a = 2 * R;
  if (d < a) { const u = (d - R) / R; return 14 + 22 * Math.sqrt(Math.max(0, 1 - u * u)); }
  if (d < a + G1) { const u = (d - a - G1 / 2) / (G1 / 2); return 2 + 10 * u * u; }
  a += G1;
  if (d < a + 2 * R2) { const u = (d - a - R2) / R2; return 12 + 10 * Math.sqrt(Math.max(0, 1 - u * u)); }
  a += 2 * R2;
  if (d < a + G2) { const u = (d - a - G2 / 2) / (G2 / 2); return 0 + 6 * u * u; }
  a += G2;
  return Math.min(CAP, 6 + SL * (d - a));
}
function region(d) {
  const a1 = 2 * R, a2 = a1 + G1, a3 = a2 + 2 * R2, a4 = a3 + G2;
  return d < a1 ? 0 : d < a2 ? 1 : d < a3 ? 2 : d < a4 ? 3 : 4;
}

// Precompute sdf on the supersampled grid with a 1px border.
const GW = W * SS, GH = H * SS;
const D = new Float32Array(GW * GH);
for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) D[j * GW + i] = sdf((i + 0.5) / SS, (j + 0.5) / SS);
const h = (i, j) => hp(D[Math.min(GH - 1, Math.max(0, j)) * GW + Math.min(GW - 1, Math.max(0, i))]);

const norm = (v) => { const l = Math.hypot(...v); return v.map((c) => c / l); };
const L1 = norm([-0.55, -0.75, 0.55]);     // key light, top left
const L2 = norm([0.6, 0.7, 0.45]);         // cool back light, bottom right
const V = [0, 0, 1];
const H1 = norm([L1[0], L1[1], L1[2] + 1]);
const H2 = norm([L2[0], L2[1], L2[2] + 1]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const mix = (a, b, t) => a.map((c, k) => c + (b[k] - c) * t);

const ALB = [
  [46, 140, 38],   // rim
  [2, 14, 5],      // groove
  [40, 124, 34],   // inner bevel
  [2, 12, 4],      // groove
  [8, 58, 18],     // crown core
];
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// studio softboxes reflected in the glass: a big one top left, a thin one bottom right, a strip on the left
function env(N) {
  const R = [2 * N[2] * N[0], 2 * N[2] * N[1], 2 * N[2] * N[2] - 1];
  const a = smooth(-0.25, -0.55, R[1]) * smooth(0.45, 0.0, R[0]);
  const b = smooth(0.3, 0.6, R[1]) * smooth(-0.1, 0.4, R[0]) * 0.55;
  const c = smooth(-0.35, -0.7, R[0]) * smooth(0.5, 0.1, Math.abs(R[1])) * 0.5;
  return Math.min(1.2, a + b + c);
}
const T = P.T ?? 8; // slab thickness seen below the face
const out = Buffer.alloc(W * H * 4);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  let r = 0, g = 0, b = 0, a = 0;
  for (let sj = 0; sj < SS; sj++) for (let si = 0; si < SS; si++) {
    const i = x * SS + si, j = y * SS + sj; const d = D[j * GW + i];
    if (d > 0) {
      const k = 1.6;
      const gx = (h(i + 1, j) - h(i - 1, j)) * SS / 2, gy = (h(i, j + 1) - h(i, j - 1)) * SS / 2;
      const N = norm([-gx * k / 1.0, -gy * k / 1.0, 1]);
      const reg = region(d);
      const df = Math.max(0, dot(N, L1)), df2 = Math.max(0, dot(N, L2));
      const sp = Math.pow(Math.max(0, dot(N, H1)), P.SP ?? 90), sp2 = Math.pow(Math.max(0, dot(N, H2)), 30);
      const fr = Math.pow(1 - N[2], 1.5);
      const alb = ALB[reg];
      let c = alb.map((v) => v * ((reg === 4 ? 0.3 : 0.12) + 0.75 * df + 0.3 * df2));
      if (reg === 4) {
        // emerald body glow: light comes back through the facets turned away from the key light
        const glow = Math.max(0, 0.55 - df) * 0.9 + 0.12;
        c = c.map((v, q) => v + [20, 110, 35][q] * glow * (P.GLOW ?? 1));
      }
      const specCol = [225, 255, 205];
      const ss = reg === 1 || reg === 3 ? 0.25 : reg === 4 ? (P.CS ?? 0.45) : 1;
      const ev = env(N) * (P.ENV ?? 0.95);
      c = c.map((v, q) => v + specCol[q] * (sp * 1.2 + sp2 * 0.4) * ss + [175, 250, 140][q] * ev * ss + [60, 160, 60][q] * fr * 0.3 * ss);
      r += c[0]; g += c[1]; b += c[2]; a += 1;
    } else {
      // slab side: the face shifted down by up to T px
      let t = 0;
      for (let s = 1; s <= T * SS; s++) { const jj = j - s; if (jj >= 0 && D[jj * GW + i] > 0) { t = s / SS; break; } }
      if (t > 0) {
        const f = 1 - t / T;
        const c = mix([4, 26, 9], [40, 120, 45], f * f);
        r += c[0]; g += c[1]; b += c[2]; a += 1;
      }
    }
  }
  const o = (y * W + x) * 4;
  if (a) { out[o] = Math.min(255, r / a); out[o + 1] = Math.min(255, g / a); out[o + 2] = Math.min(255, b / a); }
  out[o + 3] = Math.round((a / (SS * SS)) * 255);
}
const file = process.argv[2] || 'stone.png';
await sharp(out, { raw: { width: W, height: H, channels: 4 } }).toFile(file);
console.log('wrote', file);
