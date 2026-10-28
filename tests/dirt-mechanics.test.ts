import { describe, expect, it } from 'vitest';
import { isDirected, mechanicOf } from '../src/application/dirt-mechanics';
import { loadGameContent } from '../src/content';

describe('mechanicOf', () => {
  it('drags trash and old furniture, wipes stains', () => {
    expect(mechanicOf('trash')).toBe('drag');
    expect(mechanicOf('furniture')).toBe('drag');
    expect(mechanicOf('stain')).toBe('erase');
  });

  it('pulls wallpaper and boards off, and breaks them where they are tile', () => {
    expect(mechanicOf('wallpaper')).toBe('pull');
    expect(mechanicOf('floor')).toBe('pull');
    expect(mechanicOf('wallpaper', true)).toBe('break');
    expect(mechanicOf('floor', true)).toBe('break');
    expect(mechanicOf('trash', true)).toBe('drag');
  });

  it('says which kinds are taken strip by strip', () => {
    expect(['trash', 'furniture', 'stain'].some((k) => isDirected(k as never))).toBe(false);
    expect(isDirected('wallpaper') && isDirected('floor')).toBe(true);
  });
});

describe('which rooms are tile', () => {
  it('only the bathroom: its walls and floor are broken, the others are torn off', () => {
    const rooms = [...loadGameContent().roomTypes.values()];
    expect(rooms.filter((r) => r.tiled).map((r) => r.id)).toEqual(['bathroom']);
  });
});
