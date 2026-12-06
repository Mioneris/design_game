import Phaser from 'phaser';
import { CAMERA_SCALE_CAP, type FeelSettings } from '../application/feel';
import type { CameraMode } from '../application/room-view';
import {
  LEVEL_EPS,
  clampFocusNearHome,
  wheelFrame,
  containerPosition,
  inertiaStep,
  nextLevelScale,
  pinchFrame,
  zoomLevels,
  type CameraFrame,
  type CameraSpace,
  type Point,
  type Rect,
} from './camera-math';
import { ROOM_BOUNDS } from './iso';
import { PinchGesture, type PinchStep } from './pinch-gesture';
/** A finger that rested this long before letting go throws nothing. */
const HOLD_BEFORE_RELEASE_MS = 80;
/** Weight of the newest sample in the speed of the finger. */
const SPEED_BLEND = 0.6;
const TRAVEL_EASE = 'Sine.easeInOut';

export interface CameraState {
  /** The camera takes part at all (the mode of the application allows it). */
  readonly active: boolean;
  readonly canZoomIn: boolean;
  readonly canZoomOut: boolean;
}

/**
 * The room camera: moves and scales the world container (the UI stays where it is). Levels are the
 * overview and two closer ones (the stops of "+" / "-" and of the auto-approach); the overview is
 * the frame of the feel settings, the closer ones are clamped to the room. A pinch sets any scale
 * between the overview and `CAMERA_SCALE_CAP`, so the camera keeps a scale, not a level, and the
 * buttons step from wherever it rests. The mode comes from the application (`CameraMode`): while
 * it is `fixed` (cleaning) the camera stays on the overview and the drag and the pinch are off,
 * because the fingers are busy with the dirt. The drag (one finger, above the overview) and the
 * pinch (two) work on the window under the UI, so taps on tabs and cards never reach them.
 */
export class RoomCamera {
  private mode: CameraMode = 'fixed';
  /** The scale the camera rests at or travels to; the buttons and their state follow it. */
  private goal: number;
  /** Index of the level the camera rests at, null after a pinch (any scale in between). */
  private level: number | null = 0;
  private frame: CameraFrame;
  private published: CameraState | null = null;
  private readonly touches = new PinchGesture();
  private travel: Phaser.Tweens.Tween | null = null;
  private pointerId: number | null = null;
  private last = { x: 0, y: 0, at: 0 };
  private speed = { x: 0, y: 0 };
  private readonly listeners = new Set<(state: CameraState) => void>();
  private readonly unsubscribe: () => void;
  private readonly hit: Phaser.GameObjects.Zone;
  /** Where the focus point is shown (Р8c: it moves with the stage of the room in landscape). */
  private anchor: Point;
  private anchorTravel: Phaser.Tweens.Tween | null = null;

  /**
   * `window`: where the camera works and the zoomed room is kept inside; `anchor`: where the focus
   * point is shown at first (the room grid's, `room-grid.ts`).
   */
  constructor(
    private readonly scene: Phaser.Scene,
    private readonly stage: Phaser.GameObjects.Container,
    private readonly feel: FeelSettings,
    private readonly window: Rect,
    anchor: Point,
  ) {
    this.anchor = anchor;
    this.frame = this.home();
    this.goal = this.frame.scale;
    this.apply(this.frame);

    // Created before the UI, so the UI's own buttons take their taps first.
    const { left, top, right, bottom } = window;
    this.hit = scene.add
      .zone(left, top, right - left, bottom - top)
      .setOrigin(0)
      .setInteractive();
    // Under the world: the parcels in it take their gestures first (the topmost interactive object
    // gets a press), and only what no object takes drags the camera.
    scene.children.sendToBack(this.hit);
    this.hit.on(Phaser.Input.Events.POINTER_DOWN, (pointer: Phaser.Input.Pointer) =>
      this.grab(pointer),
    );
    scene.input.on(Phaser.Input.Events.POINTER_MOVE, this.onMove, this);
    scene.input.on(Phaser.Input.Events.POINTER_UP, this.onRelease, this);
    scene.input.on(Phaser.Input.Events.POINTER_UP_OUTSIDE, this.onRelease, this);
    scene.input.on(Phaser.Input.Events.POINTER_WHEEL, this.onWheel, this);
    this.unsubscribe = feel.subscribe((key) => {
      if (
        key.startsWith('camera') &&
        key !== 'cameraTravelMs' &&
        key !== 'cameraPinchGain' &&
        key !== 'cameraWheelStep'
      ) {
        this.retune();
      }
    });
  }

