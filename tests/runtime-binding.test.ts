import type Phaser from 'phaser';
import { describe, expect, it, vi } from 'vitest';
import { RuntimeState } from '../src/application/runtime-state';
import { DevPlatform } from '../src/infrastructure/dev/dev-platform';
import { bindRuntimeToGame } from '../src/presentation/runtime-binding';
import type { SaveStore } from '../src/ports';

const memoryStore: SaveStore = {
  load: () => Promise.resolve(null),
  save: () => Promise.resolve(),
  clear: () => Promise.resolve(),
};

function setup(runningScenes: string[]) {
  vi.spyOn(console, 'info').mockImplementation(() => undefined);
  const game = {
    scene: {
      getScenes: vi.fn(() => runningScenes.map((key) => ({ scene: { key } }))),
      pause: vi.fn(),
      resume: vi.fn(),
    },
    sound: { setMute: vi.fn(), pauseAll: vi.fn(), resumeAll: vi.fn() },
  };
  const platform = new DevPlatform(memoryStore);
  const runtime = new RuntimeState(platform);
  bindRuntimeToGame(game as unknown as Phaser.Game, runtime);
  return { game, platform };
}

describe('bindRuntimeToGame', () => {
  it('SDK pause pauses every running scene and all sounds, resume restores them', () => {
    const { game, platform } = setup(['Room', 'Ui']);

    platform.simulatePause();
    expect(game.scene.pause.mock.calls).toEqual([['Room'], ['Ui']]);
    expect(game.sound.pauseAll).toHaveBeenCalledTimes(1);

    platform.simulateResume();
    expect(game.scene.resume.mock.calls).toEqual([['Room'], ['Ui']]);
    expect(game.sound.resumeAll).toHaveBeenCalledTimes(1);
  });

  it('mirrors the SDK audio flag onto the sound manager mute', () => {
    const { game, platform } = setup(['Room']);
    expect(game.sound.setMute).toHaveBeenLastCalledWith(false);
    platform.setAudioEnabled(false);
    expect(game.sound.setMute).toHaveBeenLastCalledWith(true);
  });

  it('does not pause twice on repeated pause events', () => {
    const { game, platform } = setup(['Room']);
    platform.simulatePause();
    platform.simulatePause();
    expect(game.scene.pause).toHaveBeenCalledTimes(1);
  });
});

describe('wakeGame (Р6a)', () => {
  it('after an ad the runtime wakes the game: focus for the loop and the sound, a slept loop woken', async () => {
    const { wakeGame } = await import('../src/presentation/runtime-binding');
    const game = {
      hasFocus: false,
      events: { emit: vi.fn() },
      loop: { started: true, running: false, wake: vi.fn() },
    };
    const focus = vi.fn();
    vi.stubGlobal('window', { focus });
    wakeGame(game as unknown as Phaser.Game);
    vi.unstubAllGlobals();
    expect(game.events.emit).toHaveBeenCalledWith('focus');
    expect(game.loop.wake).toHaveBeenCalledTimes(1);
    expect(focus).toHaveBeenCalled();
  });
});

describe('wakeGame with the focus still there', () => {
  it('sends no focus: the clock is not restarted for nothing', async () => {
    const { wakeGame } = await import('../src/presentation/runtime-binding');
    const game = {
      hasFocus: true,
      events: { emit: vi.fn() },
      loop: { started: true, running: true, wake: vi.fn() },
    };
    vi.stubGlobal('window', { focus: vi.fn() });
    wakeGame(game as unknown as Phaser.Game);
    vi.unstubAllGlobals();
    expect(game.events.emit).not.toHaveBeenCalled();
    expect(game.loop.wake).not.toHaveBeenCalled();
  });
});
