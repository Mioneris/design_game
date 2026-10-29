import Phaser from 'phaser';
import type { FeelSettings } from '../application/feel';
import type { ParcelKind } from '../application/parcel-kind';
import type { AudioService } from './audio';
import type { Point } from './camera-math';
import { EraseStain } from './erase-stain';
import type { ParcelArt } from './parcel-art';
import {
  bubblesDone,
  fallDurationMs,
  fallPose,
  pullProgress,
  swipeProgress,
  travelled,
  type FallSpec,
} from './parcel-math';

/** The roll lies along the floor's x axis on screen (iso 2:1): the strap rides off that way. */
const ROLL_AXIS: Point = { x: 0.894, y: 0.447 };
/** How far the strap rides off the roll while it is swiped, base px (before the parcel's scale). */
const STRAP_TRAVEL = 26;
/** A bubble is drawn this much bigger than its art, so that a finger can find it. */
const BUBBLE_GROW = 1.3;
const BUBBLE_POP_SCALE = 1.7;
/** Radius of a bubble's hit circle, share of its frame's width. */
const BUBBLE_HIT = 0.45;
const POP_MS = 90;
const CASCADE_MS = 40;
/** The first nudge to the player comes after this long without a touch on an armed parcel. */
const HINT_AFTER_MS = 700;
const HINT_BEAT_MS = 420;
const TAPE_BACK_MS = 160;
/** Share of the tape's pull after which it is heard tearing. */
const TAPE_HEARD_AT = 0.12;
const ROLL_HEARD_AT = 0.06;
const WRAP_RUB_STEP = 6;
/** The gold of a gift's parcel: the packaging is tinted, so no art of its own is needed. */
const GOLD_TINT = 0xffd35a;
const SPARK_STEP_MS = 100;

export interface ParcelSpec {
  readonly kind: ParcelKind;
  /** The anchor of the packaging (the back corner of its footprint), in the parent's coordinates. */
  readonly at: Point;
  readonly scale: number;
  /**
   * Pictures that stand under the film from the start and fall with the parcel (the item itself,
   * for a wrap or a bubble wrap, which are see-through).
   */
  readonly carried?: readonly Phaser.GameObjects.Container[];
  /** A piece of packaging art that lies in the film when there is no item to show (the catalog). */
  readonly core?: string;
  /** Where the bubbles of a bubble wrap sit, against the anchor, art px. */
  readonly bubbles: readonly (readonly [number, number])[];
  /**
   * The golden parcel of an ad's gift (TZ, «Награда за ролик»): gilded, and when it opens it
   * sparkles: `bursts` puffs, each shown by `burst` at a point of the scene (base px).
   */
  readonly gold?: { readonly bursts: number; readonly burst: (x: number, y: number) => void };
}

export interface ParcelPlay {
  /** The thing may be shown now: the parcel is open (or was skipped). Called once. */
  readonly onOpened: () => void;
  /** The opened parcel rides to this point (parent coordinates) instead of fading where it is. */
  readonly stowTo?: Point;
  /** The ride is over (only with `stowTo`). */
  readonly onStowed?: () => void;
  /** Opens by itself this long after the impact and takes no gesture (an order's parcel); unset: the gesture opens it. */
  readonly autoOpenMs?: number;
}

type Phase = 'idle' | 'falling' | 'armed' | 'opening' | 'gone';

interface Held {
  readonly pointerId: number;
  /** Where the finger went down, on screen and in the parcel's own coordinates. */
  readonly screen: Point;
  readonly local: Point;
  last: Point;
  lastLocal: Point;
}

/**
 * A parcel (TZ, «Распаковка при покупке» и «Доставка вещи в заказе»): it falls (the shadow grows,
 * an impact, one bounce), waits for one gesture of its kind (tape pulled, roll swiped, film rubbed
 * off, bubbles popped), opens, and is gone. It decides nothing about the game: the caller is told
 * when the thing may be shown (`onOpened`), and may open the parcel at once with `skip`.
 * Times, heights and strengths are `feel` values (parcel*), so the sliders of the dev panel act live.
 */
