import { describe, expect, it } from 'vitest';
import { GRID_N, onFloor, project, unproject } from '../src/presentation/iso';

describe('onFloor', () => {
  it('holds the cells of the floor and its edges', () => {
    expect(onFloor({ u: 0, v: 0 })).toBe(true);
    expect(onFloor({ u: GRID_N, v: GRID_N })).toBe(true);
    expect(onFloor({ u: 3, v: 2.5 })).toBe(true);
  });

  it('a piece let go below the room is off the floor (the stuck table, 30.10.2026)', () => {
    // Under the front corner of the slab, where the tray stands when it is shown.
    const below = project(GRID_N, GRID_N);
    expect(onFloor(unproject(below.x, below.y + 60))).toBe(false);
    expect(onFloor(unproject(below.x + 40, below.y + 140))).toBe(false);
  });

  it('past the side edges and behind the walls is off the floor too', () => {
    expect(onFloor({ u: -0.2, v: 3 })).toBe(false);
    expect(onFloor({ u: 3, v: GRID_N + 0.1 })).toBe(false);
  });
});
