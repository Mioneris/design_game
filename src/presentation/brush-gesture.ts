import type { Point } from './camera-math';

export interface BrushHandlers {
  /** The brush went from one point to the next. */
  stroke(from: Point, to: Point): void;
  /** The finger let go: the stroke is over. */
  end(): void;
}

/**
 * The erase gesture, reusable (stains now, wallpaper and floor in Ф10): a finger that moves leaves
 * strokes from point to point; the caller says where the paint is and what a stroke wipes. Points
 * are in whatever coordinates the caller works in.
 */
export class BrushGesture {
  private pointerId: number | null = null;
  private last: Point | null = null;

  constructor(private readonly handlers: BrushHandlers) {}

  get active(): boolean {
    return this.pointerId !== null;
  }

  begin(pointerId: number, at: Point): void {
    this.pointerId = pointerId;
    this.last = at;
    // A press without a move still wipes under the finger.
    this.handlers.stroke(at, at);
  }

  move(pointerId: number, at: Point): void {
    if (pointerId !== this.pointerId || !this.last) return;
    this.handlers.stroke(this.last, at);
    this.last = at;
  }

  end(pointerId: number): void {
    if (pointerId !== this.pointerId) return;
    this.pointerId = null;
    this.last = null;
    this.handlers.end();
  }

  cancel(): void {
    this.pointerId = null;
    this.last = null;
  }
}
