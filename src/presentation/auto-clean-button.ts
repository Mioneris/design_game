import type Phaser from 'phaser';
import type { FeelSettings } from '../application/feel';
import type { RoomGrid } from './room-grid';
import { growHit, onTap, type UiKit } from './ui-kit';

/** The resting pulse is one ring this long; how often it comes is `autoCleanPulseMs`. */
const RING_MS = 600;
const HIDE_MS = 200;
/** Pop-in: from this scale it overshoots to `POP_PEAK` and settles at 1. */
const POP_FROM = 0.6;
const POP_PEAK = 1.08;
/** The `icon-ad` badge over the button, as on the result screen's "×2": scale and offset from the button's centre. */
const BADGE = { scale: 0.72, x: 13, y: 14 };
const PRESS_SCALE = 0.92;
const PRESS_MS = 140;
const LABEL_FONT_PX = 13;

export interface AutoCleanDeps {
  readonly feel: FeelSettings;
  readonly onTap: () => void;
  /** Where the button stands and on which side its caption shows (the room grid's). */
  readonly spot: RoomGrid['autoClean'];
}

/**
 * The button that cleans the room for a rewarded ad (TZ, «Реклама»; STYLE §20): a round gold button
 * with a broom and the ad badge, where "+" stands once the camera takes part. It only draws and
 * reports the tap: when it shows, and what the ad earns, is decided elsewhere.
 */
export class AutoCleanButton {
  readonly root: Phaser.GameObjects.Container;
  private readonly body: Phaser.GameObjects.Container;
  private readonly ring: Phaser.GameObjects.Arc;
  private readonly label: Phaser.GameObjects.Container;
  private pulse: Phaser.Time.TimerEvent | null = null;
  private shown = false;

  constructor(
    private readonly scene: Phaser.Scene,
    kit: UiKit,
    private readonly deps: AutoCleanDeps,
    labelText: string,
  ) {
    const spec = deps.spot;
    const broom = kit.image('btn-clean', 0, 0);
    const badge = kit.image('icon-ad', BADGE.x, BADGE.y);
    badge.setScale(badge.scaleX * BADGE.scale);
    this.ring = scene.add
      .circle(0, 1, 21, 0xffffff, 0)
      .setStrokeStyle(3, 0xffc83d, 0.6)
      .setAlpha(0);
    this.body = scene.add.container(0, 0, [this.ring, broom, badge]);
    const pill = kit.button({
      id: 'counter-pill',
      x: 0,
      y: 0,
      width: spec.label.w,
      label: labelText,
      fontSize: LABEL_FONT_PX,
      color: '#2f1f4d',
    });
    this.label = pill.container;
    // Portrait: the caption to the left of the button; landscape (the client's column): to the right.
    const side = spec.label.side === 'left' ? -1 : 1;
    this.label.setPosition(side * (22 + spec.label.gap + spec.label.w / 2), 0).setAlpha(0);
    this.root = scene.add.container(spec.x, spec.y, [this.label, this.body]);
    this.root.setVisible(false);
    // The target is the button's picture (44 × 47), grown to 44 × 44 at least.
    growHit(broom, { minW: 44, minH: 44 });
    onTap(
      broom,
      () => this.deps.onTap(),
      (down) => this.press(down),
    );
  }

  /** Pops in; `withLabel` also shows the caption for `labelMs` (the first time in an order). */
  show(withLabel: boolean, labelMs: number): void {
    if (this.shown) return;
    this.shown = true;
    const { feel } = this.deps;
    const pop = feel.get('autoCleanPopMs');
    this.scene.tweens.killTweensOf(this.root);
    this.root.setVisible(true).setAlpha(1);
    if (pop > 0) {
      this.body.setScale(POP_FROM).setAlpha(0.7);
      this.scene.tweens.chain({
        targets: this.body,
        tweens: [
          { scale: POP_PEAK, alpha: 1, duration: pop * 0.6, ease: 'Sine.easeOut' },
          { scale: 1, duration: pop * 0.4, ease: 'Sine.easeInOut' },
        ],
      });
    } else this.body.setScale(1).setAlpha(1);
    if (withLabel) {
      this.scene.tweens.add({ targets: this.label, alpha: 1, duration: pop || 1 });
      this.scene.time.delayedCall(labelMs, () => {
        if (this.label.scene)
          this.scene.tweens.add({ targets: this.label, alpha: 0, duration: HIDE_MS });
      });
    }
    this.pulse = this.scene.time.addEvent({
      delay: feel.get('autoCleanPulseMs'),
      loop: true,
      callback: () => this.ringOnce(),
    });
  }

  hide(): void {
    if (!this.shown) return;
    this.shown = false;
    this.pulse?.remove();
    this.pulse = null;
    this.scene.tweens.killTweensOf([this.label, this.ring, this.body]);
    this.scene.tweens.add({
      targets: this.root,
      alpha: 0,
      duration: HIDE_MS,
      onComplete: () => this.root.setVisible(false),
    });
  }

  get visible(): boolean {
    return this.shown;
  }

  destroy(): void {
    this.pulse?.remove();
    this.scene.tweens.killTweensOf([this.root, this.label, this.ring, this.body]);
    this.root.destroy();
  }

  private ringOnce(): void {
    this.ring.setScale(1).setAlpha(0.6);
    this.scene.tweens.add({ targets: this.ring, scale: 27 / 21, alpha: 0, duration: RING_MS });
  }

  private press(down: boolean): void {
    this.scene.tweens.add({
      targets: this.body,
      scale: down ? PRESS_SCALE : 1,
      duration: PRESS_MS,
    });
  }
}
