import Phaser from 'phaser';
import type { FeelSettings } from '../application/feel';
import type { AudioService } from './audio';
import {
  atlasFor,
  atlasTextureKey,
  frameName,
  originOf,
  textureScaleOf,
  type ArtManifest,
} from './art-manifest';
import type { Point } from './camera-math';
import { imageOf } from './assemble';
import { HUB_ROOM } from './hub-plan';
import { spriteOf } from './item-plan';
import { fallDurationMs, fallPose, pullProgress, travelled, type FallSpec } from './parcel-math';

/** Where the pieces of the gift sit against the centre of the box's base (STYLE §17.2). */
const BOW_AT = { x: 0, y: -24 };
const TAIL_AT = { x: 1, y: -22 };
const LID_AT = { x: 0, y: -18 };
/** The finger finds the gift within this radius of its centre, base px. */
const GRAB_RADIUS = 34;
/** How much of the finger's pull the ribbon follows. */
const RIBBON_FOLLOW = 0.7;
const SPRING_BACK_MS = 160;
const HINT_AFTER_MS = 700;
const HINT_BEAT_MS = 420;
const TAPE_HEARD_AT = 0.12;
const SPARK_STEP_MS = 110;
const PUFF_STEP_MS = 83;
const FLASH_MS = 220;
const VANISH_MS = 260;
/** Without a gesture the gift opens by itself this long after the impact (dev switch). */
const AUTO_OPEN_MS = 400;
const SHADOW = [
  { w: 58, h: 22, alpha: 0.1 },
  { w: 42, h: 16, alpha: 0.12 },
  { w: 26, h: 10, alpha: 0.16 },
] as const;
const INK = 0x2f1f4d;

type Phase = 'falling' | 'armed' | 'opening' | 'open' | 'gone';

export interface ThemeGiftPlay {
  /** The box is open: the ring of light may start from it. Called once. */
  readonly onOpened: () => void;
}

export interface ThemeGiftDeps {
  readonly manifest: ArtManifest;
  /** The theme's palette of the scene (`night-brick`): the gift is in the theme's colours. */
  readonly palette: string;
  readonly feel: FeelSettings;
  readonly audio: AudioService;
  /** Where the centre of the box's base stands, in the parent's coordinates. */
  readonly at: Point;
  /** A burst of sparks at a point of the parent's coordinates. */
  readonly burst: (x: number, y: number) => void;
}

/**
 * The gift that heralds a new world theme (TZ, «Тема мира»): it falls on the yard (shadow, impact,
 * a bounce, as the parcels of Ф11b), the player taps it (decided by Ильяс 30.10.2026: one tap, no
 * pull, like the parcels of 12.11b), the ribbon, bow and lid fly off, and the open box lets the ring of light go. It decides nothing:
 * the owner is told when the box is open and sends the gift away with `vanish`.
 */
export class ThemeGift {
  readonly root: Phaser.GameObjects.Container;
  private readonly shadow: Phaser.GameObjects.Ellipse[];
  private readonly box: Phaser.GameObjects.Container;
  private readonly body: Phaser.GameObjects.Image;
  private readonly ribbon: Phaser.GameObjects.Container;
  private readonly bow: Phaser.GameObjects.Image;
  private readonly lid: Phaser.GameObjects.Image;
  private phase: Phase = 'falling';
  private play: ThemeGiftPlay | null = null;
  private fall: Phaser.Tweens.Tween | null = null;
  private held: { pointerId: number; from: Point; last: Point } | null = null;
  private idleSince = 0;
  private hint: Phaser.Tweens.Tween | null = null;
  private heard = false;
  private timers: Phaser.Time.TimerEvent[] = [];

  constructor(
    private readonly scene: Phaser.Scene,
    parent: Phaser.GameObjects.Container,
    private readonly deps: ThemeGiftDeps,
  ) {
    const { manifest, palette, at } = deps;
    const piece = (id: string): Phaser.GameObjects.Image => {
      const asset = manifest.rooms[HUB_ROOM]?.assets[id];
      if (!asset) throw new Error(`hub: no asset "${id}"`);
      return imageOf(scene, spriteOf(manifest, HUB_ROOM, id, asset, palette));
    };
    this.shadow = SHADOW.map((s) => scene.add.ellipse(0, 0, s.w, s.h, INK, s.alpha));
    this.body = piece('gift-box-closed');
    this.bow = piece('gift-bow').setPosition(BOW_AT.x, BOW_AT.y);
    this.ribbon = scene.add.container(0, 0, [
      piece('gift-ribbon'),
      piece('gift-tail').setPosition(TAIL_AT.x, TAIL_AT.y),
      this.bow,
    ]);
    this.lid = piece('gift-lid').setPosition(LID_AT.x, LID_AT.y).setVisible(false);
    this.box = scene.add.container(0, 0, [this.body, this.lid, this.ribbon]);
    this.root = scene.add.container(at.x, at.y, [...this.shadow, this.box]).setVisible(false);
    parent.add(this.root);

    scene.input.on(Phaser.Input.Events.POINTER_DOWN, this.onDown, this);
    scene.input.on(Phaser.Input.Events.POINTER_MOVE, this.onMove, this);
    scene.input.on(Phaser.Input.Events.POINTER_UP, this.onUp, this);
    scene.input.on(Phaser.Input.Events.POINTER_UP_OUTSIDE, this.onUp, this);
  }

