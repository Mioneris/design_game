// Vite plugin for the art pipeline (3.2): builds the atlases on start, serves them in dev,
// rebuilds on SVG/palette changes and emits them into dist/ (lazy atlases go to dist/lazy/).
import { extname } from 'node:path';
import { ART_SRC_DIR, PALETTES_DIR } from './build-art/config.mjs';
import { ArtBuildError, buildArt } from './build-art/index.mjs';
import { formatReport } from './build-art/report.mjs';

const CONTENT_TYPES = { '.webp': 'image/webp', '.json': 'application/json' };
const REBUILD_DELAY_MS = 150;

export function artPlugin() {
  // Vitest loads vite.config.ts too; the pipeline must not run for unit tests.
  if (process.env.VITEST) return { name: 'room-flip-art' };

  let gallery = false;
  let serving = false;
  let current = null;
  let lastError = null;

  const build = async (log) => {
    try {
      current = await buildArt({ gallery });
      lastError = null;
      log.info(`\n${formatReport(current)}`);
      return true;
    } catch (error) {
      lastError = error;
      if (!(error instanceof ArtBuildError)) throw error;
      log.error(error.message);
      return false;
    }
  };

  return {
    name: 'room-flip-art',

    configResolved(config) {
      // Gallery assets are for dev and preview only (T18); production is the ZIP for Playables.
      gallery = config.mode !== 'production';
      serving = config.command === 'serve';
    },

    async buildStart() {
      if (serving) return; // the dev server builds in configureServer
      const log = { info: (m) => console.log(m), error: (m) => console.error(m) };
      if (!(await build(log))) throw lastError;
      for (const warning of current.warnings) this.warn(warning);
    },

    generateBundle() {
      if (!current) return;
      for (const file of current.files) {
        this.emitFile({ type: 'asset', fileName: file.path, source: file.data });
      }
    },

    // Р6a: the art manifest is asked for by the page itself, before the game's script has come.
    transformIndexHtml: {
      order: 'post',
      handler() {
        if (serving || !current) return undefined;
        return startupHints(current.files);
      },
    },

    async configureServer(server) {
      await build(server.config.logger);

      const watched = [ART_SRC_DIR, PALETTES_DIR];
      server.watcher.add(watched);
      let timer = null;
      const onChange = (file) => {
        const path = file.split('\\').join('/');
        if (!watched.some((dir) => path.includes(`/${dir}/`) || path.startsWith(`${dir}/`))) return;
        clearTimeout(timer);
        timer = setTimeout(async () => {
          if (await build(server.config.logger)) server.ws.send({ type: 'full-reload' });
          else {
            server.ws.send({
              type: 'error',
              err: { message: lastError.message, stack: '', plugin: 'room-flip-art' },
            });
          }
        }, REBUILD_DELAY_MS);
      };
      for (const event of ['add', 'change', 'unlink']) server.watcher.on(event, onChange);

      server.middlewares.use((req, res, next) => {
        const path = decodeURIComponent((req.url ?? '').split('?')[0]).replace(/^\//, '');
        if (!path.startsWith('art/') && !path.startsWith('lazy/art/')) return next();
        const file = current?.files.find((f) => f.path === path);
        if (!file) {
          res.statusCode = lastError ? 500 : 404;
          res.end(lastError ? lastError.message : `not found: ${path}`);
          return;
        }
        res.setHeader('Content-Type', CONTENT_TYPES[extname(path)] ?? 'application/octet-stream');
        res.setHeader('Cache-Control', 'no-cache');
        res.end(file.data);
      });
    },
  };
}

/**
 * `<link rel=preload>` for the art manifest. Only the manifest: the game fetches it with `fetch`,
 * which the preload cache answers. The atlases are not hinted: Phaser's XHR does not take them
 * from that cache and they came twice (load-audit, Р6a).
 */
export function startupHints(files) {
  if (!files.some((file) => file.path === 'art/manifest.json')) return [];
  return [
    {
      tag: 'link',
      attrs: { rel: 'preload', href: './art/manifest.json', as: 'fetch', crossorigin: 'anonymous' },
      injectTo: 'head',
    },
  ];
}
