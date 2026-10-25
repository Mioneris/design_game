// Content-addressed cache (3.2): a rebuild with unchanged inputs rasterizes and packs nothing.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { CACHE_DIR } from './config.mjs';

export const sha1 = (data) => createHash('sha1').update(data).digest('hex');

export class Cache {
  constructor(dir = CACHE_DIR) {
    this.dir = dir;
    this.hits = 0;
    this.misses = 0;
  }

  path(kind, key, ext) {
    return join(this.dir, kind, `${key}.${ext}`);
  }

  /** Returns the cached buffer or computes, stores and returns it. */
  async getOrCreate(kind, key, ext, create) {
    const file = this.path(kind, key, ext);
    if (existsSync(file)) {
      this.hits += 1;
      return readFileSync(file);
    }
    this.misses += 1;
    const data = await create();
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, data);
    return data;
  }
}
