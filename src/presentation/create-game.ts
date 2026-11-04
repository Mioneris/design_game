import Phaser from 'phaser';
import { guardGame } from './freeze-guard';
import type { GameContext } from './game-context';
import { CANVAS_HEIGHT, CANVAS_WIDTH } from './layout';
import { markLoad } from './load-marks';
import { PageBackdrop } from './page-backdrop';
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
    width: CANVAS_WIDTH,
    height: CANVAS_HEIGHT,
    backgroundColor: '#6fa86a',
    // Two touch pointers (the default is one): the pinch of the room camera needs two fingers.
    input: { activePointers: 2 },
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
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
  bindRuntimeToGame(game, context.runtime);
  bindPageLifecycle(context.session);
  // Beside the 360 x 640 frame the page continues the scene's colours (Ф12 «Фон за кадром»).
  new PageBackdrop(game, context.feel);
  return game;
}
