import Phaser from 'phaser';
import type { FeelSettings } from '../application/feel';
import type { ParcelKind } from '../application/parcel-kind';
import type { AudioService } from './audio';
import type { Point } from './camera-math';
import type { ParcelArt } from './parcel-art';
import { bubblesDone, fallDurationMs, fallPose, type FallSpec } from './parcel-math';
import {
  hurriedCue,
  nearestBubble,
  openPose,
  OPEN_CUES,
  partIds,
  type OpenPose,
} from './parcel-open';

/** The smallest touch target, screen px (docs/FEEL.md): the whole packaging, never less than this. */
const MIN_TARGET = 44;
/** The flash of a popped bubble grows from the first to the second scale while it fades (STYLE §19.4). */
const FLASH_FROM = 0.5;
const FLASH_TO = 1.4;
/** After the last bubble the wrap tears this much later, ms: the last flash is seen first. */
const TEAR_DELAY_MS = 60;
/** A parcel opened in a hurry vanishes in this long, ms. */
const HURRIED_FADE_MS = 120;
/** The gold of a gift's parcel: the packaging is tinted, so no art of its own is needed. */
const GOLD_TINT = 0xffd35a;
const SPARK_STEP_MS = 100;

export interface ParcelSpec {
  readonly kind: ParcelKind;
  /** The anchor of the packaging (the back corner of its footprint), in the parent's coordinates. */
  readonly at: Point;
  readonly scale: number;
  /** The picture of a long box's band (what is inside: rug, curtains, boards, bricks). */
  readonly band?: string | null;
  /** Where the bubbles of the bubble wrap sit, against the anchor, art px. */
  readonly bubbles: readonly (readonly [number, number])[];
  /**
   * The golden parcel of an ad's gift (TZ, «Награда за ролик»): gilded, and when it opens it
   * sparkles: `bursts` puffs, each shown by `burst` at a point of the scene (base px).
   */
  readonly gold?: { readonly bursts: number; readonly burst: (x: number, y: number) => void };
}

export interface ParcelPlay {
  /** The thing may be shown now: the packaging has opened (or was skipped). Called once. */
  readonly onOpened: () => void;
  /** The opened parcel rides to this point (parent coordinates) instead of fading where it is. */
  readonly stowTo?: Point;
  /** The ride is over (only with `stowTo`). */
  readonly onStowed?: () => void;
  /**
   * An order's parcel: it opens by itself at the impact and the opening lasts this long, ms (a tap
   * on it opens it at once). Unset: the parcel waits for a tap.
   */
  readonly autoOpenMs?: number;
}

type Phase = 'idle' | 'falling' | 'armed' | 'tearing' | 'opening' | 'gone';

/**
 * A parcel (TZ, «Распаковка при покупке» и «Доставка вещи в заказе»): it falls (the shadow grows,
 * an impact, one bounce), is opened by a tap (a bubble wrap by taps on its bubbles, the last of which tears it; in an order it
 * opens itself), and is gone. The packaging is opaque: the thing is not drawn in it and shows only
 * when the packaging has opened. It decides nothing about the game: the caller is told when the
 * thing may be shown (`onOpened`), and may open the parcel at once with `skip`.
 * Times and heights are `feel` values (parcel*), so the sliders of the dev panel act live.
 */
export class Parcel {
  readonly root: Phaser.GameObjects.Container;
  private readonly shadow: Phaser.GameObjects.Image;
  /** Lifted off the floor by the fall; the touch target rides with it. */
  private readonly body: Phaser.GameObjects.Container;
  /** The packaging itself: it squashes and shakes at the start of the opening. */
  private readonly skin: Phaser.GameObjects.Container;
  private readonly main: Phaser.GameObjects.Image;
  private readonly target: Phaser.GameObjects.Zone;
  private readonly parts = new Map<string, Phaser.GameObjects.Image>();
  /** The popped bubbles lie on the closed film until it tears. */
  private readonly bubbleMarks: Phaser.GameObjects.Image[] = [];
  private readonly flashes = new Set<Phaser.GameObjects.Image>();
  private readonly popped = new Set<number>();
  /** The shadow's scale at rest (the art's own), which `place` shrinks and grows. */
  private readonly shadowUnit: number;
  private phase: Phase = 'idle';
  private play: ParcelPlay | null = null;
  private fall: Phaser.Tweens.Tween | null = null;
  private opening: Phaser.Tweens.Tween | null = null;
  private shown: string;
  private revealed = false;
  private stowing = false;

