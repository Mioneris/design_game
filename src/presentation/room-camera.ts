import Phaser from 'phaser';
import type { FeelSettings } from '../application/feel';
import type { CameraMode } from '../application/room-view';
import {
  clampFocus,
  containerPosition,
  inertiaStep,
  stepLevel,
  zoomLevels,
  type CameraFrame,
  type Point,
} from './camera-math';
import { ROOM_BOUNDS } from './iso';
import { ROOM_ANCHOR, SCREEN } from './layout';

const OVERVIEW = 0;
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
 * overview and two closer ones; the overview is the frame of the feel settings, the closer ones
 * are clamped to the room. The mode comes from the application (`CameraMode`): while it is
 * `fixed` (cleaning) the camera stays on the overview and the drag is off, because the finger is
 * busy with the dirt. The drag only works above the overview, on the window under the UI, so taps
 * on tabs and cards never reach it.
 */
export class RoomCamera {
  private mode: CameraMode = 'fixed';
  private level = OVERVIEW;
  private frame: CameraFrame;
  private travel: Phaser.Tweens.Tween | null = null;
  private pointerId: number | null = null;
  private last = { x: 0, y: 0, at: 0 };
  private speed = { x: 0, y: 0 };
  private readonly listeners = new Set<(state: CameraState) => void>();
  private readonly unsubscribe: () => void;
  private readonly hit: Phaser.GameObjects.Zone;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly stage: Phaser.GameObjects.Container,
    private readonly feel: FeelSettings,
  ) {
    this.frame = this.targetFrame(OVERVIEW, null);
    this.apply(this.frame);

    // Created after the world and before the UI, so the UI's own buttons take their taps first.
    const { left, top, right, bottom } = SCREEN.roomWindow;
    this.hit = scene.add
      .zone(left, top, right - left, bottom - top)
      .setOrigin(0)
      .setInteractive();
    this.hit.on(Phaser.Input.Events.POINTER_DOWN, (pointer: Phaser.Input.Pointer) =>
      this.grab(pointer),
    );
    scene.input.on(Phaser.Input.Events.POINTER_MOVE, this.onMove, this);
    scene.input.on(Phaser.Input.Events.POINTER_UP, this.onRelease, this);
    scene.input.on(Phaser.Input.Events.POINTER_UP_OUTSIDE, this.onRelease, this);
    this.unsubscribe = feel.subscribe((key) => {
      if (key.startsWith('camera') && key !== 'cameraTravelMs') this.retune();
    });
  }

  /** The invisible surface under the UI that takes the drag; other gestures let it lie under a press. */
  get surface(): Phaser.GameObjects.Zone {
    return this.hit;
  }

  get state(): CameraState {
    const free = this.mode === 'free';
    return {
      active: free,
      canZoomIn: free && this.level < this.scales().length - 1,
      canZoomOut: free && this.level > OVERVIEW,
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
      this.goTo(OVERVIEW, null);
    }
    this.emit();
  }

  /** Auto-approach: the camera rides to `center` at the closest level. */
  focusZone(center: Point): void {
    if (this.mode !== 'free') return;
    this.goTo(this.scales().length - 1, center);
  }

  /** "+": one level closer; from the overview it goes to `center` (the active zone). */
  zoomIn(center: Point | null): void {
    if (this.mode !== 'free') return;
    const level = stepLevel(this.level, 1, this.scales().length);
    if (level === this.level) return;
    this.goTo(level, this.level === OVERVIEW ? center : null);
  }

  /** "-": one level back, down to the overview. */
  zoomOut(): void {
    if (this.mode !== 'free') return;
    const level = stepLevel(this.level, -1, this.scales().length);
    if (level === this.level) return;
    this.goTo(level, null);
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
    this.unsubscribe();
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

  private clamp(focus: Point, scale: number): Point {
    return clampFocus(focus, scale, ROOM_ANCHOR, SCREEN.roomWindow, ROOM_BOUNDS);
  }

  /** The frame of a level: the overview is as tuned, the closer ones stay inside the room. */
  private targetFrame(level: number, focus: Point | null): CameraFrame {
    const scale = this.scales()[level] ?? this.scales()[OVERVIEW] ?? 1;
    if (level === OVERVIEW) {
      return {
        scale,
        focus: { x: this.feel.get('cameraFocusX'), y: this.feel.get('cameraFocusY') },
      };
    }
    return { scale, focus: this.clamp(focus ?? this.frame.focus, scale) };
  }

  private goTo(level: number, focus: Point | null): void {
    this.stopMoving();
    this.level = level;
    const to = this.targetFrame(level, focus);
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

  /** A slider moved: the current level takes the new numbers at once. */
  private retune(): void {
    this.stopMoving();
    this.show(this.targetFrame(this.level, this.frame.focus));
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
    const at = containerPosition(frame, ROOM_ANCHOR);
    this.stage.setScale(frame.scale).setPosition(at.x, at.y);
  }

  private emit(): void {
    const state = this.state;
    this.listeners.forEach((listener) => listener(state));
  }

  private get canPan(): boolean {
    return this.mode === 'free' && this.level > OVERVIEW;
  }

  private grab(pointer: Phaser.Input.Pointer): void {
    if (!this.canPan || this.pointerId !== null) return;
    this.stopMoving();
    this.pointerId = pointer.id;
    this.last = { x: pointer.worldX, y: pointer.worldY, at: this.scene.time.now };
  }

  private onMove(pointer: Phaser.Input.Pointer): void {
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
