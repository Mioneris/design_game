import { describe, expect, it } from 'vitest';
import { PinchGesture, type Finger } from '../src/presentation/pinch-gesture';

interface Mutable {
  id: number;
  worldX: number;
  worldY: number;
}
const finger = (id: number, x: number, y: number): Mutable => ({ id, worldX: x, worldY: y });
const put = (f: Mutable, x: number, y: number): Finger => {
  f.worldX = x;
  f.worldY = y;
  return f;
};

describe('PinchGesture', () => {
  it('lets a single finger drag', () => {
    const gesture = new PinchGesture();
    const a = finger(1, 100, 100);
    expect(gesture.down(a)).toBe('drag');
    expect(gesture.canDrag(a)).toBe(true);
    expect(gesture.pinching).toBe(false);
    expect(gesture.move(a)).toBeNull();
  });

  it('turns the second finger into a pinch that takes the drag over', () => {
    const gesture = new PinchGesture();
    const a = finger(1, 100, 100);
    const b = finger(2, 200, 100);
    gesture.down(a);
    expect(gesture.down(b)).toBe('pinch');
    expect(gesture.pinching).toBe(true);
  });

  it('measures the steps between the fingers', () => {
    const gesture = new PinchGesture();
    const a = finger(1, 100, 100);
    const b = finger(2, 200, 100);
    gesture.down(a);
    gesture.down(b);
    const step = gesture.move(put(b, 300, 100));
    expect(step?.from).toEqual({ center: { x: 150, y: 100 }, distance: 100 });
    expect(step?.to).toEqual({ center: { x: 200, y: 100 }, distance: 200 });
    // the next step starts where this one ended
    const next = gesture.move(put(a, 150, 100));
    expect(next?.from).toEqual(step?.to);
    expect(next?.to.distance).toBe(150);
  });

  it('does not let the finger left after a pinch drag', () => {
    const gesture = new PinchGesture();
    const a = finger(1, 100, 100);
    const b = finger(2, 200, 100);
    gesture.down(a);
    gesture.down(b);
    expect(gesture.up(b)).toBe(true);
    expect(gesture.pinching).toBe(false);
    expect(gesture.canDrag(a)).toBe(false);
    expect(gesture.move(put(a, 120, 100))).toBeNull();
    // lifted and pressed again, it may drag
    expect(gesture.up(a)).toBe(false);
    expect(gesture.down(a)).toBe('drag');
    expect(gesture.canDrag(a)).toBe(true);
  });

  it('pinches again when a new finger joins the one left over', () => {
    const gesture = new PinchGesture();
    const a = finger(1, 100, 100);
    const b = finger(2, 200, 100);
    const c = finger(2, 220, 100);
    gesture.down(a);
    gesture.down(b);
    gesture.up(b);
    expect(gesture.down(c)).toBe('pinch');
    expect(gesture.move(put(c, 260, 100))?.to.distance).toBe(160);
  });

  it('ignores a third finger and a finger pressed twice', () => {
    const gesture = new PinchGesture();
    const a = finger(1, 0, 0);
    const b = finger(2, 10, 0);
    const c = finger(3, 20, 0);
    gesture.down(a);
    gesture.down(b);
    expect(gesture.down(c)).toBe('ignore');
    expect(gesture.down(a)).toBe('ignore');
    expect(gesture.move(put(c, 90, 0))).toBeNull();
    expect(gesture.up(c)).toBe(false);
    expect(gesture.pinching).toBe(true);
  });

  it('forgets everything on clear', () => {
    const gesture = new PinchGesture();
    const a = finger(1, 0, 0);
    gesture.down(a);
    gesture.down(finger(2, 10, 0));
    gesture.clear();
    expect(gesture.pinching).toBe(false);
    expect(gesture.down(a)).toBe('drag');
  });

  it('knows nothing of fingers that never touched the surface', () => {
    const gesture = new PinchGesture();
    const tab = finger(2, 50, 440);
    expect(gesture.canDrag(tab)).toBe(false);
    expect(gesture.up(tab)).toBe(false);
    expect(gesture.move(tab)).toBeNull();
  });
});
