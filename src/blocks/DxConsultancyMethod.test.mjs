import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

// GRE-6539: the server markup is the end state of the hero illustration, so no-JS, print and reduced motion
// show the whole story; the eight pillar names are visible text, not hover labels.
test('consultancy hero still and the eight pillars render without script', async () => {
  const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { DxConsultancyMethod, puck } = await vite.ssrLoadModule('/src/blocks/DxConsultancyMethod.jsx');
    const html = renderToStaticMarkup(React.createElement(DxConsultancyMethod, { ...puck.defaultProps, illustration: 'workflow' }));
    assert.ok(!html.includes('is-play'), 'no motion class before the browser decides');
    assert.equal((html.match(/role="img"/g) || []).length, 2, 'one desktop and one phone drawing');
    assert.match(html, /<title id="dxh-desktop-t">From AI one task at a time to one joined-up workflow<\/title>/);
    assert.match(html, /aria-labelledby="dxh-mobile-t dxh-mobile-d"/);
    assert.match(html, />Faster customer response</);
    const pillars = html.match(/<ul class="b-dx-method-pillars" aria-label="The eight pillars">(.*?)<\/ul>/)[1];
    const names = [...pillars.matchAll(/<\/span>([^<]+)<\/li>/g)].map((match) => match[1]);
    assert.deepEqual(names, ['People', 'Communication', 'Innovation', 'Data', 'Customer', 'Competition', 'Technology', 'Value']);
    assert.ok(!/tabindex|title=/.test(pillars), 'nothing to hover or tab to');
    assert.match(html, /<div class="b-dx-method-principle">[^]*<\/p><ul class="b-dx-method-pillars"/, "the list follows the lead-in sentence");
    assert.match(html, /<\/ul><p[ >]/, "the explanation continues after the list");
    const without = renderToStaticMarkup(React.createElement(DxConsultancyMethod, puck.defaultProps));
    assert.ok(!without.includes('dxh'), 'How we work keeps its intro without the drawing');
  } finally {
    await vite.close();
  }
});