export class Parcel {
  readonly root: Phaser.GameObjects.Container;
  private readonly shadow: Phaser.GameObjects.Image;
  private readonly body: Phaser.GameObjects.Container;
  private readonly carriedRest: readonly number[];
  /** The shadow's scale at rest (the art's own), which `place` shrinks and grows. */
  private readonly shadowUnit: number;
  private phase: Phase = 'idle';
  private play: ParcelPlay | null = null;
  private fall: Phaser.Tweens.Tween | null = null;
  private held: Held | null = null;
  private hint: Phaser.Time.TimerEvent | null = null;
  private beat: Phaser.Tweens.Tween | null = null;

  // box
  private closed: Phaser.GameObjects.Image | null = null;
  private tape: Phaser.GameObjects.Image | null = null;
  private tapeHome: Point = { x: 0, y: 0 };
  private heard = false;
  // roll
  private rollOpen: Phaser.GameObjects.Image | null = null;
  private rollProgress = 0;
  // wrap
  private stain: EraseStain | null = null;
  private rubbed: Point | null = null;
  // bubbles
  private bubbleImages: Phaser.GameObjects.Image[] = [];
  private popped = new Set<number>();
  private film: Phaser.GameObjects.Image | null = null;

  constructor(
    private readonly scene: Phaser.Scene,
    parent: Phaser.GameObjects.Container,
    private readonly art: ParcelArt,
    private readonly feel: FeelSettings,
    private readonly audio: AudioService,
    private readonly spec: ParcelSpec,
  ) {
    this.shadow = art.image('parcel-shadow');
    this.shadowUnit = this.shadow.scaleX;
    this.body = scene.add.container(0, 0);
    this.root = scene.add.container(spec.at.x, spec.at.y, [this.shadow, this.body]);
    this.root.setScale(spec.scale);
    parent.add(this.root);
    this.carriedRest = (spec.carried ?? []).map((c) => c.y);
    this.build();
    const { input } = scene;
    input.on(Phaser.Input.Events.POINTER_MOVE, this.onMove, this);
    input.on(Phaser.Input.Events.POINTER_UP, this.onUp, this);
    input.on(Phaser.Input.Events.POINTER_UP_OUTSIDE, this.onUp, this);
  }

  get active(): boolean {
    return this.phase !== 'gone';
  }

  /** A gift's packaging wears the gold; anything else is left as it is drawn. */
  private gild<T extends Phaser.GameObjects.Image | Phaser.GameObjects.RenderTexture>(item: T): T {
    if (this.spec.gold) item.setTint(GOLD_TINT);
    return item;
  }

  private build(): void {
    const { kind, core } = this.spec;
    if (core) this.body.add(this.art.image(core));
    switch (kind) {
      case 'box': {
        this.closed = this.gild(this.art.image('box-closed'));
        this.tape = this.gild(this.art.image('box-tape').setInteractive());
        this.tapeHome = { x: this.tape.x, y: this.tape.y };
        this.tape.on(Phaser.Input.Events.POINTER_DOWN, (p: Phaser.Input.Pointer) => this.press(p));
        this.body.add([this.closed, this.tape]);
        break;
      }
      case 'roll': {
        this.rollOpen = this.gild(this.art.image('roll-open').setAlpha(0));
        this.closed = this.gild(this.art.image('roll-closed').setInteractive());
        this.tape = this.gild(this.art.image('roll-strap'));
        this.closed.on(Phaser.Input.Events.POINTER_DOWN, (p: Phaser.Input.Pointer) =>
          this.press(p),
        );
        this.body.add([this.rollOpen, this.closed, this.tape]);
        break;
      }
      case 'wrap': {
        this.stain = new EraseStain(this.scene, this.art.stain('wrap-closed'));
        this.gild(this.stain.rt).setInteractive();
        this.stain.rt.on(Phaser.Input.Events.POINTER_DOWN, (p: Phaser.Input.Pointer) =>
          this.press(p),
        );
        this.body.add(this.stain.rt);
        break;
      }
      case 'bubble': {
        this.film = this.gild(this.art.image('bubble-closed'));
        this.body.add(this.film);
        this.spec.bubbles.forEach(([x, y], i) => {
          const bubble = this.gild(this.art.image('bubble-pop'));
          const unit = bubble.scaleX * BUBBLE_GROW;
          bubble.setPosition(x, y).setScale(unit);
          // A round hit area: the square of a bubble reaches into its neighbours.
          const r = bubble.frame.width * BUBBLE_HIT;
          bubble.setInteractive(
            new Phaser.Geom.Circle(bubble.frame.width / 2, bubble.frame.height / 2, r),
            Phaser.Geom.Circle.Contains,
          );
          bubble.on(Phaser.Input.Events.POINTER_DOWN, () => this.pop(i));
          this.bubbleImages.push(bubble);
        });
        this.body.add(this.bubbleImages);
        break;
      }
    }
  }

