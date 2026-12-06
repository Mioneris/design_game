import { mechanicOf, type Mechanic } from '../application/dirt-mechanics';
import Phaser from 'phaser';
import type { FeelSettings } from '../application/feel';
import type { Translate } from '../application/i18n';
import type { RoomView } from '../application/room-view';
import type { HintStep } from '../application/tutorial';
import type { Point } from './camera-math';
import { ROOM_OUTLINE } from './iso';
import { INK } from './layout';
import { cardCentre, type RoomGrid } from './room-grid';
import type { RoomWorld } from './room-world';
import { deliveryTarget, fingerPose, type Gesture } from './tutorial-geometry';
import type { UiKit } from './ui-kit';

export interface TutorialHintDeps {
  readonly feel: FeelSettings;
  /** The world container: dirt lives in its coordinates. */
  readonly stage: Phaser.GameObjects.Container;
  readonly world: RoomWorld;
  /** Where the caption, the cards and the delivery area are (the room grid's). */
  readonly grid: RoomGrid;
}

/** What the scene knows that the hint needs to aim: the room and which tray card is the first to pick. */
export interface HintTarget {
  readonly view: RoomView;
  /** Index of the first card of the active zone that can be picked; -1 when there is none. */
  readonly pickIndex: number;
}

const CAPTION_FONT_PX = 12;
/** How far the finger travels in the demo of a pull, screen px. */
const PULL_DEMO_PX = 70;
/** The fingertip lands this far above the middle of a card or a button: the label stays readable. */
const TAP_LIFT_Y = 8;

/**
 * The finger of a new action (Ф8a, Р7): a caption and a finger that shows the step. The step is
 * the application's (`gestureStep`); this only draws it. Input is never blocked. The finger steps aside while the player
 * touches the screen and comes back after a quiet moment, so it never lies on the real finger.
 */
