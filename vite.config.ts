import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import playgamaBridge from '@playgama/bridge/vite';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { artPlugin } from './tools/vite-plugin-art.mjs';
import { audioPlugin } from './tools/vite-plugin-audio.mjs';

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
        return html.replaceAll('%GAME_TITLE%', escaped);
      },
    },
  };
}

export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [
    gameTitlePlugin(),
    artPlugin(),
    audioPlugin(),
    // Release only (R1): the Bridge script is copied into dist and put first in <head>, no CDN.
    // Dev and preview run on the Dev* adapters and do not load it.
    ...(mode === 'production' ? [playgamaBridge({ mode: 'local' })] : []),
  ],
  define: {
    // Dev panel ships in dev server and preview builds only (T17).
    __DEV_PANEL__: JSON.stringify(mode !== 'production'),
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
    },
    chunkSizeWarningLimit: 1600,
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts', 'src/**/*.test.ts'],
  },
}));
