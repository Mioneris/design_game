// npm run build-art [-- --gallery] [-- --out <dir>]: builds the atlases outside Vite and prints the weight table.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { ArtBuildError, buildArt } from './index.mjs';
import { formatReport } from './report.mjs';

const args = process.argv.slice(2);
const gallery = args.includes('--gallery');
const outIndex = args.indexOf('--out');
const outDir = outIndex >= 0 ? args[outIndex + 1] : join('.cache', 'art', 'out');

try {
  const result = await buildArt({ gallery });
  for (const file of result.files) {
    const target = join(outDir, file.path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, file.data);
  }
  console.log(formatReport(result));
  console.log(`written to ${outDir}`);
} catch (error) {
  if (error instanceof ArtBuildError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