  /** Lets the parcel fall and, once it has landed, takes the gesture. */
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

  /** The body is `lift` above its rest; the shadow stays on the floor and grows; carried things follow the body. */
  private place(pose: { lift: number; shadow: number }): void {
    // The root is scaled with the parcel; a lift is in screen px.
    this.body.setY(-pose.lift / this.spec.scale);
    this.shadow.setScale(this.shadowUnit * pose.shadow).setAlpha(0.35 + 0.65 * pose.shadow);
    (this.spec.carried ?? []).forEach((item, i) =>
      item.setY((this.carriedRest[i] ?? 0) - pose.lift),
    );
  }

  private arm(): void {
    if (this.phase !== 'falling') return;
    this.phase = 'armed';
    const auto = this.play?.autoOpenMs;
    if (auto !== undefined) {
      this.hint = this.scene.time.delayedCall(auto, () => this.open(false));
      return;
    }
    this.hint = this.scene.time.delayedCall(HINT_AFTER_MS, () => this.nudge());
  }

  /** A gentle beat on what is to be touched, until the first touch. */
  private nudge(): void {
    if (this.phase !== 'armed' || this.held) return;
    if (this.spec.kind === 'wrap') {
      if (!this.stain) return;
      this.beat = this.scene.tweens.add({
        targets: this.stain.rt,
        alpha: 0.7,
        duration: HINT_BEAT_MS,
        yoyo: true,
        repeat: -1,
      });
      return;
    }
    const targets = this.spec.kind === 'bubble' ? this.bubbleImages : this.tape ? [this.tape] : [];
    if (targets.length === 0) return;
    this.beat = this.scene.tweens.add({
      targets,
      scaleX: (target: Phaser.GameObjects.Image) => target.scaleX * 1.12,
      scaleY: (target: Phaser.GameObjects.Image) => target.scaleY * 1.12,
      duration: HINT_BEAT_MS,
      yoyo: true,
      repeat: -1,
    });
  }

  private stopNudge(): void {
    this.hint?.remove();
    this.hint = null;
    if (!this.beat) return;
    this.beat.complete();
    this.beat.destroy();
    this.beat = null;
  }

  // --- the gestures ---

  private local(pointer: Phaser.Input.Pointer): Point {
    const at = this.root.getWorldTransformMatrix().applyInverse(pointer.worldX, pointer.worldY);
    return { x: at.x, y: at.y };
  }

  private screen = (pointer: Phaser.Input.Pointer): Point => ({
    x: pointer.worldX,
    y: pointer.worldY,
  });

  private press(pointer: Phaser.Input.Pointer): void {
    if (this.phase !== 'armed' || this.held || this.play?.autoOpenMs !== undefined) return;
    this.stopNudge();
    const screen = this.screen(pointer);
    const local = this.local(pointer);
    this.held = { pointerId: pointer.id, screen, local, last: screen, lastLocal: local };
    if (this.spec.kind === 'wrap') this.rub(local, local);
  }

