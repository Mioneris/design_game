import { describe, expect, it, vi } from 'vitest';
import { RuntimeState } from '../src/application/runtime-state';
import { DevPlatform } from '../src/infrastructure/dev/dev-platform';
import type { SaveStore } from '../src/ports';

const memoryStore: SaveStore = {
  load: () => Promise.resolve(null),
  save: () => Promise.resolve(),
  clear: () => Promise.resolve(),
};

function setup(sdkLanguage: string | null = null) {
  vi.spyOn(console, 'info').mockImplementation(() => undefined);
  const platform = new DevPlatform(memoryStore);
  platform.setLanguage(sdkLanguage);
  return { platform, runtime: new RuntimeState(platform) };
}

describe('RuntimeState', () => {
  it('starts from the platform state', () => {
    const { runtime } = setup('ru');
    expect(runtime.current).toEqual({ paused: false, audioEnabled: true, language: 'ru' });
    expect(setup().runtime.current.language).toBe('en');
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

  it('resolves language: SDK, then en (the browser is never asked, R3)', () => {
    const { platform, runtime } = setup('ru-RU');
    expect(runtime.current.language).toBe('ru');
    platform.setLanguage('en');
    expect(runtime.current.language).toBe('en');
    platform.setLanguage(null);
    expect(runtime.current.language).toBe('en');
  });

  describe('with the settings of the player', () => {
    it('sound is on only when the platform and the player both allow it', () => {
      const { platform } = setup();
      const runtime = new RuntimeState(platform, { sound: false, language: null });
      expect(runtime.current.audioEnabled).toBe(false);
      runtime.applySettings({ sound: true, language: null });
      expect(runtime.current.audioEnabled).toBe(true);
      platform.setAudioEnabled(false);
      expect(runtime.current.audioEnabled).toBe(false);
      platform.setAudioEnabled(true);
      expect(runtime.current.audioEnabled).toBe(true);
    });

    it('a language picked by hand wins over the platform, null gives it back', () => {
      const { platform } = setup('ru');
      const runtime = new RuntimeState(platform, { sound: true, language: 'en' });
      expect(runtime.current.language).toBe('en');
      platform.setLanguage('ru');
      expect(runtime.current.language).toBe('en');
      runtime.applySettings({ sound: true, language: null });
      expect(runtime.current.language).toBe('ru');
    });

    it('notifies on a change of settings that shows, and only then', () => {
      const { runtime } = setup();
      const listener = vi.fn();
      runtime.subscribe(listener);
      runtime.applySettings({ sound: true, language: null });
      expect(listener).not.toHaveBeenCalled();
      runtime.applySettings({ sound: false, language: null });
      runtime.applySettings({ sound: false, language: 'ru' });
      expect(listener).toHaveBeenCalledTimes(2);
    });
  });

  it('stops after dispose', () => {
    const { platform, runtime } = setup();
    runtime.dispose();
    platform.simulatePause();
    expect(runtime.current.paused).toBe(false);
  });
});