  /** The invisible surface under the UI that takes the drag; other gestures let it lie under a press. */
  get surface(): Phaser.GameObjects.Zone {
    return this.hit;
  }

  get state(): CameraState {
    const free = this.mode === 'free';
    const levels = this.scales();
    return {
      active: free,
      canZoomIn: free && nextLevelScale(this.goal, 1, levels) !== null,
      canZoomOut: free && nextLevelScale(this.goal, -1, levels) !== null,
    };
  }

  onChange(listener: (state: CameraState) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** `fixed` brings the camera back to the overview and keeps it there. */
  setMode(mode: CameraMode): void {
    if (mode === this.mode) return;
    this.mode = mode;
    if (mode === 'fixed') {
      this.cancelDrag();
      this.touches.clear();
      this.goTo(this.home().scale, null);
    }
    this.emit();
  }

  /**
   * Auto-approach: the camera rides to `center` at the closest level, or stays at its own scale
   * when a pinch has brought it closer than that.
   */
  focusZone(center: Point): void {
    if (this.mode !== 'free') return;
    const levels = this.scales();
    this.goTo(Math.max(this.goal, levels[levels.length - 1] ?? this.goal), center);
  }

  /**
   * Р8c: the focus point is shown somewhere else (the landscape room moves left when the tray comes
   * in, and again for the result): the room rides there over `cameraTravelMs`, or jumps.
   */
  setAnchor(anchor: Point, ride: boolean): void {
    if (anchor.x === this.anchor.x && anchor.y === this.anchor.y) return;
    this.anchorTravel?.stop();
    this.anchorTravel = null;
    const from = this.anchor;
    const duration = this.feel.get('cameraTravelMs');
    if (!ride || duration <= 0) {
      this.anchor = anchor;
      this.apply(this.frame);
      return;
    }
    const progress = { t: 0 };
    this.anchorTravel = this.scene.tweens.add({
      targets: progress,
      t: 1,
      duration,
      ease: TRAVEL_EASE,
      onUpdate: () => {
        this.anchor = {
          x: from.x + (anchor.x - from.x) * progress.t,
          y: from.y + (anchor.y - from.y) * progress.t,
        };
        this.apply(this.frame);
      },
      onComplete: () => {
        this.anchorTravel = null;
        this.anchor = anchor;
        this.apply(this.frame);
      },
    });
  }

  /** "+": the nearest level above the current scale; from the overview it goes to `center` (the active zone). */
  zoomIn(center: Point | null): void {
    if (this.mode !== 'free') return;
    const next = nextLevelScale(this.goal, 1, this.scales());
    if (next === null) return;
    this.goTo(next, this.atOverview(this.goal) ? center : null);
  }

  /** "-": the nearest level below the current scale, down to the overview. */
  zoomOut(): void {
    if (this.mode !== 'free') return;
    const next = nextLevelScale(this.goal, -1, this.scales());
    if (next === null) return;
    this.goTo(next, null);
  }

  /** The room gliding after the finger has let go. */
  update(deltaMs: number): void {
    if (this.pointerId !== null || (this.speed.x === 0 && this.speed.y === 0)) return;
    const k = this.feel.get('cameraFrictionPerSec');
    const sx = inertiaStep(this.speed.x, deltaMs, k);
    const sy = inertiaStep(this.speed.y, deltaMs, k);
    const wanted = { x: this.frame.focus.x + sx.distance, y: this.frame.focus.y + sy.distance };
    const focus = this.clamp(wanted, this.frame.scale);
    // A wall stops the throw along that axis.
    this.speed = {
      x: focus.x === wanted.x ? sx.speed : 0,
      y: focus.y === wanted.y ? sy.speed : 0,
    };
    this.show({ scale: this.frame.scale, focus });
  }

  destroy(): void {
    this.travel?.stop();
    this.anchorTravel?.stop();
    this.scene.input.off(Phaser.Input.Events.POINTER_WHEEL, this.onWheel, this);
    this.unsubscribe();
    this.touches.clear();
    this.scene.input.off(Phaser.Input.Events.POINTER_MOVE, this.onMove, this);
    this.scene.input.off(Phaser.Input.Events.POINTER_UP, this.onRelease, this);
    this.scene.input.off(Phaser.Input.Events.POINTER_UP_OUTSIDE, this.onRelease, this);
    this.listeners.clear();
    this.hit.destroy();
  }

  private scales(): readonly number[] {
    return zoomLevels(
      this.feel.get('cameraOverviewScale'),
      this.feel.get('cameraMidScale'),
      this.feel.get('cameraZoneScale'),
    );
  }

  /** The overview as tuned by the feel settings: the frame the camera starts from and "-" comes back to. */
  private home(): CameraFrame {
    return {
      scale: this.feel.get('cameraOverviewScale'),
      focus: { x: this.feel.get('cameraFocusX'), y: this.feel.get('cameraFocusY') },
    };
  }

  private atOverview(scale: number): boolean {
    return scale <= this.feel.get('cameraOverviewScale') + LEVEL_EPS;
  }

  /** Where the camera sits on the screen now: the anchor (it may be riding), the window, the room. */
  private get space(): CameraSpace {
    return { anchor: this.anchor, window: this.window, bounds: ROOM_BOUNDS };
  }

  private clamp(focus: Point, scale: number): Point {
    return clampFocusNearHome(focus, scale, this.space, this.home());
  }

  /** The frame of a scale: the overview is as tuned, the closer ones stay inside the room. */
  private frameAt(scale: number, focus: Point | null): CameraFrame {
    if (this.atOverview(scale)) return this.home();
    return { scale, focus: this.clamp(focus ?? this.frame.focus, scale) };
  }

  private levelOf(scale: number): number | null {
    const index = this.scales().findIndex((level) => Math.abs(level - scale) <= LEVEL_EPS);
    return index < 0 ? null : index;
  }

  private goTo(scale: number, focus: Point | null): void {
    this.stopMoving();
    this.level = this.levelOf(scale);
    this.goal = scale;
    const to = this.frameAt(scale, focus);
    const from = this.frame;
    const duration = this.feel.get('cameraTravelMs');
    this.emit();
    if (duration <= 0) {
      this.show(to);
      return;
    }
    const progress = { t: 0 };
    this.travel = this.scene.tweens.add({
      targets: progress,
      t: 1,
      duration,
      ease: TRAVEL_EASE,
      onUpdate: () => {
        const t = progress.t;
        this.show({
          scale: from.scale + (to.scale - from.scale) * t,
          focus: {
            x: from.focus.x + (to.focus.x - from.focus.x) * t,
            y: from.focus.y + (to.focus.y - from.focus.y) * t,
          },
        });
      },
      onComplete: () => {
        this.travel = null;
        this.show(to);
      },
    });
  }

  /** A slider moved: a camera resting at a level takes the new numbers at once; a pinched one stays in range. */
  private retune(): void {
    this.stopMoving();
    const level = this.level === null ? undefined : this.scales()[this.level];
    const scale =
      level ??
      Math.min(CAMERA_SCALE_CAP, Math.max(this.feel.get('cameraOverviewScale'), this.frame.scale));
    this.goal = scale;
    this.show(this.frameAt(scale, this.frame.focus));
    this.emit();
  }

  private stopMoving(): void {
    this.travel?.stop();
    this.travel = null;
    this.speed = { x: 0, y: 0 };
  }

  private show(frame: CameraFrame): void {
    this.frame = frame;
    this.apply(frame);
  }

  private apply(frame: CameraFrame): void {
    const at = containerPosition(frame, this.anchor);
    this.stage.setScale(frame.scale).setPosition(at.x, at.y);
  }

  private emit(): void {
    const state = this.state;
    const before = this.published;
    if (
      before &&
      before.active === state.active &&
      before.canZoomIn === state.canZoomIn &&
      before.canZoomOut === state.canZoomOut
    ) {
      return;
    }
    this.published = state;
    this.listeners.forEach((listener) => listener(state));
  }

  private get canPan(): boolean {
    return this.mode === 'free' && !this.atOverview(this.goal);
  }

  private grab(pointer: Phaser.Input.Pointer): void {
    if (this.mode !== 'free') return;
    switch (this.touches.down(pointer)) {
      case 'pinch':
        // The second finger takes the touch over from a drag in progress.
        this.cancelDrag();
        this.settle();
        return;
      case 'drag':
        if (!this.canPan || this.pointerId !== null) return;
        this.settle();
        this.pointerId = pointer.id;
        this.last = { x: pointer.worldX, y: pointer.worldY, at: this.scene.time.now };
        return;
      default:
    }
  }

  /** A finger stops the camera where it is: that scale is now the one it rests at. */
  private settle(): void {
    this.stopMoving();
    this.goal = this.frame.scale;
    this.level = this.levelOf(this.goal);
    this.emit();
  }

  private pinch(step: PinchStep): void {
    const frame = pinchFrame(
      this.frame,
      step.from,
      step.to,
      {
        minScale: this.feel.get('cameraOverviewScale'),
        maxScale: CAMERA_SCALE_CAP,
        gain: this.feel.get('cameraPinchGain'),
      },
      this.space,
      this.home(),
    );
    this.level = null;
    this.goal = frame.scale;
    this.show(frame);
    this.emit();
  }

  /**
   * Р8c: the mouse wheel zooms like a pinch, around the cursor, between the same limits: one notch
   * (100 px of `deltaY`) is `cameraWheelStep` of scale, up or down. Only over the room's window,
   * only while the camera takes part (furnishing), never while a drag or a pinch is going on.
   */
  private onWheel(pointer: Phaser.Input.Pointer, _over: unknown, _dx: number, dy: number): void {
    if (this.mode !== 'free' || this.pointerId !== null || this.touches.pinching) return;
    const at = { x: pointer.worldX, y: pointer.worldY };
    const w = this.window;
    // Outside the window (over the tray, the client's column, the top bar) the wheel is not the room's.
    if (at.x < w.left || at.x > w.right || at.y < w.top || at.y > w.bottom) return;
    this.stopMoving();
    const frame = wheelFrame(
      this.frame,
      at,
      dy,
      this.feel.get('cameraWheelStep'),
      { minScale: this.feel.get('cameraOverviewScale'), maxScale: CAMERA_SCALE_CAP, gain: 1 },
      this.space,
      this.home(),
    );
    // Down to the overview the room goes back to its own frame, as "-" would bring it.
    const settled = this.atOverview(frame.scale) ? this.home() : frame;
    this.level = this.levelOf(settled.scale);
    this.goal = settled.scale;
    this.show(settled);
    this.emit();
  }

  private onMove(pointer: Phaser.Input.Pointer): void {
    const step = this.touches.move(pointer);
    if (step) {
      this.pinch(step);
      return;
    }
    if (pointer.id !== this.pointerId || !pointer.isDown) return;
    const now = this.scene.time.now;
    // The room follows the finger: the focus moves against it, a screen px being 1/scale of world px.
    const scale = this.frame.scale;
    const dx = -(pointer.worldX - this.last.x) / scale;
    const dy = -(pointer.worldY - this.last.y) / scale;
    const focus = this.clamp({ x: this.frame.focus.x + dx, y: this.frame.focus.y + dy }, scale);
    const moved = { x: focus.x - this.frame.focus.x, y: focus.y - this.frame.focus.y };
    const dt = Math.max(1, now - this.last.at);
    this.speed = {
      x: this.speed.x * (1 - SPEED_BLEND) + (moved.x / dt) * SPEED_BLEND,
      y: this.speed.y * (1 - SPEED_BLEND) + (moved.y / dt) * SPEED_BLEND,
    };
    this.last = { x: pointer.worldX, y: pointer.worldY, at: now };
    this.show({ scale, focus });
  }

  private onRelease(pointer: Phaser.Input.Pointer): void {
    // A pinch ends without a throw; the finger left over waits for a new touch before it drags.
    if (this.touches.up(pointer)) {
      this.speed = { x: 0, y: 0 };
      return;
    }
    if (pointer.id !== this.pointerId) return;
    this.pointerId = null;
    if (this.scene.time.now - this.last.at > HOLD_BEFORE_RELEASE_MS) {
      this.speed = { x: 0, y: 0 };
    }
  }

  private cancelDrag(): void {
    this.pointerId = null;
    this.speed = { x: 0, y: 0 };
  }
}