  constructor(
    private readonly scene: Phaser.Scene,
    parent: Phaser.GameObjects.Container,
    private readonly art: ParcelArt,
    private readonly feel: FeelSettings,
    private readonly audio: AudioService,
    private readonly spec: ParcelSpec,
  ) {
    const { kind } = spec;
    this.shadow = art.image('parcel-shadow');
    this.shadowUnit = this.shadow.scaleX;
    this.shown = `${kind}-closed`;
    this.main = this.gild(art.image(this.shown));
    this.skin = scene.add.container(0, 0, [this.main]);
    this.body = scene.add.container(0, 0, [this.skin]);
    this.root = scene.add.container(spec.at.x, spec.at.y, [this.shadow, this.body]);
    this.root.setScale(spec.scale);
    parent.add(this.root);

    // Pieces that come off, in the order of the plan (the lid under the band).
    for (const id of partIds(kind, spec.band ?? null)) {
      if (id === '') continue;
      const part = this.gild(art.image(id));
      this.parts.set(id, part);
      this.body.add(part);
    }
    this.apply(openPose(kind, 0, spec.band ?? null));
    // The plan of a bubble wrap is the tear: until then the film stands whole and the scraps wait.
    if (kind === 'bubble') {
      this.main.setVisible(true);
      this.parts.forEach((part) => part.setVisible(false));
    }

    // The whole packaging is the target, never smaller than a finger.
    this.target = scene.add.zone(0, 0, 1, 1).setInteractive();
    this.body.add(this.target);
    this.target.on(Phaser.Input.Events.POINTER_DOWN, (pointer: Phaser.Input.Pointer) =>
      this.tap(pointer),
    );
    scene.events.on(Phaser.Scenes.Events.UPDATE, this.fit, this);
    // The scene's emitter outlives a restart: a parcel still finishing when the scene goes is let go too.
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, this.destroy, this);
    this.fit();
  }

  get active(): boolean {
    return this.phase !== 'gone';
  }

  /** A gift's packaging wears the gold; anything else is left as it is drawn. */
  private gild<T extends Phaser.GameObjects.Image>(item: T): T {
    if (this.spec.gold) item.setTint(GOLD_TINT);
    return item;
  }

  /** The target covers the picture of the packaging, grown to `MIN_TARGET` screen px where it is smaller. */
  private fit(): void {
    const matrix = this.root.getWorldTransformMatrix();
    const onScreen = Math.hypot(matrix.a, matrix.b) || 1;
    const { main } = this;
    const width = Math.max(main.displayWidth, MIN_TARGET / onScreen);
    const height = Math.max(main.displayHeight, MIN_TARGET / onScreen);
    const centre = {
      x: main.x + (0.5 - main.originX) * main.displayWidth,
      y: main.y + (0.5 - main.originY) * main.displayHeight,
    };
    if (this.target.width !== width || this.target.height !== height) {
      this.target.setSize(width, height);
    }
    this.target.setPosition(centre.x, centre.y);
  }

  /** Lets the parcel fall and, once it has landed, waits for the tap (or opens by itself in an order). */
  start(play: ParcelPlay): void {
    if (this.phase !== 'idle') return;
    this.play = play;
    this.phase = 'falling';
    const spec = this.fallSpec();
    const total = fallDurationMs(spec);
    this.audio.play('parcelFall');
    this.place(fallPose(0, spec));
    let landed = false;
    this.fall = this.scene.tweens.addCounter({
      from: 0,
      to: total,
      duration: total,
      onUpdate: (tween: Phaser.Tweens.Tween) => {
        const pose = fallPose(tween.getValue() ?? total, spec);
        this.place(pose);
        if (pose.landed && !landed) {
          landed = true;
          this.audio.play('parcelThud');
          this.arm();
        }
      },
      onComplete: () => this.place(fallPose(total, spec)),
    });
  }

  private fallSpec(): FallSpec {
    const { feel } = this;
    return {
      fallMs: feel.get('parcelFallMs'),
      height: feel.get('parcelFallHeight'),
      bounceMs: feel.get('parcelBounceMs'),
      bounceHeight: feel.get('parcelBounceHeight'),
    };
  }

  /** The body is `lift` above its rest; the shadow stays on the floor and grows. */
  private place(pose: { lift: number; shadow: number }): void {
    // The root is scaled with the parcel; a lift is in screen px.
    this.body.setY(-pose.lift / this.spec.scale);
    this.shadow.setScale(this.shadowUnit * pose.shadow).setAlpha(0.35 + 0.65 * pose.shadow);
  }

  private arm(): void {
    if (this.phase !== 'falling') return;
    this.phase = 'armed';
    const auto = this.play?.autoOpenMs;
    // An order's parcel opens at the impact; the opening is what takes the time (parcelAutoOpenMs).
    if (auto !== undefined) this.open(auto);
  }

  // --- the tap ---

  private tap(pointer: Phaser.Input.Pointer): void {
    const auto = this.play?.autoOpenMs !== undefined;
    if (this.phase === 'falling') {
      // In an order a tap does not wait for the landing; a catalog parcel is not open for taps in the air.
      if (auto) this.skip();
      return;
    }
    if (this.phase === 'opening') {
      if (auto) this.skip();
      return;
    }
    if (this.phase !== 'armed') return;
    if (this.spec.kind !== 'bubble') {
      this.open(this.feel.get('parcelOpenMs'));
      return;
    }
    const at = this.skin.getWorldTransformMatrix().applyInverse(pointer.worldX, pointer.worldY);
    this.pop(nearestBubble(this.spec.bubbles, this.popped, { x: at.x, y: at.y }));
  }

  /** Bubbles: a tap anywhere on the wrap pops the nearest one; the last one tears the wrap. */
  private pop(index: number | null): void {
    const spot = index === null ? undefined : this.spec.bubbles[index];
    if (index === null || !spot) return;
    this.popped.add(index);
    const [x, y] = spot;
    const mark = this.gild(this.art.image('bubble-popped')).setPosition(x, y);
    const flash = this.art.image('bubble-flash').setPosition(x, y);
    const unit = flash.scaleX;
    flash.setScale(unit * FLASH_FROM);
    this.bubbleMarks.push(mark);
    this.flashes.add(flash);
    this.skin.add([mark, flash]);
    this.scene.tweens.add({
      targets: flash,
      scaleX: unit * FLASH_TO,
      scaleY: unit * FLASH_TO,
      alpha: 0,
      duration: Math.max(1, this.feel.get('parcelPopMs')),
      ease: 'Sine.easeOut',
      onComplete: () => {
        this.flashes.delete(flash);
        flash.destroy();
      },
    });
    this.audio.play('bubblePop', (index % 3) * 60 - 60);
    if (bubblesDone(this.popped.size, this.spec.bubbles.length)) {
      // Nothing is left to tap: the wrap tears a moment later, after the flash has been seen.
      this.phase = 'tearing';
      this.scene.time.delayedCall(TEAR_DELAY_MS, () => {
        if (this.phase !== 'tearing') return;
        this.phase = 'armed';
        this.open(this.feel.get('parcelBubbleOpenMs'));
      });
    }
  }

  // --- opening ---

  /** Opens the parcel at once, wherever it is (a fall in the air included): the caller is in a hurry. */
  skip(): void {
    if (this.phase === 'gone' || this.phase === 'idle') return;
    if (this.phase === 'falling') {
      this.fall?.stop();
      this.fall = null;
      this.place(fallPose(Number.POSITIVE_INFINITY, this.fallSpec()));
      this.phase = 'armed';
    }
    if (this.phase === 'tearing') {
      // The tear is about to start: a hurry opens it now.
      this.phase = 'armed';
    }
    if (this.phase === 'opening') {
      // Already on its way: run it to the end now.
      this.opening?.stop();
      this.opening = null;
      this.complete(true);
      return;
    }
    this.phase = 'opening';
    this.complete(true);
  }

  private open(ms: number): void {
    if (this.phase !== 'armed' || !this.play) return;
    const { kind } = this.spec;
    this.phase = 'opening';
    const cues = OPEN_CUES[kind].map((cue) => ({ ...cue, done: false }));
    // A bubble wrap in an order has no popping to hear: one pop for its tear.
    if (kind === 'bubble' && this.popped.size === 0) this.audio.play('bubblePop');
    this.opening = this.scene.tweens.addCounter({
      from: 0,
      to: 1,
      duration: Math.max(1, ms),
      onUpdate: (tween: Phaser.Tweens.Tween) => {
        const progress = tween.getValue() ?? 0;
        for (const cue of cues) {
          if (cue.done || progress < cue.at) continue;
          cue.done = true;
          this.audio.play(cue.sound);
        }
        this.step(progress);
      },
      onComplete: () => {
        this.opening = null;
        this.complete(false);
      },
    });
  }

  /** The packaging at `progress` of its opening; the thing shows as the packaging reaches the open frame. */
  private step(progress: number): void {
    const pose = openPose(this.spec.kind, progress, this.spec.band ?? null);
    this.apply(pose);
    if (pose.revealed && !this.revealed) this.reveal(false);
  }

  private apply(pose: OpenPose): void {
    if (pose.body !== this.shown) {
      this.art.show(this.main, pose.body);
      this.shown = pose.body;
    }
    this.main.setVisible(pose.bodyVisible);
    this.skin.setScale(pose.sx, pose.sy).setX(pose.x);
    // The popped bubbles belong to the film: when it tears they go with it.
    this.bubbleMarks.forEach((mark) => mark.setVisible(pose.bodyVisible));
    for (const part of pose.parts) {
      this.parts
        .get(part.id)
        ?.setVisible(true)
        .setPosition(part.x, part.y)
        .setAngle(part.rot)
        .setAlpha(part.alpha);
    }
    // An empty packaging fades to leave the thing standing, unless it is to ride off to the catalog.
    if (!this.stowing && !this.play?.stowTo) this.root.setAlpha(1 - pose.fade);
  }

  private reveal(fast: boolean): void {
    if (this.revealed || !this.play) return;
    this.revealed = true;
    this.sparkle(fast);
    this.play.onOpened();
  }

  /** The opening has come to its end (or is cut short): the thing shows, the empty packaging goes. */
  private complete(fast: boolean): void {
    const { play } = this;
    if (this.phase === 'gone' || !play) return;
    // The opening is under way: a late tap must not start a second hurry.
    this.target.disableInteractive();
    if (fast) {
      if (!this.revealed) {
        const cue = hurriedCue(this.spec.kind);
        if (cue) this.audio.play(cue);
      }
      this.apply(openPose(this.spec.kind, 1, this.spec.band ?? null));
      this.reveal(true);
    } else {
      this.apply(openPose(this.spec.kind, 1, this.spec.band ?? null));
      this.reveal(false);
    }
    if (play.stowTo) {
      this.stow(play.stowTo, play.onStowed);
      return;
    }
    if (!fast) {
      this.destroy();
      return;
    }
    this.scene.tweens.add({
      targets: this.root,
      alpha: 0,
      duration: HURRIED_FADE_MS,
      onComplete: () => this.destroy(),
    });
  }

  /** The gold of a gift opens in a run of sparks and a chime; a skipped parcel sparkles once. */
  private sparkle(fast: boolean): void {
    const { gold } = this.spec;
    if (!gold) return;
    this.audio.play('giftOpen');
    const bursts = fast ? 1 : gold.bursts;
    for (let i = 0; i < bursts; i++) {
      this.scene.time.delayedCall(i * SPARK_STEP_MS, () => {
        if (this.phase === 'gone') return;
        const at = this.root.getWorldTransformMatrix();
        // A little above the anchor, over the middle of the packaging; spread a touch by burst.
        gold.burst(at.tx + (i - (bursts - 1) / 2) * 14, at.ty - 26 * this.spec.scale);
      });
    }
  }

  private stow(to: Point, done: (() => void) | undefined): void {
    if (this.phase === 'gone') return;
    this.stowing = true;
    this.root.setAlpha(1);
    this.scene.tweens.add({
      targets: this.root,
      x: to.x,
      y: to.y,
      scaleX: this.spec.scale * 0.2,
      scaleY: this.spec.scale * 0.2,
      alpha: 0.2,
      duration: Math.max(1, this.feel.get('parcelStowMs')),
      ease: 'Sine.easeIn',
      onComplete: () => {
        this.destroy();
        done?.();
      },
    });
  }

  destroy(): void {
    if (this.phase === 'gone') return;
    this.phase = 'gone';
    this.scene.events.off(Phaser.Scenes.Events.UPDATE, this.fit, this);
    this.scene.events.off(Phaser.Scenes.Events.SHUTDOWN, this.destroy, this);
    this.fall?.stop();
    this.opening?.stop();
    this.scene.tweens.killTweensOf([this.root, ...this.flashes]);
    this.root.destroy();
  }
}
