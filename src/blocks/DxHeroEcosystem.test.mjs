import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

// GRE-6587: the Gravity hero (round 2, GRE-6556) is back in place of the shield orbit. It renders its end frame
// without script (no-JS, print, reduced motion), uses the official logo files unchanged, never fades, filters or
// rotates a logo, and has no wordmark or preview switch. The therapy-session note stays under step one.
// GRE-6635: the logos are pulled in on straight lines that never cross (no spin), the stone is the carved emerald,
// and the pointer reaction is a few pixels at most.
test('gravity hero and the step one note', async () => {
  const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const eco = await vite.ssrLoadModule('/src/blocks/DxHeroEcosystem.jsx');
    const { DxConsultancyMethod, puck } = await vite.ssrLoadModule('/src/blocks/DxConsultancyMethod.jsx');

    assert.equal(eco.ease(0), 0);
    assert.ok(Math.abs(eco.ease(1) - 1) < 1e-6);
    for (const tool of eco.TOOLS) {
      assert.ok(readFileSync(new URL(`../../public/assets/dx-hero/logos/${tool.file}`, import.meta.url)).length > 0, `${tool.name}: logo file shipped`);
    }
    assert.match(readFileSync(new URL('../../docs/dx-hero-logo-sources.md', import.meta.url), 'utf8'), /chatgpt-black\.svg/);

    const html = renderToStaticMarkup(React.createElement(eco.DxHeroEcosystem));
    assert.equal((html.match(/role="img"/g) || []).length, 2, 'one desktop and one phone stage');
    assert.ok(html.includes(eco.DESCRIPTION), 'the stage names the tools');
    for (const tool of eco.TOOLS) assert.equal(html.split(`/assets/dx-hero/logos/${tool.file}`).length - 1, 2, `${tool.name} logo in both stages`);
    assert.ok(!/greatstone-logo|dxe-switch|dxe-compare|data-fx="lattice"/.test(html), 'no wordmark, Field option or preview switch');
    assert.equal((html.match(/assets\/dx-hero\/emerald-stone\.webp/g) || []).length, 2, 'the emerald stone');
    assert.ok(readFileSync(new URL('../../public/assets/dx-hero/emerald-stone.webp', import.meta.url)).length > 0, 'stone file shipped');
    assert.match(eco.css, /prefers-reduced-motion:reduce\)\{[^}]*translate:none/, 'no pointer drift with reduced motion');
    assert.equal(eco.POINTER, '(hover: hover) and (pointer: fine)', 'pointer reaction is for a mouse only');
    assert.ok(!/<img[^>]*logos\/[^>]*(filter|rotate|opacity|mix-blend)/.test(html), 'no effect on a logo');
    const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((match) => match[1]);
    assert.equal(new Set(ids).size, ids.length, 'ids are unique');
    assert.match(html, /class="dxe-silo"[^>]*opacity:0/, 'the end frame hides the silos');

    // end frame: every chip sits inside its stage, never under 0.78 opacity, and chips on one ring never touch
    for (const size of ['desktop', 'mobile']) {
      const { W, H } = eco.STAGE[size];
      const { chips } = eco.frameAt(size, 1);
      chips.forEach((c, i) => {
        const half = (c.s * c.sc) / 2;
        assert.ok(c.x - half >= 0 && c.y - half >= 0 && c.x + half <= W && c.y + half <= H, `${size} chip ${i} inside`);
        assert.ok(c.op >= 0.78, `${size} chip ${i} opacity`);
        chips.slice(i + 1).forEach((d, j) => {
          if (eco.TOOLS[i].ring !== eco.TOOLS[i + 1 + j].ring) return;
          assert.ok(Math.hypot(c.x - d.x, c.y - d.y) >= half + (d.s * d.sc) / 2, `${size} chips ${i} and ${i + 1 + j} apart`);
        });
      });
      // no spin: every logo moves on the straight line from its start to its place, and no two pull lines cross
      const lines = chips.map((c, i) => { const [sx, sy] = eco.startSlot(size, i); return [sx * W, sy * H, c.x, c.y]; });
      assert.equal(new Set(chips.map((_, i) => eco.startSlot(size, i))).size, chips.length, `${size} one start per logo`);
      for (const p of [0.1, 0.3, 0.5, 0.7]) {
        eco.frameAt(size, p).chips.forEach((c, i) => {
          const [x0, y0, x1, y1] = lines[i];
          assert.ok(Math.abs((x1 - x0) * (c.y - y0) - (y1 - y0) * (c.x - x0)) / Math.hypot(x1 - x0, y1 - y0) < 0.01, `${size} chip ${i} on its line at ${p}`);
        });
      }
      const side = (ax, ay, bx, by, px, py) => Math.sign((bx - ax) * (py - ay) - (by - ay) * (px - ax));
      lines.forEach((a, i) => lines.slice(i + 1).forEach((b, j) => {
        const cross = side(...a, b[0], b[1]) !== side(...a, b[2], b[3]) && side(...b, a[0], a[1]) !== side(...b, a[2], a[3]);
        assert.ok(!cross, `${size} pull lines ${i} and ${i + 1 + j} do not cross`);
      }));
      assert.equal(eco.frameAt(size, 1).trails, 0, `${size} end frame has no pull lines`);
      chips.forEach((_, i) => assert.ok(Math.abs(eco.depth(size, i)) <= 10, `${size} chip ${i} drifts 10px at most`));
      // the start frame shows the scattered silos and no stone yet
      const start = eco.frameAt(size, 0);
      assert.equal(start.core.op, 0);
      assert.ok(start.chips.every((c) => c.silo.op === 1 && !c.lit));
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
