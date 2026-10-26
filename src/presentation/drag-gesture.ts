import type Phaser from 'phaser';
import type { Point, Rect } from './camera-math';
import { clampTo, velocityOf, type Sample, type Velocity } from './fling-math';

export interface DragHandlers<T> {
  /** The finger moved (held inside the bounds); points are scene coordinates. */
  move(target: T, point: Point): void;
  /** The finger let go, with the speed it had. */
  release(target: T, point: Point, velocity: Velocity): void;
}

const KEEP_SAMPLES = 8;

/**
 * When the finger was there: the browser's stamp of the touch event. Phaser handles the events once
 * per frame, so the time of handling would put every move of a frame at one moment.
 */
function timeOf(pointer: Phaser.Input.Pointer): number {
  return pointer.event?.timeStamp ?? performance.now();
}

/**
 * The drag gesture, reusable (trash now, old furniture in Ф10): one finger holds one target, is
 * held inside `bounds`, and on letting go hands over the speed it had. It knows nothing of Phaser's
 * input events or of what is dragged: the caller picks the target and feeds the pointer in.
 */
export class DragGesture<T> {
  private held: { target: T; pointerId: number } | null = null;
  private samples: Sample[] = [];

  constructor(
    private readonly bounds: Rect,
    private readonly handlers: DragHandlers<T>,
  ) {}

  get active(): boolean {
    return this.held !== null;
  }

  get target(): T | null {
    return this.held?.target ?? null;
  }

  begin(target: T, pointer: Phaser.Input.Pointer): void {
    this.held = { target, pointerId: pointer.id };
    this.samples = [];
    this.sample(pointer);
  }

  move(pointer: Phaser.Input.Pointer): void {
    if (!this.held || pointer.id !== this.held.pointerId) return;
    this.handlers.move(this.held.target, this.sample(pointer));
  }

  end(pointer: Phaser.Input.Pointer): void {
    if (!this.held || pointer.id !== this.held.pointerId) return;
    const { target } = this.held;
    const point = this.sample(pointer);
    const velocity = velocityOf(this.samples, timeOf(pointer));
    this.held = null;
    this.samples = [];
    this.handlers.release(target, point, velocity);
  }

  /** Lets go without a release (the scene is going away). */
  cancel(): void {
    this.held = null;
    this.samples = [];
  }

  private sample(pointer: Phaser.Input.Pointer): Point {
    const point = clampTo({ x: pointer.worldX, y: pointer.worldY }, this.bounds);
    this.samples.push({ ...point, t: timeOf(pointer) });
    if (this.samples.length > KEEP_SAMPLES) this.samples.shift();
    return point;
  }
}
