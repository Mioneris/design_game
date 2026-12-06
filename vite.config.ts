import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import playgamaBridge from '@playgama/bridge/vite';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { artPlugin } from './tools/vite-plugin-art.mjs';
import { audioPlugin } from './tools/vite-plugin-audio.mjs';

/** The build's version (package.json), shipped as `__GAME_VERSION__` for analytics (Р6c). */
const GAME_VERSION = (
  JSON.parse(readFileSync(resolve(import.meta.dirname, 'package.json'), 'utf8')) as {
    version: string;
  }
).version;

/**
 * The page shows the name of the game before any script runs (`<title>`, the splash): it is taken
 * from the one i18n key the game uses (`game.title`, EN only), so a rename is one edit (rule 3.5.1).
 */
function gameTitlePlugin(): Plugin {
  const en = resolve(import.meta.dirname, 'src/content/i18n/en.json');
  return {
    name: 'room-flip-game-title',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        const title = (JSON.parse(readFileSync(en, 'utf8')) as Record<string, string>)[
          'game.title'
        ];
        if (!title) throw new Error('src/content/i18n/en.json: "game.title" is missing');
        const escaped = title.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        // Р8d: the splash takes the frame of the mode the game will open in (layout.json).
        const layout = JSON.parse(
          readFileSync(resolve(import.meta.dirname, 'src/content/layout.json'), 'utf8'),
        ) as { mode: { landscapeAt: number } };
        const at = Math.round(layout.mode.landscapeAt * 1000);
        return html.replaceAll('%GAME_TITLE%', escaped).replaceAll('%LANDSCAPE_AT%', `${at}/1000`);
      },
    },
  };
}

/**
 * Р6a: the font files are asked for by the page at once; the game's script would ask for them
 * only after it has come in (Fast 3G: seconds later). Build only: dev serves them as they come.
 */
function fontPreloadPlugin(): Plugin {
  return {
    name: 'room-flip-font-preload',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(_html, ctx) {
        return Object.keys(ctx.bundle ?? {})
          .filter((file) => file.endsWith('.woff2'))
          .map((file) => ({
            tag: 'link',
            attrs: {
              rel: 'preload',
              href: `./${file}`,
              as: 'font',
              type: 'font/woff2',
              crossorigin: 'anonymous',
            },
            injectTo: 'head' as const,
          }));
      },
    },
  };
}

export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [
    gameTitlePlugin(),
    fontPreloadPlugin(),
    artPlugin(),
    audioPlugin(),
    // Release only (R1): the Bridge script is copied into dist and put first in <head>, no CDN.
    // Dev and preview run on the Dev* adapters and do not load it.
    ...(mode === 'production' ? [playgamaBridge({ mode: 'local' })] : []),
  ],
  define: {
    // Dev panel ships in dev server and preview builds only (T17).
    __DEV_PANEL__: JSON.stringify(mode !== 'production'),
    // The version of the build for analytics (Р6c): one source, package.json.
    __GAME_VERSION__: JSON.stringify(GAME_VERSION),
  },
  build: {
    target: 'es2022',
    rollupOptions: {
      // /gallery/ ships in the preview build only (T18, T21); /spike/ is dev-only and never built.
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        ...(mode === 'preview'
          ? { gallery: resolve(import.meta.dirname, 'gallery/index.html') }
          : {}),
      },
      // Release: the Bridge adapters, behind a dynamic import (the dev build has its own), come in
      // the one script: two more requests in a row cost a second on Fast 3G (Р6a, load-audit).
      ...(mode === 'production' ? { output: { codeSplitting: false } } : {}),
    },
    chunkSizeWarningLimit: 1800,
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts', 'src/**/*.test.ts'],
  },
}));