export class TutorialHint {
  readonly root: Phaser.GameObjects.Container;
  private pill: Phaser.GameObjects.NineSlice | null = null;
  private readonly caption: Phaser.GameObjects.Text;
  private readonly finger: Phaser.GameObjects.Image;
  private readonly fingerScale: number;
  private readonly matrix = new Phaser.GameObjects.Components.TransformMatrix();
  private step: HintStep | null = null;
  private target: HintTarget | null = null;
  private loop: Phaser.Tweens.Tween | null = null;
  private showTimer: Phaser.Time.TimerEvent | null = null;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly kit: UiKit,
    private readonly deps: TutorialHintDeps,
  ) {
    const { hint } = deps.grid;
    this.caption = kit.text(hint.x, hint.y - 1, '', {
      fontSize: `${CAPTION_FONT_PX}px`,
      fontStyle: 'bold',
      color: INK,
    });
    this.finger = kit.image('finger', 0, 0).setAlpha(0);
    this.fingerScale = this.finger.scaleX * hint.fingerScale;
    this.finger.setScale(this.fingerScale);
    this.root = scene.add
      .container(0, 0, [this.caption, this.finger])
      .setDepth(hint.depth)
      .setVisible(false);
    const { input } = scene;
    input.on(Phaser.Input.Events.POINTER_DOWN, this.onTouch, this);
    input.on(Phaser.Input.Events.POINTER_UP, this.onRelease, this);
    input.on(Phaser.Input.Events.POINTER_UP_OUTSIDE, this.onRelease, this);
  }

  /**
   * Call after every change of the room. A new step shows its caption at once and the finger after
   * `tutorialDelayMs`; the same step keeps running; null puts the hint away.
   */
  set(step: HintStep | null, target: HintTarget, t: Translate): void {
    this.target = target;
    if (step === this.step) return;
    this.step = step;
    this.stopLoop();
    this.clearTimer();
    if (!step) {
      this.root.setVisible(false);
      return;
    }
    this.setCaption(t(`tutorial.${step}`));
    this.root.setVisible(true);
    if (!this.scene.input.activePointer.isDown)
      this.scheduleShow(this.deps.feel.get('tutorialDelayMs'));
  }

  destroy(): void {
    const { input } = this.scene;
    input.off(Phaser.Input.Events.POINTER_DOWN, this.onTouch, this);
    input.off(Phaser.Input.Events.POINTER_UP, this.onRelease, this);
    input.off(Phaser.Input.Events.POINTER_UP_OUTSIDE, this.onRelease, this);
    this.stopLoop();
    this.clearTimer();
    this.root.destroy();
  }

  // --- the player's finger ---

  private onTouch(): void {
    this.stopLoop();
    this.clearTimer();
  }

  private onRelease(): void {
    if (this.step) this.scheduleShow(this.deps.feel.get('tutorialIdleMs'));
  }

  // --- the demo ---

  private scheduleShow(ms: number): void {
    this.clearTimer();
    this.showTimer = this.scene.time.delayedCall(ms, () => this.startLoop());
  }

  private clearTimer(): void {
    this.showTimer?.remove();
    this.showTimer = null;
  }

  private stopLoop(): void {
    this.loop?.stop();
    this.loop = null;
    this.finger.setAlpha(0);
  }

  private startLoop(): void {
    this.stopLoop();
    let gesture = this.resolve();
    if (!gesture) return;
    this.loop = this.scene.tweens.addCounter({
      from: 0,
      to: 1,
      duration: this.deps.feel.get('tutorialTapMs'),
      repeat: -1,
      onRepeat: () => {
        // The piece may have been moved by the player since the last loop.
        gesture = this.resolve() ?? gesture;
      },
      onUpdate: (tween: Phaser.Tweens.Tween) => {
        const pose = fingerPose(gesture as Gesture, tween.getValue() ?? 0);
        this.finger
          .setPosition(pose.x, pose.y)
          .setScale(this.fingerScale * pose.scale)
          .setAlpha(pose.alpha);
      },
    });
  }

  /** Where the finger works now, in screen coordinates; null when there is nothing to point at. */
  private resolve(): Gesture | null {
    const { step, target } = this;
    if (!step || !target) return null;
    switch (step) {
      case 'pick': {
        if (target.pickIndex < 0) return null;
        // The card's picture is 74 high: its middle is 37 under its top, as the tray draws it.
        const at = cardCentre(this.deps.grid.cards, target.pickIndex, 74);
        return at ? { kind: 'tap', at: { x: at.x, y: at.y - TAP_LIFT_Y } } : null;
      }
      case 'drag': {
        const from = this.dirtOnScreen('drag');
        if (!from) return null;
        const plate = ROOM_OUTLINE.map((p) => this.toScreen(p));
        const to = deliveryTarget(
          from,
          plate,
          this.deps.grid.deliveryWindow,
          this.deps.feel.get('deliveryInset'),
        );
        return to ? { kind: 'drag', from, to } : { kind: 'tap', at: from };
      }
      case 'erase': {
        const at = this.dirtOnScreen('erase');
        return at ? { kind: 'rub', at } : null;
      }
      case 'pull': {
        const strip = this.stripOnScreen('pull');
        if (!strip) return null;
        const reach = Math.min(strip.length * 0.8, PULL_DEMO_PX);
        return {
          kind: 'drag',
          from: strip.corner,
          to: { x: strip.corner.x + strip.dir.x * reach, y: strip.corner.y + strip.dir.y * reach },
        };
      }
      case 'break': {
        const strip = this.stripOnScreen('break');
        return strip ? { kind: 'rub', at: strip.middle } : null;
      }
    }
  }

  /**
   * The first piece of dirt for a gesture that is still there. The plain kinds come first (the
   * hint teaches with trash and a stain, not with a sofa), then the big ones.
   */
  private dirtOnScreen(gesture: Mechanic): Point | null {
    const open = (this.target?.view.tasks ?? []).filter(
      (t) => !t.done && mechanicOf(t.kind) === gesture,
    );
    const task = open.find((t) => t.kind === 'trash' || t.kind === 'stain') ?? open[0];
    const center = task ? this.deps.world.dirtCenter(task.id) : null;
    return center ? this.toScreen(center) : null;
  }

  /**
   * The strip the next gesture works on, in screen coordinates: of the strips of the room that are
   * left, the first in the order they come off (a wall's panels from its outer edge, the boards from
   * the far row), with its corner, the way it is pulled and the middle of it.
   */
  private stripOnScreen(
    gesture: Mechanic,
  ): { corner: Point; dir: Point; middle: Point; length: number } | null {
    const { view } = this.target ?? {};
    if (!view) return null;
    const open = new Set(
      view.tasks
        .filter((t) => !t.done && mechanicOf(t.kind, view.tiled) === gesture)
        .map((t) => t.id),
    );
    const handles = this.deps.world
      .dirt()
      .filter((h) => h.peel && h.strip && open.has(h.taskId))
      .sort((a, b) => (a.strip?.index ?? 0) - (b.strip?.index ?? 0));
    const peel = handles[0]?.peel;
    if (!peel) return null;
    const corner = this.toScreen({
      x: peel.anchorAt.x + peel.corner[0],
      y: peel.anchorAt.y + peel.corner[1],
    });
    const far = this.toScreen({
      x: peel.anchorAt.x + peel.corner[0] + peel.dir[0],
      y: peel.anchorAt.y + peel.corner[1] + peel.dir[1],
    });
    const xs = peel.hit.map((p) => p[0]);
    const ys = peel.hit.map((p) => p[1]);
    const middle = this.toScreen({
      x: peel.anchorAt.x + (Math.min(...xs) + Math.max(...xs)) / 2,
      y: peel.anchorAt.y + (Math.min(...ys) + Math.max(...ys)) / 2,
    });
    return {
      corner,
      dir: { x: far.x - corner.x, y: far.y - corner.y },
      middle,
      length: peel.length,
    };
  }

  private toScreen(p: Point): Point {
    const out = this.deps.stage.getWorldTransformMatrix(this.matrix).transformPoint(p.x, p.y);
    return { x: out.x, y: out.y };
  }

  private setCaption(text: string): void {
    const { hint } = this.deps.grid;
    this.caption.setText(text);
    this.pill?.destroy();
    const width = Math.ceil(this.caption.width) + hint.pad * 2;
    this.pill = this.kit.stretch('counter-pill', hint.x, hint.y, width);
    this.root.addAt(this.pill, 0);
  }
}
