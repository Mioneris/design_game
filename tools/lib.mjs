import { readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

export const DIST_DIR = 'dist';
export const MB = 1024 * 1024;

/** Lists every file under `dir` as { path (posix, relative to dir), size }. */
export function listFiles(dir) {
  const files = [];
  const walk = (current) => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const full = join(current, entry.name);
      if (entry.isDirectory()) walk(full);
      else
        files.push({ path: relative(dir, full).split(sep).join('/'), size: statSync(full).size });
    }
  };
  walk(dir);
  return files.sort((a, b) => a.path.localeCompare(b.path));
}

export function formatMb(bytes) {
  return `${(bytes / MB).toFixed(2)} MB`;
}

export function fail(message) {
  console.error(`FAIL: ${message}`);
  process.exit(1);
}
