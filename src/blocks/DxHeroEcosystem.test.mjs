import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

// GRE-6562: the shield orbit hero renders its end frame without script (no-JS, print, reduced motion): the stone,
// the security ring with its shield, and the official logo files unchanged, each with an accessible name and no
// visible tool name or wordmark. In the end frame no two logos touch and every logo sits inside the ring.
// The therapy-session note stays under step one.
test('shield orbit hero and the step one note', async () => {
  const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const eco = await vite.ssrLoadModule('/src/blocks/DxHeroEcosystem.jsx');
    const { DxConsultancyMethod, puck } = await vite.ssrLoadModule('/src/blocks/DxConsultancyMethod.jsx');

    assert.equal(eco.ease(0), 0);
    assert.ok(Math.abs(eco.ease(1) - 1) < 1e-6);
    assert.equal(eco.pull(0), 0); assert.equal(eco.pull(1), 1);
    for (let t = 0; t < 1; t += 0.01) assert.ok(eco.pull(t + 0.01) >= eco.pull(t) && eco.pull(t) <= 1, 'the pull never overshoots');
    for (const tool of eco.TOOLS) {
      assert.ok(readFileSync(new URL(`../../public/assets/dx-hero/logos/${tool.file}`, import.meta.url)).length > 0, `${tool.name}: logo file shipped`);
    }
    assert.match(readFileSync(new URL('../../docs/dx-hero-logo-sources.md', import.meta.url), 'utf8'), /chatgpt-black\.svg/);
    assert.deepEqual(eco.toolsFor('mobile').map((t) => t.name), ['Claude', 'ChatGPT', 'Gemini', 'Microsoft Copilot', 'Perplexity', 'Midjourney', 'Microsoft Teams', 'Microsoft Excel']);

    const html = renderToStaticMarkup(React.createElement(eco.DxHeroEcosystem));
    assert.equal((html.match(/<figure /g) || []).length, 2, 'one desktop and one phone stage');
    assert.ok(html.includes(eco.DESCRIPTION(12)) && html.includes(eco.DESCRIPTION(8)), 'each stage is described');
    for (const [i, tool] of eco.TOOLS.entries()) {
      assert.equal(html.split(`alt="${tool.name}"`).length - 1, i < 8 ? 2 : 1, `${tool.name}: an accessible name on the logo`);
    }
    assert.ok(!/<div class="dxe-chip[^"]*"[^>]*>[^<]/.test(html), 'logos only: no visible text in a chip');
    assert.ok(!/greatstone-logo|One ecosystem|dxe-label|dxe-switch|dxe-compare/.test(html), 'no wordmark, label or preview switch');
    assert.equal((html.match(/stone-shared-still\.png/g) || []).length, 2, 'the real stone');
    assert.equal((html.match(/data-part="badge"/g) || []).length, 2, 'the shield badge');
    assert.equal((html.match(/data-rail=/g) || []).length, eco.rails('desktop').length + eco.rails('mobile').length, 'every rail drawn');
    assert.ok(!/<img[^>]*logos\/[^>]*(filter|rotate|opacity|mix-blend)/.test(html), 'no effect on a logo');
    const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((match) => match[1]);
    assert.equal(new Set(ids).size, ids.length, 'ids are unique');
    assert.match(html, /class="dxe-silo"[^>]*opacity:0/, 'the end frame hides the silos');
    assert.ok(!/data-rail="[^"]*" style="opacity:0[;"]/.test(html), 'the end frame shows the whole ring');
    assert.match(html, /data-arm=""[^>]*stroke-dashoffset:0/, 'the ring hairlines are closed');

    for (const size of ['desktop', 'mobile']) {
      const S = eco.STAGE[size], ringIn = S.ring * S.W - S.gap, [cx, cy] = [S.W / 2, S.H / 2];
      assert.ok(S.ring * S.W + S.gap + 1 <= Math.min(cx, cy), `${size}: the ring fits the stage`);
      const { chips, ring, badge } = eco.frameAt(size, 1);
      assert.equal(ring, 1); assert.ok(badge > 0.999);
      chips.forEach((c, i) => {
        const half = (c.s * c.sc) / 2;
        assert.ok(Math.hypot(c.x - cx, c.y - cy) + half <= ringIn, `${size} chip ${i} inside the ring`);
        assert.ok(c.op >= 0.78, `${size} chip ${i} opacity`);
        chips.slice(i + 1).forEach((d, j) => {
          assert.ok(Math.hypot(c.x - d.x, c.y - d.y) >= half + (d.s * d.sc) / 2 + 4, `${size} chips ${i} and ${i + 1 + j} have room between them`);
        });
      });
      // GRE-6567, John 28 Nov 23:34: the logos settle evenly on the drawn orbit lines, one size per orbit, clear of
      // the stone and the shield, the outer orbit half a step round from the inner one.
      const byOrbit = new Map();
      chips.forEach((c, i) => {
        const e = eco.endPoint(size, i), R = e.R, ry = R * S.sq;
        assert.ok(Math.abs(((c.x - cx) / R) ** 2 + ((c.y - cy) / ry) ** 2 - 1) < 1e-6, `${size} chip ${i} sits on its orbit line`);
        assert.equal(c.sc, 1); assert.equal(c.op, 1);
        const stoneHalf = size === 'desktop' ? [62, 92] : [34, 50], m = c.s / 2 + 8;
        assert.ok(Math.hypot((c.x - cx) / (stoneHalf[0] + m), (c.y - cy) / (stoneHalf[1] + m)) >= 1, `${size} chip ${i} clear of the stone`);
        assert.ok(Math.hypot(c.x - cx, c.y - (cy - S.ring * S.W)) >= c.s / 2 + 17 * S.badge + 20, `${size} chip ${i} clear of the shield`);
        if (!byOrbit.has(R)) byOrbit.set(R, []);
        byOrbit.get(R).push({ s: c.s, a: e.a, x: c.x, y: c.y });
      });
      for (const list of byOrbit.values()) {
        assert.equal(new Set(list.map((c) => c.s)).size, 1, `${size}: one logo size per orbit`);
        const sorted = [...list].sort((a, b) => a.a - b.a);
        const gaps = sorted.map((c, k) => { const d = sorted[(k + 1) % sorted.length]; return Math.hypot(c.x - d.x, c.y - d.y); });
        // equal arc steps: neighbouring logos are close to evenly spaced in a straight line too
        assert.ok(Math.max(...gaps) / Math.min(...gaps) < 1.25, `${size}: even gaps on each orbit`);
      }
      if (byOrbit.size === 2) {
        const [inner, outer] = [...byOrbit.values()].map((l) => l.map((c) => c.a));
        inner.forEach((a) => outer.forEach((b) => {
          const d = Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
          assert.ok(d > 0.25, `${size}: no outer logo sits straight behind an inner one`);
        }));
      }
      // each logo is pulled in from its own side: no two straight pull-in lines cross
      const startChips = eco.frameAt(size, 0).chips, side = (a, b, c) => Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
      chips.forEach((e1, i) => chips.slice(i + 1).forEach((e2, j) => {
        const a = startChips[i], b = e1, c = startChips[i + 1 + j], d = e2;
        assert.ok(!(side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0), `${size}: pull-in lines ${i} and ${i + 1 + j} do not cross`);
      }));
      // the start frame shows the scattered silos, no stone and no ring yet
      const start = eco.frameAt(size, 0);
      assert.equal(start.core.op, 0);
      assert.equal(start.ring, 0);
      assert.ok(start.chips.every((c) => c.silo.op === 1 && !c.lit));
      // GRE-6567: a pull, not a spin. Each logo travels a straight line from its edge to its place, always closing in.
      assert.equal(eco.frameAt(size, 1).trails, 0, `${size}: no pull lines in the end frame`);
      chips.forEach((e, i) => {
        const s0 = start.chips[i], len = Math.hypot(e.x - s0.x, e.y - s0.y);
        let last = Infinity;
        for (let p = 0; p <= 1; p += 0.05) {
          const c = eco.frameAt(size, p).chips[i], left = Math.hypot(e.x - c.x, e.y - c.y);
          const off = Math.abs((e.x - s0.x) * (c.y - s0.y) - (e.y - s0.y) * (c.x - s0.x)) / len;
          assert.ok(off < 0.5, `${size} chip ${i} stays on its straight line at ${p.toFixed(2)}`);
          assert.ok(left <= last + 1e-9, `${size} chip ${i} never moves away from its place`);
          last = left;
        }
      });
    }

    const page = renderToStaticMarkup(React.createElement(DxConsultancyMethod, { ...puck.defaultProps, illustration: 'ecosystem', firstStepNote: 'A therapy session note.' }));
    assert.match(page, /b-dx-method-top has-workflow has-ecosystem/);
    assert.match(page, /<li id="dx-step-1">[^]*?<p>A conversation with our senior team[^<]*<\/p><p class="b-dx-method-note">/, 'the note sits under step one; the step text is unchanged');
    const plain = renderToStaticMarkup(React.createElement(DxConsultancyMethod, puck.defaultProps));
    assert.ok(!/<li id="dx-step-1">(?:(?!<\/li>)[^])*b-dx-method-note/.test(plain), 'no note under step one unless the page sets one');
  } finally {
    await vite.close();
  }
});
