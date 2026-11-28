import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

// GRE-6556: both round 2 heroes (Gravity, Field) render their end frame without script (no-JS, print, reduced
// motion), use the official logo files unchanged and never fade, filter or rotate a logo, and the preview switch
// only reads known options. The therapy-session note stays under step one.
test('ecosystem hero options, the preview switch and the step one note', async () => {
  const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const eco = await vite.ssrLoadModule('/src/blocks/DxHeroEcosystem.jsx');
    const { DxConsultancyMethod, puck } = await vite.ssrLoadModule('/src/blocks/DxConsultancyMethod.jsx');

    assert.equal(eco.readHeroOption('?hero=a'), 'a');
    assert.equal(eco.readHeroOption('?hero=compare&x=1'), 'compare');
    assert.equal(eco.readHeroOption('?hero=zzz'), null);
    assert.equal(eco.readHeroOption(''), null);
    assert.equal(eco.ease(0), 0);
    assert.ok(Math.abs(eco.ease(1) - 1) < 1e-6);

    for (const tool of eco.TOOLS) {
      assert.ok(readFileSync(new URL(`../../public/assets/dx-hero/logos/${tool.file}`, import.meta.url)).length > 0, `${tool.name}: logo file shipped`);
    }
    assert.match(readFileSync(new URL('../../docs/dx-hero-logo-sources.md', import.meta.url), 'utf8'), /chatgpt-black\.svg/);

    for (const concept of ['a', 'b']) {
      const html = renderToStaticMarkup(React.createElement(eco.EcosystemIllustration, { concept }));
      assert.equal((html.match(/role="img"/g) || []).length, 2, `${concept}: one desktop and one phone stage`);
      assert.ok(html.includes(eco.CONCEPTS[concept].label), `${concept}: the stage names the tools`);
      for (const tool of eco.TOOLS) assert.equal(html.split(`/assets/dx-hero/logos/${tool.file}`).length - 1, 2, `${concept}: ${tool.name} logo in both stages`);
      assert.equal((html.match(/greatstone-logo-web\.png/g) || []).length, 2, `${concept}: the real wordmark`);
      assert.equal((html.match(/stone-shared-still\.png/g) || []).length, 2, `${concept}: the real stone`);
      assert.ok(!/<img[^>]*logos\/[^>]*(filter|rotate|opacity|mix-blend)/.test(html), `${concept}: no effect on a logo`);
      const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((match) => match[1]);
      assert.equal(new Set(ids).size, ids.length, `${concept}: ids are unique`);
      assert.match(html, /class="dxe-silo"[^>]*opacity:0/, `${concept}: the end frame hides the silos`);
    }

    // end frame: every chip sits inside its stage, never under 0.78 opacity, and chips on one ring never touch
    for (const concept of ['a', 'b']) {
      for (const size of ['desktop', 'mobile']) {
        const { W, H } = eco.STAGE[size];
        const { chips } = eco.frameAt(concept, size, 1);
        chips.forEach((c, i) => {
          const half = (c.s * c.sc) / 2;
          assert.ok(c.x - half >= 0 && c.y - half >= 0 && c.x + half <= W && c.y + half <= H, `${concept} ${size} chip ${i} inside`);
          assert.ok(c.op >= 0.78, `${concept} ${size} chip ${i} opacity`);
          chips.slice(i + 1).forEach((d, j) => {
            if (eco.TOOLS[i].ring !== eco.TOOLS[i + 1 + j].ring) return;
            assert.ok(Math.hypot(c.x - d.x, c.y - d.y) >= half + (d.s * d.sc) / 2, `${concept} ${size} chips ${i} and ${i + 1 + j} apart`);
          });
        });
        // the start frame shows the scattered silos and no stone yet
        const start = eco.frameAt(concept, size, 0);
        assert.equal(start.core.op, 0);
        assert.ok(start.chips.every((c) => c.silo.op === 1 && !c.lit));
      }
    }

    const page = renderToStaticMarkup(React.createElement(DxConsultancyMethod, { ...puck.defaultProps, illustration: 'ecosystem', firstStepNote: 'A therapy session note.' }));
    assert.match(page, /b-dx-method-top has-workflow has-ecosystem/);
    assert.ok(!page.includes('dxe-switch'), 'the preview switch needs ?hero= in the address');
    assert.match(page, /<li id="dx-step-1">[^]*?<p>A conversation with our senior team[^<]*<\/p><p class="b-dx-method-note">/, 'the note sits under step one; the step text is unchanged');
    const plain = renderToStaticMarkup(React.createElement(DxConsultancyMethod, puck.defaultProps));
    assert.ok(!/<li id="dx-step-1">(?:(?!<\/li>)[^])*b-dx-method-note/.test(plain), 'no note under step one unless the page sets one');
  } finally {
    await vite.close();
  }
});
