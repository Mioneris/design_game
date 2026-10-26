// Vite plugin for the audio pipeline: serves the bank's files in dev (the M4A converted on the
// first request) and emits them into dist/audio/ on build.
import { extname } from 'node:path';
import {
  AudioBuildError,
  CONTENT_TYPES,
  PUBLISHED_PREFIX,
  buildAudio,
  bankUrls,
  fileOf,
} from './build-audio.mjs';

export function audioPlugin() {
  // Vitest loads vite.config.ts too; the pipeline must not run for unit tests.
  if (process.env.VITEST) return { name: 'room-flip-audio' };

  return {
    name: 'room-flip-audio',

    buildStart() {
      try {
        bankUrls().forEach((url) => fileOf(url));
      } catch (error) {
        if (error instanceof AudioBuildError) this.error(error.message);
        throw error;
      }
    },

    generateBundle() {
      for (const file of buildAudio()) {
        this.emitFile({ type: 'asset', fileName: file.path, source: file.data });
      }
    },

    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = decodeURIComponent((req.url ?? '').split('?')[0]).replace(/^\//, '');
        const type = CONTENT_TYPES[extname(path)];
        if (!path.startsWith(PUBLISHED_PREFIX) || !type) return next();
        try {
          const data = fileOf(path);
          res.setHeader('Content-Type', type);
          res.setHeader('Cache-Control', 'no-cache');
          res.end(data);
        } catch (error) {
          if (!(error instanceof AudioBuildError)) throw error;
          server.config.logger.error(error.message);
          res.statusCode = 404;
          res.end();
        }
      });
    },
  };
}
