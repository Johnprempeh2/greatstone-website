import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

// GRE-6554: both ecosystem hero options render their end state without script (no-JS, print, reduced motion),
// every tool name is visible text, and the preview switch only reads known options.
test('ecosystem hero options, the preview switch and the step one note', async () => {
  const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const eco = await vite.ssrLoadModule('/src/blocks/DxHeroEcosystem.jsx');
    const { DxConsultancyMethod, puck } = await vite.ssrLoadModule('/src/blocks/DxConsultancyMethod.jsx');

    assert.equal(eco.readHeroOption('?hero=a'), 'a');
    assert.equal(eco.readHeroOption('?hero=compare&x=1'), 'compare');
    assert.equal(eco.readHeroOption('?hero=zzz'), null);
    assert.equal(eco.readHeroOption(''), null);

    for (const concept of ['a', 'b']) {
      const html = renderToStaticMarkup(React.createElement(eco.EcosystemIllustration, { concept }));
      assert.ok(!html.includes('is-play'), `${concept}: no motion class before the browser decides`);
      assert.equal((html.match(/role="img"/g) || []).length, 2, `${concept}: one desktop and one phone drawing`);
      assert.match(html, new RegExp(`aria-labelledby="dxe${concept}m-t dxe${concept}m-d"`));
      for (const tool of eco.TOOLS) assert.equal((html.match(new RegExp(`>${tool}<`, 'g')) || []).length, 2, `${concept}: ${tool} named in both drawings`);
      assert.equal((html.match(/greatstone-logo-web\.png/g) || []).length, 2, `${concept}: the real logo file, not a redrawn one`);
      assert.match(html, new RegExp(eco.PLACEHOLDER_NOTE));
      const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((match) => match[1]);
      assert.equal(new Set(ids).size, ids.length, `${concept}: ids are unique`);
    }

    // the drawn tiles never overlap and stay inside the drawing
    for (const size of ['desktop', 'mobile']) {
      const orbit = eco.ORBIT[size], found = eco.FOUNDATION[size];
      const boxes = [[eco.orbitSlots(orbit), orbit], [eco.foundationGrid(found), found]];
      for (const [tiles, L] of boxes) {
        tiles.forEach((t, i) => {
          assert.ok(t.x >= 0 && t.y >= 0 && t.x + L.tw <= L.W && t.y + L.th <= L.H, `${size} tile ${i} inside`);
          tiles.slice(i + 1).forEach((u) => assert.ok(t.x + L.tw <= u.x || u.x + L.tw <= t.x || t.y + L.th <= u.y || u.y + L.th <= t.y, `${size} tiles apart`));
        });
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
