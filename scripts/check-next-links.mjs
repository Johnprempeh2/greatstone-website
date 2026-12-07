// The CI step "Next built pages and internal links" for npm run preflight (GRE-7710): start the Next build that
// npm run build:next made, wait for it to answer, run next-proof/scripts/check-built-links.mjs against it, stop it.
// It takes a free port (CI uses 5181, which npm run dev:next also uses on a shared machine); PREFLIGHT_NEXT_PORT sets one.
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const port = process.env.PREFLIGHT_NEXT_PORT || await new Promise((resolve, reject) => {
  const probe = createServer().once('error', reject).listen(0, '127.0.0.1', () => {
    const { port: free } = probe.address();
    probe.close(() => resolve(String(free)));
  });
});
const base = `http://127.0.0.1:${port}`;

async function answers() {
  try { await fetch(`${base}/`); return true; } catch { return false; }
}

if (await answers()) {
  console.error(`Something already answers on ${base}, so the links would be checked on the wrong build. Stop it or set PREFLIGHT_NEXT_PORT.`);
  process.exit(1);
}

const server = spawn('npx', ['next', 'start', '--port', port], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'], detached: true });
const stop = () => { try { process.kill(-server.pid); } catch {} };
process.on('exit', stop);

let up = false;
for (let attempt = 0; attempt < 30 && !up; attempt++) {
  up = await answers();
  if (!up) await new Promise((resolve) => setTimeout(resolve, 1000));
}
if (!up) {
  console.error(`next start did not answer on ${base} within 30 seconds`);
  process.exit(1);
}

const check = spawnSync(process.execPath, ['next-proof/scripts/check-built-links.mjs'], { cwd: root, stdio: 'inherit', env: { ...process.env, PROOF_BASE: base } });
process.exit(check.status ?? 1);
