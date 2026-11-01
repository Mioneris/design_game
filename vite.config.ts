import { resolve } from 'node:path';
import playgamaBridge from '@playgama/bridge/vite';
import { defineConfig } from 'vitest/config';
import { artPlugin } from './tools/vite-plugin-art.mjs';
import { audioPlugin } from './tools/vite-plugin-audio.mjs';

export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [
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
