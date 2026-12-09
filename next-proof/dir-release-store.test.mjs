import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { dirReleaseStore } from './dir-release-store.mjs';

test('staging on the PC reads current, releases and media from its folder, and nothing else', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'gsam-release-'));
  await mkdir(join(dir, 'releases'));
  await mkdir(join(dir, 'media'));
  await writeFile(join(dir, 'current.json'), JSON.stringify({ release: 3 }));
  await writeFile(join(dir, 'releases', '3.json'), '{"release":3}');
  const hash = 'a'.repeat(64);
  await writeFile(join(dir, 'media', `${hash}.png`), Buffer.from([1, 2, 3]));
  await writeFile(join(dir, 'secret.txt'), 'no');
  const store = dirReleaseStore(dir);
  assert.deepEqual(await store.get('current', { type: 'json' }), { release: 3 });
  assert.equal(await store.get('releases/3.json', { type: 'text' }), '{"release":3}');
  assert.deepEqual([...new Uint8Array(await store.get(`media/${hash}.png`, { type: 'arrayBuffer' }))], [1, 2, 3]);
  assert.equal(await store.get('releases/4.json'), null, 'a missing release is null, as in Blobs');
  for (const key of ['secret.txt', '../current.json', 'releases/../current.json', 'current.json', 'media/x.png', '/etc/passwd'])
    assert.equal(await store.get(key), null, key);
});
