// Captures the /consultancy "Gravity" ecosystem animation (src/blocks/DxHeroEcosystem.jsx) as
// tools/promo-video/ecosystem.webm, so the film can cut to the same story: separate tools pulled
// into one office, ringed by the Greatstone pillars. Time is driven by Playwright's clock, so every frame is exact.
// Usage: node tools/promo-video/capture-ecosystem.mjs http://localhost:5181/dx-consultancy (npm run dev:next)
import { chromium } from 'playwright';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const here = dirname(fileURLToPath(import.meta.url));
const url = process.argv[2] || 'http://localhost:5181/dx-consultancy';
const FPS = 30, SECONDS = 7.5, SIZE = 660;
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const page = await browser.newPage({ viewport: { width: 1600, height: 1100 }, deviceScaleFactor: 2 });
await page.clock.install({ time: new Date('2026-12-06T09:00:00Z') });
await page.goto(url, { waitUntil: 'load' });
await page.clock.pauseAt(new Date('2026-12-06T09:00:01Z'));
const stage = page.locator('.dxe-desktop:visible').first();
await stage.waitFor();
// Restart the animation from its first frame: reload with the clock already paused.
await page.reload({ waitUntil: 'load' });
await stage.waitFor();
await page.evaluate(() => document.fonts.ready);
// The security ring and its pillar icons reach the stage's edge, so capture a margin round it.
const box = await stage.boundingBox();
const PAD = 48;
const clip = { x: box.x - PAD, y: box.y - PAD, width: box.width + PAD * 2, height: box.height + PAD * 2 };
const frames = mkdtempSync(join(tmpdir(), 'eco-frames-'));
for (let i = 0; i < FPS * SECONDS; i++) {
  await page.screenshot({ clip, path: join(frames, `f${String(i).padStart(4, '0')}.png`) });
  await page.clock.runFor(1000 / FPS);
}
await browser.close();
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', join(frames, 'f%04d.png'),
  '-vf', `scale=${(SIZE + 96) * 2}:-2`, '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '30', '-row-mt', '1', '-an', join(here, 'ecosystem.webm')], { stdio: 'inherit' });
rmSync(frames, { recursive: true, force: true });
console.log('wrote', join(here, 'ecosystem.webm'));
