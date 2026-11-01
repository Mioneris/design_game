import { describe, expect, it, vi } from 'vitest';
import { RuntimeState } from '../../src/application/runtime-state';
import { BRIDGE_EVENT } from '../../src/infrastructure/bridge/bridge-like';
import { BridgePlatform } from '../../src/infrastructure/bridge/bridge-platform';
import type { SaveStore } from '../../src/ports';
import { FakeBridge } from '../helpers/fake-bridge';

const store: SaveStore = {
  load: () => Promise.resolve('saved'),
  save: vi.fn(() => Promise.resolve()),
  clear: () => Promise.resolve(),
};

function setup(configure: (bridge: FakeBridge) => void = () => undefined) {
  const bridge = new FakeBridge();
  configure(bridge);
  return { bridge, platform: new BridgePlatform(bridge, store) };
}

describe('BridgePlatform', () => {
  it('sends game_ready once, however often the scenes ask', () => {
    const { bridge, platform } = setup();
    platform.gameReady();
    platform.gameReady();
    expect(bridge.messages).toEqual(['game_ready']);
  });

  it('firstFrameReady has no Bridge counterpart and sends nothing', () => {
    const { bridge, platform } = setup();
    platform.firstFrameReady();
    expect(bridge.messages).toEqual([]);
  });

  it('a failing game_ready does not reach the game', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { bridge, platform } = setup();
    bridge.platform.sendMessage = () => Promise.reject(new Error('no'));
    expect(() => platform.gameReady()).not.toThrow();
    await Promise.resolve();
    await Promise.resolve();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('turns the pause event into pause and resume', () => {
    const { bridge, platform } = setup();
    const pause = vi.fn();
    const resume = vi.fn();
    platform.onPause(pause);
    platform.onResume(resume);
    bridge.emit(BRIDGE_EVENT.pauseState, true);
    expect(pause).toHaveBeenCalledTimes(1);
    expect(resume).not.toHaveBeenCalled();
    bridge.emit(BRIDGE_EVENT.pauseState, false);
    expect(resume).toHaveBeenCalledTimes(1);
    expect(pause).toHaveBeenCalledTimes(1);
  });

  it('a pause already on when the game subscribes is delivered', async () => {
    const { platform } = setup((b) => (b.isPaused = true));
    const pause = vi.fn();
    platform.onPause(pause);
    await Promise.resolve();
    expect(pause).toHaveBeenCalledTimes(1);
  });

  it('reads the audio state at start and follows its changes', () => {
    const { bridge, platform } = setup((b) => (b.isAudioEnabled = false));
    expect(platform.isAudioEnabled()).toBe(false);
    const listener = vi.fn();
    platform.onAudioEnabledChange(listener);
    bridge.emit(BRIDGE_EVENT.audioState, true);
    expect(listener).toHaveBeenCalledWith(true);
  });

  it('unsubscribing detaches the Bridge listener', () => {
    const { bridge, platform } = setup();
    const off = platform.onPause(vi.fn());
    expect(bridge.listenerCount(BRIDGE_EVENT.pauseState)).toBe(1);
    off();
    expect(bridge.listenerCount(BRIDGE_EVENT.pauseState)).toBe(0);
  });

  it('takes the language from platform.language, once; none when empty', () => {
    const { bridge, platform } = setup((b) => (b.language = 'ru'));
    expect(platform.getLanguage()).toBe('ru');
    bridge.language = 'en';
    expect(platform.getLanguage()).toBe('ru');
    expect(setup((b) => (b.language = '')).platform.getLanguage()).toBeNull();
  });

  it('drives RuntimeState: audio off at start means no sound, the language is the platform one', () => {
    const { bridge, platform } = setup((b) => {
      b.isAudioEnabled = false;
      b.language = 'ru';
    });
    const runtime = new RuntimeState(platform);
    expect(runtime.current).toEqual({ paused: false, audioEnabled: false, language: 'ru' });
    bridge.emit(BRIDGE_EVENT.pauseState, true);
    expect(runtime.current.paused).toBe(true);
    bridge.emit(BRIDGE_EVENT.audioState, true);
    expect(runtime.current.audioEnabled).toBe(true);
  });

  it('saveData and loadData go through the SaveStore', async () => {
    const { platform } = setup();
    await platform.saveData('x');
    expect(store.save).toHaveBeenCalledWith('x');
    expect(await platform.loadData()).toBe('saved');
  });
});