  private onMove(pointer: Phaser.Input.Pointer): void {
    const held = this.held;
    if (!held || pointer.id !== held.pointerId || this.phase !== 'armed') return;
    const screen = this.screen(pointer);
    const local = this.local(pointer);
    switch (this.spec.kind) {
      case 'box':
        this.pullTape(held, screen, local);
        break;
      case 'roll':
        this.swipeRoll(held, screen);
        break;
      case 'wrap':
        this.rub(held.lastLocal, local);
        break;
      default:
    }
    held.last = screen;
    held.lastLocal = local;
  }

  private onUp(pointer: Phaser.Input.Pointer): void {
    if (!this.held || pointer.id !== this.held.pointerId) return;
    this.held = null;
    this.rubbed = null;
    if (this.phase !== 'armed') return;
    if (this.spec.kind === 'box' && this.tape) {
      // Let go before the tape came off: it springs back.
      this.scene.tweens.add({
        targets: this.tape,
        x: this.tapeHome.x,
        y: this.tapeHome.y,
        duration: TAPE_BACK_MS,
        ease: 'Back.easeOut',
      });
      this.heard = false;
    }
  }

  /** Box: the tape follows the finger; pulled far enough, the lid opens. */
  private pullTape(held: Held, screen: Point, local: Point): void {
    const tape = this.tape;
    if (!tape) return;
    tape.setPosition(
      this.tapeHome.x + local.x - held.local.x,
      this.tapeHome.y + local.y - held.local.y,
    );
    const progress = pullProgress(travelled(held.screen, screen), this.feel.get('parcelTapePull'));
    if (!this.heard && progress >= TAPE_HEARD_AT) {
      this.heard = true;
      this.audio.play('tapeRip');
    }
    if (progress >= 1) this.open(false);
  }

  /** Roll: each step of the finger, any way, unrolls it a little (the strap rides off, the open roll shows). */
  private swipeRoll(held: Held, screen: Point): void {
    const need = this.feel.get('parcelRollSwipe');
    const before = this.rollProgress;
    this.rollProgress = swipeProgress(before, held.last, screen, need);
    const p = this.rollProgress;
    if (before < ROLL_HEARD_AT && p >= ROLL_HEARD_AT) this.audio.play('rollOut');
    this.closed?.setAlpha(1 - p);
    this.rollOpen?.setAlpha(p);
    this.tape
      ?.setPosition(ROLL_AXIS.x * STRAP_TRAVEL * p, ROLL_AXIS.y * STRAP_TRAVEL * p)
      .setAlpha(1 - p);
    if (p >= 1) this.open(false);
  }

  /** Wrap: the finger rubs the film off like a stain; past the threshold the rest goes by itself. */
  private rub(from: Point, to: Point): void {
    const stain = this.stain;
    if (!stain) return;
    const radius = this.feel.get('parcelWrapRadius') / this.spec.scale;
    if (!stain.eraseSegment([from.x, from.y], [to.x, to.y], radius)) return;
    this.rubbed ??= from;
    if (travelled(this.rubbed, to) >= WRAP_RUB_STEP) {
      this.rubbed = to;
      this.audio.play('wrapRub');
    }
    if (stain.grid.progress >= this.feel.get('parcelWrapThreshold')) this.open(false);
  }

  /** Bubbles: a tap pops one; enough of them and the wrap falls. */
  private pop(index: number): void {
    if (this.phase !== 'armed' || this.play?.autoOpenMs !== undefined || this.popped.has(index))
      return;
    this.stopNudge();
    this.burst(index, true);
    if (
      bubblesDone(this.popped.size, this.bubbleImages.length, this.feel.get('parcelBubbleShare'))
    ) {
      this.open(false);
    }
  }

  private burst(index: number, heard: boolean): void {
    const bubble = this.bubbleImages[index];
    if (!bubble || this.popped.has(index)) return;
    this.popped.add(index);
    const unit = bubble.scaleX;
    this.art.show(bubble, 'bubble-popped');
    bubble.setScale((unit * BUBBLE_POP_SCALE) / BUBBLE_GROW).disableInteractive();
    this.scene.tweens.add({
      targets: bubble,
      scaleX: unit / BUBBLE_GROW,
      scaleY: unit / BUBBLE_GROW,
      duration: POP_MS,
      ease: 'Sine.easeOut',
    });
    if (heard) this.audio.play('bubblePop', (index % 3) * 60 - 60);
  }