  private get fallSpec(): FallSpec {
    const { feel } = this.deps;
    return {
      fallMs: feel.get('parcelFallMs'),
      height: feel.get('parcelFallHeight'),
      bounceMs: feel.get('parcelBounceMs'),
      bounceHeight: feel.get('parcelBounceHeight'),
    };
  }

  /** Lets the gift fall; `play.onOpened` comes when the box is open. */
  start(play: ThemeGiftPlay): void {
    const { audio } = this.deps;
    this.play = play;
    this.root.setVisible(true);
    const spec = this.fallSpec;
    audio.play('parcelFall');
    let landed = false;
    this.place(fallPose(0, spec).lift, fallPose(0, spec).shadow);
    this.fall = this.scene.tweens.addCounter({
      from: 0,
      to: fallDurationMs(spec),
      duration: fallDurationMs(spec),
      onUpdate: (self: Phaser.Tweens.Tween) => {
        const pose = fallPose(self.getValue() ?? 0, spec);
        this.place(pose.lift, pose.shadow);
        if (pose.landed && !landed) {
          landed = true;
          audio.play('parcelThud');
        }
      },
      onComplete: () => {
        this.place(0, 1);
        this.fall = null;
        this.arm();
      },
    });
  }

  private place(lift: number, shadow: number): void {
    this.box.setY(-lift);
    this.shadow.forEach((s, i) => s.setScale(shadow).setAlpha((SHADOW[i]?.alpha ?? 0.1) * shadow));
  }

  private arm(): void {
    this.phase = 'armed';
    this.idleSince = this.scene.time.now;
    if (!this.deps.feel.get('themeGiftGesture')) {
      this.timers.push(this.scene.time.delayedCall(AUTO_OPEN_MS, () => this.open()));
      return;
    }
    this.timers.push(
      this.scene.time.delayedCall(HINT_AFTER_MS, () => {
        if (this.phase === 'armed' && !this.held) this.nudge();
      }),
    );
  }

