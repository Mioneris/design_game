import { describe, expect, it } from 'vitest';
import { inDeliveryArea } from '../src/presentation/delivery-geometry';
import { ROOM_OUTLINE } from '../src/presentation/iso';
import { SCREEN } from '../src/presentation/layout';
import { deliveryTarget, fingerPose, type Gesture } from '../src/presentation/tutorial-geometry';

const window = SCREEN.deliveryWindow;
const INSET = 12;

describe('deliveryTarget', () => {
  it('leads a piece from inside the room into the lit area behind it', () => {
    const from = { x: 150, y: 300 };
    const to = deliveryTarget(from, ROOM_OUTLINE, window, INSET);
    expect(to).not.toBeNull();
    expect(inDeliveryArea(to!, window, ROOM_OUTLINE, INSET)).toBe(true);
    // Away from the middle of the room: the target is further from it than the piece.
    expect(Math.hypot(to!.x - 180, to!.y - 285)).toBeGreaterThan(
      Math.hypot(from.x - 180, from.y - 285),
    );
  });

  it('works for a piece in the middle of the room too', () => {
    const middle = { x: 180, y: (ROOM_OUTLINE[1]!.y + ROOM_OUTLINE[4]!.y) / 2 };
    expect(deliveryTarget(middle, ROOM_OUTLINE, window, INSET)).not.toBeNull();
  });

  it('gives up when the way out leaves the window', () => {
    const tiny = { left: 170, top: 270, right: 190, bottom: 300 };
    expect(deliveryTarget({ x: 180, y: 285 }, ROOM_OUTLINE, tiny, INSET)).toBeNull();
  });
});

describe('fingerPose', () => {
  const at = { x: 100, y: 200 };
  const tap: Gesture = { kind: 'tap', at };
  const drag: Gesture = { kind: 'drag', from: { x: 100, y: 200 }, to: { x: 40, y: 140 } };
  const rub: Gesture = { kind: 'rub', at };

  it.each([tap, drag, rub])('fades in from nothing and out to nothing (%j)', (gesture) => {
    expect(fingerPose(gesture, 0).alpha).toBe(0);
    expect(fingerPose(gesture, 0.5).alpha).toBe(1);
    expect(fingerPose(gesture, 0.9999).alpha).toBeLessThan(0.01);
  });

  it('a tap stays on its spot and presses down', () => {
    const rest = fingerPose(tap, 0.1);
    const pressed = fingerPose(tap, 0.4);
    expect(rest).toMatchObject({ x: 100, scale: 1 });
    expect(pressed.x).toBe(100);
    expect(pressed.scale).toBeLessThan(1);
  });

  it('a drag takes hold at the start, arrives at the end and lets go there', () => {
    expect(fingerPose(drag, 0.2)).toMatchObject({ x: 100, y: 200 });
    expect(fingerPose(drag, 0.76)).toMatchObject({ x: 40, y: 140 });
    expect(fingerPose(drag, 0.5).scale).toBeLessThan(1);
    expect(fingerPose(drag, 0.86).scale).toBe(1);
  });

  it('a rub swings back and forth around the stain and stays near it', () => {
    const xs = Array.from({ length: 41 }, (_, i) => fingerPose(rub, 0.22 + (0.6 * i) / 40).x);
    expect(Math.min(...xs)).toBeLessThan(90);
    expect(Math.max(...xs)).toBeGreaterThan(110);
    for (const x of xs) expect(Math.abs(x - 100)).toBeLessThanOrEqual(16.001);
  });
});
