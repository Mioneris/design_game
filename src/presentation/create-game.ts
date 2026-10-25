import Phaser from 'phaser';
import type { GameContext } from './game-context';
import { CANVAS_HEIGHT, CANVAS_WIDTH } from './layout';
import { bindRuntimeToGame } from './runtime-binding';
import { BootScene } from './scenes/boot-scene';
import { PreloadScene } from './scenes/preload-scene';
import { RoomScene } from './scenes/room-scene';

export function createGame(parent: string, context: GameContext): Phaser.Game {
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    width: CANVAS_WIDTH,
    height: CANVAS_HEIGHT,
    backgroundColor: '#6fa86a',
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
    },
    scene: [new BootScene(), new PreloadScene(context), new RoomScene(context)],
  });

  // firstFrameReady: the first frame has actually been rendered.
  game.events.once(Phaser.Core.Events.POST_RENDER, () => context.platform.firstFrameReady());
  bindRuntimeToGame(game, context.runtime);
  return game;
}