  /** The bow breathes: the first hint to pull it. */
  private nudge(): void {
    this.hint?.stop();
    this.hint = this.scene.tweens.add({
      targets: this.bow,
      scaleX: this.bow.scaleX * 1.18,
      scaleY: this.bow.scaleY * 1.18,
      duration: HINT_BEAT_MS,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
  }

  private screenOf(pointer: Phaser.Input.Pointer): Point {
    return { x: pointer.worldX, y: pointer.worldY };
  }

  /** A tap on the box opens it: the tape is heard torn and the ribbon, bow and lid fly. */
  private onDown(pointer: Phaser.Input.Pointer): void {
    if (this.phase !== 'armed' || this.held) return;
    const at = this.screenOf(pointer);
    const centre = { x: this.root.x, y: this.root.y - 20 };
    if (travelled(at, centre) > GRAB_RADIUS) return;
    this.hint?.stop();
    this.hint = null;
    this.deps.audio.play('tapeRip');
    this.open();
  }

  private onMove(pointer: Phaser.Input.Pointer): void {
    const held = this.held;
    if (!held || held.pointerId !== pointer.id) return;
    const now = this.screenOf(pointer);
    held.last = now;
    const need = this.deps.feel.get('themeGiftRibbonPull');
    const progress = pullProgress(travelled(held.from, now), need);
    this.ribbon.setPosition(
      (now.x - held.from.x) * RIBBON_FOLLOW,
      (now.y - held.from.y) * RIBBON_FOLLOW,
    );
    this.ribbon.setAngle(progress * 14 * Math.sign(now.x - held.from.x || 1));
    if (!this.heard && progress >= TAPE_HEARD_AT) {
      this.heard = true;
      this.deps.audio.play('tapeRip');
    }
    if (progress >= 1) {
      this.held = null;
      this.open();
    }
  }

  private onUp(pointer: Phaser.Input.Pointer): void {
    const held = this.held;
    if (!held || held.pointerId !== pointer.id) return;
    this.held = null;
    this.heard = false;
    // Not pulled far enough: the ribbon springs back and the bow beckons again.
    this.scene.tweens.add({
      targets: this.ribbon,
      x: 0,
      y: 0,
      angle: 0,
      duration: SPRING_BACK_MS,
      ease: 'Back.easeOut',
      onComplete: () => {
        if (this.phase === 'armed') this.nudge();
      },
    });
  }

  /** Ribbon, bow and lid fly off, the box is open, the light goes. */
  private open(): void {
    if (this.phase !== 'armed') return;
    this.phase = 'opening';
    this.hint?.stop();
    const { scene, deps } = this;
    const { feel, audio } = deps;
    audio.play('boxOpen');
    audio.play('giftOpen');

    scene.tweens.add({
      targets: this.ribbon,
      x: this.ribbon.x + 90,
      y: this.ribbon.y - 110,
      angle: 40,
      alpha: 0,
      duration: feel.get('themeLidFlyMs'),
      ease: 'Quad.easeOut',
    });
    this.lid.setVisible(true);
    scene.tweens.add({
      targets: this.lid,
      x: LID_AT.x - 60,
      y: LID_AT.y - 130,
      angle: -50,
      alpha: 0,
      duration: feel.get('themeLidFlyMs'),
      ease: 'Quad.easeOut',
    });
    this.show(this.body, 'gift-box-open');
    this.flash();
    this.puff();
    const bursts = feel.get('themeSparkBursts');
    for (let i = 0; i < bursts; i++) {
      this.timers.push(
        scene.time.delayedCall(i * SPARK_STEP_MS, () =>
          deps.burst(this.root.x + (i % 2 ? 12 : -12), this.root.y - 26),
        ),
      );
    }
    this.phase = 'open';
    this.play?.onOpened();
  }

  private show(image: Phaser.GameObjects.Image, id: string): void {
    const { manifest, palette } = this.deps;
    const asset = manifest.rooms[HUB_ROOM]?.assets[id];
    if (!asset) return;
    const plan = spriteOf(manifest, HUB_ROOM, id, asset, palette);
    image.setTexture(atlasTextureKey(plan.atlas), plan.frame);
    const origin = originOf(asset);
    image.setOrigin(origin.x, origin.y);
  }

  /** The flash of the opening: a white disc that spreads and goes. */
  private flash(): void {
    const disc = this.scene.add.ellipse(0, -22, 36, 24, 0xffffff, 0.9);
    this.root.add(disc);
    this.scene.tweens.add({
      targets: disc,
      scaleX: 2.6,
      scaleY: 2.6,
      alpha: 0,
      duration: FLASH_MS,
      ease: 'Sine.easeOut',
      onComplete: () => disc.destroy(),
    });
  }

  /** The «пуф» of the cleaning (art/src/clean), six frames over the box, if its atlas is loaded. */
  private puff(): void {
    const { manifest } = this.deps;
    const atlas = atlasFor(manifest, 'clean', manifest.defaultPalette);
    const asset = manifest.rooms['clean']?.assets['puff-1'];
    if (!atlas || !asset || !this.scene.textures.exists(atlasTextureKey(atlas.key))) return;
    const texture = atlasTextureKey(atlas.key);
    const origin = originOf(asset);
    const image = this.scene.add
      .image(0, -30, texture, frameName('clean', 'puff-1', manifest.defaultPalette))
      .setOrigin(origin.x, origin.y)
      .setScale(1.3 / textureScaleOf(manifest, 'clean'));
    this.root.add(image);
    for (let n = 2; n <= 6; n++) {
      this.timers.push(
        this.scene.time.delayedCall((n - 1) * PUFF_STEP_MS, () =>
          image.setFrame(frameName('clean', `puff-${n}`, manifest.defaultPalette)),
        ),
      );
    }
    this.timers.push(this.scene.time.delayedCall(6 * PUFF_STEP_MS, () => image.destroy()));
  }

  /** The gift has done its work: it shrinks away and is gone. */
  vanish(onGone?: () => void): void {
    if (this.phase === 'gone') return onGone?.();
    this.phase = 'gone';
    this.scene.tweens.add({
      targets: this.root,
      alpha: 0,
      scaleX: 0.6,
      scaleY: 0.6,
      duration: VANISH_MS,
      ease: 'Sine.easeIn',
      onComplete: () => {
        this.destroy();
        onGone?.();
      },
    });
  }

  destroy(): void {
    const { input } = this.scene;
    input.off(Phaser.Input.Events.POINTER_DOWN, this.onDown, this);
    input.off(Phaser.Input.Events.POINTER_MOVE, this.onMove, this);
    input.off(Phaser.Input.Events.POINTER_UP, this.onUp, this);
    input.off(Phaser.Input.Events.POINTER_UP_OUTSIDE, this.onUp, this);
    this.fall?.stop();
    this.hint?.stop();
    for (const timer of this.timers) timer.remove();
    this.timers = [];
    this.phase = 'gone';
    if (this.root.active) this.root.destroy();
  }
}
