import { describe, expect, it, vi } from 'vitest';
import { RuntimeState } from '../src/application/runtime-state';
import { DevPlatform } from '../src/infrastructure/dev/dev-platform';
import type { SaveStore } from '../src/ports';

const memoryStore: SaveStore = {
  load: () => Promise.resolve(null),
  save: () => Promise.resolve(),
  clear: () => Promise.resolve(),
};

function setup(browserLanguage: string | null = 'en-US') {
  vi.spyOn(console, 'info').mockImplementation(() => undefined);
  const platform = new DevPlatform(memoryStore);
  return { platform, runtime: new RuntimeState(platform, browserLanguage) };
}

describe('RuntimeState', () => {
  it('starts from the platform state', () => {
    const { runtime } = setup('ru');
    expect(runtime.current).toEqual({ paused: false, audioEnabled: true, language: 'ru' });
  });

  it('follows pause, resume and audio events and notifies listeners', () => {
    const { platform, runtime } = setup();
    const listener = vi.fn();
    runtime.subscribe(listener);

    platform.simulatePause();
    platform.setAudioEnabled(false);
    platform.simulateResume();

    expect(runtime.current).toEqual({ paused: false, audioEnabled: false, language: 'en' });
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it('does not notify when nothing changed', () => {
    const { platform, runtime } = setup();
    const listener = vi.fn();
    runtime.subscribe(listener);
    platform.simulateResume();
    platform.setAudioEnabled(true);
    expect(listener).not.toHaveBeenCalled();
  });

  it('resolves language: SDK, then browser, then en', () => {
    const { platform, runtime } = setup('ru-RU');
    expect(runtime.current.language).toBe('ru');
    platform.setLanguage('en');
    expect(runtime.current.language).toBe('en');
    platform.setLanguage(null);
    expect(runtime.current.language).toBe('ru');
  });

  it('stops after dispose', () => {
    const { platform, runtime } = setup();
    runtime.dispose();
    platform.simulatePause();
    expect(runtime.current.paused).toBe(false);
  });
});
