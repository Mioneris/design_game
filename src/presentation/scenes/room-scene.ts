import Phaser from 'phaser';
import type { GameContext } from '../game-context';
import { BASE_HEIGHT, BASE_WIDTH, TEXTURE_SCALE } from '../layout';
import { SceneKey } from '../scene-keys';
import { PLATE_TEXTURE } from './preload-scene';

const TEXT_STYLE: Phaser.Types.GameObjects.Text.TextStyle = {
  fontFamily: 'sans-serif',
  color: '#3b2a14',
  align: 'center',
  resolution: TEXTURE_SCALE,
};

/** Placeholder room: draws state and counts taps; no game logic lives here. */
export class RoomScene extends Phaser.Scene {
  private title!: Phaser.GameObjects.Text;
  private hint!: Phaser.GameObjects.Text;
  private counter!: Phaser.GameObjects.Text;
  private taps = 0;
  private unsubscribe: (() => void) | null = null;

  constructor(private readonly context: GameContext) {
    super(SceneKey.Room);
  }

  create(): void {
    const cx = BASE_WIDTH / 2;
    this.add.image(cx, BASE_HEIGHT / 2, PLATE_TEXTURE).setScale(1 / TEXTURE_SCALE);
    this.title = this.add.text(cx, 250, '', { ...TEXT_STYLE, fontSize: '28px' }).setOrigin(0.5);
    this.hint = this.add.text(cx, 320, '', { ...TEXT_STYLE, fontSize: '16px' }).setOrigin(0.5);
    this.counter = this.add.text(cx, 370, '', { ...TEXT_STYLE, fontSize: '20px' }).setOrigin(0.5);

    this.input.on(Phaser.Input.Events.POINTER_DOWN, () => {
      this.taps += 1;
      this.refreshTexts();
    });

    this.refreshTexts();
    this.unsubscribe = this.context.runtime.subscribe(() => this.refreshTexts());
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.unsubscribe?.());

    // gameReady: Room is created and input is wired; wait for it to be on screen.
    this.game.events.once(Phaser.Core.Events.POST_RENDER, () => this.context.platform.gameReady());
  }

  private refreshTexts(): void {
    const t = this.context.translate();
    const { paused } = this.context.runtime.current;
    this.title.setText(t('room.placeholder.title'));
    this.hint.setText(paused ? t('room.placeholder.paused') : t('room.placeholder.tapHint'));
    this.counter.setText(t('room.placeholder.taps', { count: this.taps }));
  }
}
