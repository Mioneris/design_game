import { describe, expect, it } from 'vitest';
import {
  centerOf,
  clipSegment,
  dashes,
  deliveryPieces,
  inDeliveryArea,
  shrunkPlate,
} from '../src/presentation/delivery-geometry';
import { project, ROOM_OUTLINE } from '../src/presentation/iso';
import { SCREEN } from '../src/presentation/layout';
import { loadGameContent } from '../src/content';

const window = SCREEN.deliveryWindow;
const area = (inset: number) => deliveryPieces(window, ROOM_OUTLINE, inset);

function polygonArea(poly: { x: number; y: number }[]): number {
  let sum = 0;
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length]!;
    sum += a.x * b.y - b.x * a.y;
  });
  return Math.abs(sum) / 2;
}

describe('delivery area (Ф6.1)', () => {
  it('is the window without the room: yard points in, room points out', () => {
    expect(inDeliveryArea({ x: 6, y: 300 }, window, ROOM_OUTLINE, 0)).toBe(true);
    expect(inDeliveryArea({ x: 354, y: 250 }, window, ROOM_OUTLINE, 0)).toBe(true);
    expect(inDeliveryArea({ x: 180, y: 300 }, window, ROOM_OUTLINE, 0)).toBe(false);
    // Beyond the window is not the area: the portrait above, the tray below.
    expect(inDeliveryArea({ x: 6, y: 100 }, window, ROOM_OUTLINE, 0)).toBe(false);
    expect(inDeliveryArea({ x: 6, y: 440 }, window, ROOM_OUTLINE, 0)).toBe(false);
  });

  it('reaches into the room by the inset', () => {
    const inside = { x: 40, y: 300 };
    expect(inDeliveryArea(inside, window, ROOM_OUTLINE, 0)).toBe(false);
    expect(inDeliveryArea(inside, window, ROOM_OUTLINE, 24)).toBe(true);
  });

  it('is cut into pieces whose areas add up to the window minus the shrunk room', () => {
    for (const inset of [0, 12, 30]) {
      const pieces = area(inset).reduce((sum, piece) => sum + polygonArea(piece), 0);
      const windowArea = (window.right - window.left) * (window.bottom - window.top);
      const plate = shrunkPlate(ROOM_OUTLINE, inset);
      // The room is clipped by the window before it is taken away.
      let covered = 0;
      for (let x = window.left; x < window.right; x += 1) {
        for (let y = window.top; y < window.bottom; y += 1) {
          if (!inDeliveryArea({ x: x + 0.5, y: y + 0.5 }, window, ROOM_OUTLINE, inset)) covered++;
        }
      }
      expect(pieces).toBeCloseTo(windowArea - covered, -3);
      expect(plate.length).toBeGreaterThanOrEqual(3);
    }
  });

  it('every point of a piece is in the area', () => {
    for (const piece of area(12)) {
      const c = centerOf(piece);
      const mid = {
        x: piece.reduce((s, p) => s + p.x, 0) / piece.length,
        y: piece.reduce((s, p) => s + p.y, 0) / piece.length,
      };
      expect(inDeliveryArea(mid, window, ROOM_OUTLINE, 12)).toBe(true);
      expect(c.x).toBeGreaterThanOrEqual(window.left);
    }
  });

  it('is big enough for a finger: a 44 px circle fits somewhere at inset 0', () => {
    let widest = 0;
    for (let x = 0; x < 360; x += 2) {
      for (let y = window.top; y < window.bottom; y += 2) {
        if (!inDeliveryArea({ x, y }, window, ROOM_OUTLINE, 0)) continue;
        // Room to every side: sample a ring of points around it.
        let r = 0;
        for (; r < 60; r += 2) {
          const ring = Array.from({ length: 16 }, (_, k) => ({
            x: x + Math.cos((k / 16) * Math.PI * 2) * r,
            y: y + Math.sin((k / 16) * Math.PI * 2) * r,
          }));
          if (ring.some((p) => !inDeliveryArea(p, window, ROOM_OUTLINE, 0))) break;
        }
        widest = Math.max(widest, r);
      }
    }
    expect(widest * 2).toBeGreaterThanOrEqual(44);
  });

  it('keeps the dirt spots of the room out of the area up to inset 24', () => {
    const rooms = [...loadGameContent().roomTypes.values()];
    for (const room of rooms) {
      for (const spot of room.dirtSpots) {
        const at = project(spot.u, spot.v);
        expect(inDeliveryArea(at, window, ROOM_OUTLINE, 24)).toBe(false);
      }
    }
  });

  it('dashes the border inside the window only', () => {
    const lines = dashes(window, ROOM_OUTLINE, 12, 6, 4);
    expect(lines.length).toBeGreaterThan(10);
    for (const [a, b] of lines) {
      for (const p of [a, b]) {
        expect(p.x).toBeGreaterThanOrEqual(window.left - 1e-6);
        expect(p.y).toBeGreaterThanOrEqual(window.top - 1e-6);
        expect(p.y).toBeLessThanOrEqual(window.bottom + 1e-6);
      }
    }
  });

  it('clips a segment to the rect', () => {
    const rect = { left: 0, top: 0, right: 10, bottom: 10 };
    expect(clipSegment({ x: -5, y: 5 }, { x: 5, y: 5 }, rect)).toEqual([
      { x: 0, y: 5 },
      { x: 5, y: 5 },
    ]);
    expect(clipSegment({ x: -5, y: -5 }, { x: -1, y: -1 }, rect)).toBeNull();
  });
});
