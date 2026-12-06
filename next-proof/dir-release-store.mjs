// Staging on the PC (John, 6 Dec 2026): the website runs on GSAM's PC from main with the approved content, so a
// Deploy is one Netlify build straight to live instead of a staging upload plus a promote. There the content release
// is read from a folder the PC keeps in step with GSAM (GSAM_RELEASE_DIR) instead of Netlify Blobs. Same keys as the
// Blobs store: `current`, `releases/<n>.json`, `media/<sha256>.<ext>`. Nothing else in the folder can be read.
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const allowedKey = /^(?:current|releases\/[1-9][0-9]{0,8}\.json|media\/[0-9a-f]{64}\.(?:png|jpg|webp|avif|gif))$/;

export function dirReleaseStore(dir) {
  const root = resolve(dir);
  return {
    async get(key, { type = 'text' } = {}) {
      if (typeof key !== 'string' || !allowedKey.test(key)) return null;
      let bytes;
      try {
        bytes = await readFile(join(root, key === 'current' ? 'current.json' : key));
      } catch (error) {
        if (error?.code === 'ENOENT') return null;
        throw error;
      }
      if (type === 'arrayBuffer') return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      const text = bytes.toString('utf8');
      return type === 'json' ? JSON.parse(text) : text;
    },
  };
}
