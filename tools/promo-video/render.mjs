// Renders tools/promo-video/gsam-promo.html into the GS Agentic Manager promo video.
// Usage: node tools/promo-video/render.mjs [--version v1] [--fps 30] [--from 0] [--to <seconds>] [--stills 1,12.5,30]
// Writes frames to a temp folder, then encodes with ffmpeg into public/assets/gsam/film/:
//   gsam-film-<v>-1080.mp4 and gsam-film-<v>-720.mp4 (H.264, no sound; VP9 came out larger, so none) and gsam-film-<v>-poster.webp
// Needs Playwright (Chromium) and ffmpeg on PATH. Every frame is deterministic, so a re-render matches.
import { chromium } from 'playwright';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, all) => (v.startsWith('--') ? [...a, [v.slice(2), all[i + 1]]] : a), []));
const fps = Number(args.fps || 30);
// /assets/* is cached as immutable, so each new cut needs a new version in its file names (--version v2).
const v = args.version || 'v1';
const outDir = join(root, 'public/assets/gsam/film');
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
await page.goto(pathToFileURL(join(here, 'gsam-promo.html')).href);
await page.evaluate(() => window.ready);
const total = await page.evaluate(() => window.TOTAL);

if (args.stills) {
  for (const s of args.stills.split(',').map(Number)) {
    await page.evaluate((t) => window.render(t), s);
    await page.screenshot({ path: join(args.out || tmpdir(), `still-${String(s).replace('.', '_')}.jpg`), type: 'jpeg', quality: 85 });
  }
  await browser.close();
  process.exit(0);
}

const from = Number(args.from || 0), to = Number(args.to || total);
const frames = mkdtempSync(join(tmpdir(), 'gsam-frames-'));
const n = Math.round((to - from) * fps);
for (let i = 0; i < n; i++) {
  await page.evaluate((t) => window.render(t), from + i / fps);
  await page.screenshot({ path: join(frames, `f${String(i).padStart(5, '0')}.png`), type: 'png' });
  if (i % 150 === 0) console.log(`frame ${i}/${n}`);
}
// Poster: the tools in one office inside the full pillar ring (the film sits in the page hero, so the poster tells the story).
await page.evaluate((t) => window.render(t), Number(args.poster || 16.5));
await page.screenshot({ path: join(frames, 'poster.png'), type: 'png' });
await browser.close();

const ff = (a) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...a], { stdio: 'inherit' });
const input = ['-framerate', String(fps), '-i', join(frames, 'f%05d.png')];
ff([...input, '-c:v', 'libx264', '-preset', 'slow', '-crf', '24', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', join(outDir, `gsam-film-${v}-1080.mp4`)]);
ff([...input, '-vf', 'scale=1280:720:flags=lanczos', '-c:v', 'libx264', '-preset', 'slow', '-crf', '25', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', join(outDir, `gsam-film-${v}-720.mp4`)]);
ff(['-i', join(frames, 'poster.png'), '-vf', 'scale=1280:720', '-quality', '80', join(outDir, `gsam-film-${v}-poster.webp`)]);
rmSync(frames, { recursive: true, force: true });
console.log('done', outDir);
