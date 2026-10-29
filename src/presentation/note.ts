import type Phaser from 'phaser';
import { INK } from './layout';
import type { UiKit } from './ui-kit';

const FADE_IN_MS = 160;
const FADE_OUT_MS = 300;
const PAD_X = 14;
const PAD_Y = 8;
const LINE_GAP = 4;
const MAX_WIDTH = 320;
const INK_HEX = Number.parseInt(INK.slice(1), 16);

/**
 * A short note over the scene: a dark pill with one or two lines that fades by itself. It tells the
 * player about an ad that did not pay out and announces a finished house. A new note replaces the
 * one still on screen.
 */
export class Note {
  private current: Phaser.GameObjects.Container | null = null;
  private timer: Phaser.Time.TimerEvent | null = null;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly kit: UiKit,
    private readonly x: number,
    private readonly y: number,
    private readonly depth = 600,
  ) {}

  /** The first line is bold; `holdMs` is how long the note stays once it is up. */
  show(lines: readonly string[], holdMs: number): void {
    this.clear();
    const texts = lines.map((line, index) =>
      this.kit
        .text(0, 0, line, {
          fontSize: index === 0 ? '14px' : '12px',
          fontStyle: index === 0 ? 'bold' : 'normal',
          color: '#ffffff',
          align: 'center',
          wordWrap: { width: MAX_WIDTH - 2 * PAD_X },
        })
        .setOrigin(0.5, 0),
    );
    const width = Math.min(MAX_WIDTH, Math.max(...texts.map((text) => text.width)) + 2 * PAD_X);
    const height =
      texts.reduce((sum, text) => sum + text.height, 0) + LINE_GAP * (texts.length - 1) + 2 * PAD_Y;
    const back = this.scene.add.graphics();
    back.fillStyle(INK_HEX, 0.92).fillRoundedRect(-width / 2, -height / 2, width, height, 12);
    let top = -height / 2 + PAD_Y;
    for (const text of texts) {
      text.setY(top);
      top += text.height + LINE_GAP;
    }
    const container = this.scene.add
      .container(this.x, this.y, [back, ...texts])
      .setDepth(this.depth)
      .setAlpha(0);
    this.current = container;
    this.scene.tweens.add({ targets: container, alpha: 1, duration: FADE_IN_MS });
    this.timer = this.scene.time.delayedCall(holdMs, () => {
      this.scene.tweens.add({
        targets: container,
        alpha: 0,
        duration: FADE_OUT_MS,
        onComplete: () => {
          container.destroy();
          if (this.current === container) this.current = null;
        },
      });
    });
  }

  clear(): void {
    this.timer?.remove();
    this.timer = null;
    this.current?.destroy();
    this.current = null;
  }

  destroy(): void {
    this.clear();
  }
}
