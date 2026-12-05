import Phaser from 'phaser';
import { guardGame } from './freeze-guard';
import type { GameContext } from './game-context';
import { markLoad } from './load-marks';
import { bindPageLifecycle } from './page-lifecycle';
import { bindRuntimeToGame } from './runtime-binding';
import { BootScene } from './scenes/boot-scene';
import { HubScene } from './scenes/hub-scene';
import { PreloadScene } from './scenes/preload-scene';
import { RoomScene } from './scenes/room-scene';
import { SoundScene } from './scenes/sound-scene';
import { SceneKey } from './scene-keys';

/**
 * iOS Safari zooms the page by a pinch whatever the viewport says (`touch-action` covers the
 * newer versions); its non-standard gesture events are cancelled for the older ones.
 */
function blockPageZoom(): void {
  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
    document.addEventListener(type, (event) => event.preventDefault(), { passive: false });
  }
}

export function createGame(parent: string, context: GameContext): Phaser.Game {
  blockPageZoom();
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    // Р8a: the canvas covers the window (index.html stretches it to 100%); its pixels are planned
    // by the viewport (DPR, the frame's zoom cap, the pixel budget), not by Phaser's Scale.FIT.
    width: context.viewport.canvas.width,
    height: context.viewport.canvas.height,
    backgroundColor: '#6fa86a',
    // Two touch pointers (the default is one): the pinch of the room camera needs two fingers.
    input: { activePointers: 2 },
    scale: {
      mode: Phaser.Scale.NONE,
      autoCenter: Phaser.Scale.NO_CENTER,
    },
    scene: [
      new BootScene(),
      new PreloadScene(context),
      new HubScene(context),
      new RoomScene(context),
      new SoundScene(context),
    ],
  });
  // The sound comes after the player can play (Р6a): it never holds up game_ready.
  void context.gameReady.then(() => game.scene.run(SceneKey.Sound));

  // One broken frame must not stop the loop for good; a lost GPU context reloads with the save.
  guardGame(game, {
    save: () => {
      context.session.saveNow();
      return context.flushSave();
    },
    reloads: context.reloads,
    showErrors: __DEV_PANEL__,
  });

  // firstFrameReady: the first frame has actually been rendered.
  game.events.once(Phaser.Core.Events.POST_RENDER, () => {
    markLoad('first-frame');
    context.platform.firstFrameReady();
  });
  context.viewport.bindCanvas(({ width, height }) => game.scale.resize(width, height));
  bindRuntimeToGame(game, context.runtime);
  bindPageLifecycle(context.session);
  return game;
}