  // --- opening ---

  /** Opens the parcel at once, wherever it is (a fall in the air included): the caller is in a hurry. */
  skip(): void {
    if (this.phase === 'gone' || this.phase === 'opening' || this.phase === 'idle') return;
    if (this.phase === 'falling') {
      this.fall?.stop();
      this.fall = null;
      this.place(fallPose(Number.POSITIVE_INFINITY, this.fallSpec()));
      this.phase = 'armed';
    }
    this.open(true);
  }

  private open(fast: boolean): void {
    if (this.phase !== 'armed' || !this.play) return;
    this.phase = 'opening';
    this.held = null;
    this.stopNudge();
    const ms = fast ? 0 : this.feel.get('parcelOpenMs');
    const tweenTo = (
      targets: object | null | undefined,
      props: Record<string, unknown>,
      delay = 0,
    ): void => {
      if (!targets) return;
      this.scene.tweens.add({ targets, duration: Math.max(1, ms), delay, ...props });
    };

    switch (this.spec.kind) {
      case 'box':
        if (this.closed) this.art.show(this.closed, 'box-open');
        tweenTo(this.tape, { alpha: 0, y: (this.tape?.y ?? 0) - 14 });
        this.audio.play('boxOpen');
        this.body.setScale(1.06);
        tweenTo(this.body, { scaleX: 1, scaleY: 1, ease: 'Back.easeOut' });
        break;
      case 'roll':
        tweenTo(this.closed, { alpha: 0 });
        tweenTo(this.rollOpen, { alpha: 1 });
        tweenTo(this.tape, { alpha: 0 });
        this.audio.play('rollOut');
        break;
      case 'wrap': {
        const pile = this.gild(this.art.image('wrap-open').setAlpha(0));
        this.body.add(pile);
        tweenTo(this.stain?.rt, { alpha: 0 });
        tweenTo(pile, { alpha: 1 });
        this.audio.play('wrapRub');
        break;
      }
      case 'bubble': {
        const pile = this.gild(this.art.image('bubble-open').setAlpha(0));
        this.body.addAt(pile, 0);
        // What is not popped yet pops in a quick run, then the film goes.
        let step = 0;
        this.bubbleImages.forEach((_, i) => {
          if (this.popped.has(i)) return;
          this.scene.time.delayedCall(fast ? 0 : step++ * CASCADE_MS, () => this.burst(i, !fast));
        });
        tweenTo(this.film, { alpha: 0 });
        tweenTo(this.bubbleImages, { alpha: 0 }, ms / 2);
        tweenTo(pile, { alpha: 1 });
        break;
      }
    }

    this.sparkle(fast);
    const { onOpened, stowTo, onStowed } = this.play;
    onOpened();
    if (stowTo) {
      this.scene.time.delayedCall(ms, () => this.stow(stowTo, onStowed));
      return;
    }
    // The item is standing: the empty packaging fades away with its shadow.
    const fade = Math.max(1, ms * 0.8);
    this.scene.tweens.add({
      targets: [this.body, this.shadow],
      alpha: 0,
      delay: ms * 0.6,
      duration: fade,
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
    const { input } = this.scene;
    input.off(Phaser.Input.Events.POINTER_MOVE, this.onMove, this);
    input.off(Phaser.Input.Events.POINTER_UP, this.onUp, this);
    input.off(Phaser.Input.Events.POINTER_UP_OUTSIDE, this.onUp, this);
    this.stopNudge();
    this.fall?.stop();
    // Carried pictures stay where the parcel left them: back on the floor.
    (this.spec.carried ?? []).forEach((item, i) => {
      if (item.active) item.setY(this.carriedRest[i] ?? item.y);
    });
    this.scene.tweens.killTweensOf([this.root, this.body, this.shadow, ...this.bubbleImages]);
    if (this.stain) this.scene.tweens.killTweensOf(this.stain.rt);
    this.root.destroy();
  }
}
