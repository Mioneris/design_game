import { measurePinch, type Pinch } from './camera-math';

/** What the gesture needs of a finger; `Phaser.Input.Pointer` fits. */
export interface Finger {
  readonly id: number;
  readonly worldX: number;
  readonly worldY: number;
}

/** What a new finger on the camera's surface may do. */
export type Touch = 'drag' | 'pinch' | 'ignore';

export interface PinchStep {
  readonly from: Pinch;
  readonly to: Pinch;
}

interface Tracked {
  readonly finger: Finger;
  /** Only a finger that touched down alone may drag; the one left over after a pinch may not. */
  canDrag: boolean;
}

/**
 * Which fingers lie on the camera's surface and whether two of them are pinching. Only fingers
 * whose press the surface took are tracked, so a press on a tab, a card or a button never joins a
 * pinch. A second finger turns the touch into a pinch (the drag, if any, must stop); when one of
 * the two lifts, the other does not go back to dragging until it is lifted and pressed again.
 * No Phaser here: the camera feeds in the fingers and reads the steps.
 */
export class PinchGesture {
  private readonly tracked = new Map<number, Tracked>();
  private pair: [number, number] | null = null;
  private last: Pinch | null = null;

  get pinching(): boolean {
    return this.pair !== null;
  }

  /** A finger pressed the surface: what it may do. The caller starts the drag or the pinch. */
  down(finger: Finger): Touch {
    if (this.tracked.has(finger.id)) return 'ignore';
    if (this.tracked.size >= 2) return 'ignore';
    const alone = this.tracked.size === 0;
    this.tracked.set(finger.id, { finger, canDrag: alone });
    if (alone) return 'drag';
    const [first] = [...this.tracked.keys()];
    if (first === undefined) return 'ignore';
    this.pair = [first, finger.id];
    this.last = this.measure();
    return 'pinch';
  }

  /** A finger moved: the step of the pinch if it is one of the two, else null. */
  move(finger: Finger): PinchStep | null {
    if (!this.pair || !this.last || !this.pair.includes(finger.id)) return null;
    const to = this.measure();
    if (!to) return null;
    const step = { from: this.last, to };
    this.last = to;
    return step;
  }

  /** A finger lifted. True when that ended a pinch. */
  up(finger: Finger): boolean {
    const wasPinching = this.pair?.includes(finger.id) ?? false;
    this.tracked.delete(finger.id);
    if (wasPinching) {
      this.pair = null;
      this.last = null;
      for (const rest of this.tracked.values()) rest.canDrag = false;
    }
    return wasPinching;
  }

  /** Whether `finger` may drag (it went down alone and no pinch has taken it over). */
  canDrag(finger: Finger): boolean {
    return this.tracked.get(finger.id)?.canDrag ?? false;
  }

  /** Forget every finger (the camera stopped taking part). */
  clear(): void {
    this.tracked.clear();
    this.pair = null;
    this.last = null;
  }

  private measure(): Pinch | null {
    if (!this.pair) return null;
    const a = this.tracked.get(this.pair[0])?.finger;
    const b = this.tracked.get(this.pair[1])?.finger;
    if (!a || !b) return null;
    return measurePinch({ x: a.worldX, y: a.worldY }, { x: b.worldX, y: b.worldY });
  }
}
