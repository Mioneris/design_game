import { describe, expect, it, vi } from 'vitest';
import { ReadySignalPlatform } from '../src/application/ready-signal-platform';
import { DevPlatform } from '../src/infrastructure/dev/dev-platform';
import type { SaveStore } from '../src/ports';
import { startupHints } from '../tools/vite-plugin-art.mjs';

const store: SaveStore = {
  load: () => Promise.resolve('saved'),
  save: () => Promise.resolve(),
  clear: () => Promise.resolve(),
};

describe('ReadySignalPlatform (Р6a: the sound waits for game_ready)', () => {
  it('resolves `ready` only once gameReady has gone to the platform', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => undefined);
    const inner = new DevPlatform(store);
    const sent = vi.spyOn(inner, 'gameReady');
    const platform = new ReadySignalPlatform(inner);
    let ready = false;
    void platform.ready.then(() => (ready = true));
    platform.firstFrameReady();
    await Promise.resolve();
    expect(ready).toBe(false);
    platform.gameReady();
    await Promise.resolve();
    expect(sent).toHaveBeenCalledTimes(1);
    expect(ready).toBe(true);
  });

  it('passes everything else through', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => undefined);
    const inner = new DevPlatform(store);
    const platform = new ReadySignalPlatform(inner);
    const paused = vi.fn();
    platform.onPause(paused);
    inner.simulatePause();
    expect(paused).toHaveBeenCalledTimes(1);
    expect(platform.isAudioEnabled()).toBe(inner.isAudioEnabled());
    expect(await platform.loadData()).toBe('saved');
  });
});

describe('startupHints (Р6a)', () => {
  it('hints the art manifest only: the atlases are not taken from the preload cache by Phaser', () => {
    const files = [
      { path: 'art/manifest.json', data: Buffer.from('{"atlases":[]}') },
      { path: 'art/ui.json', data: Buffer.from('{}') },
    ];
    expect(startupHints(files)).toEqual([
      {
        tag: 'link',
        attrs: {
          rel: 'preload',
          href: './art/manifest.json',
          as: 'fetch',
          crossorigin: 'anonymous',
        },
        injectTo: 'head',
      },
    ]);
    expect(startupHints([])).toEqual([]);
  });
});
