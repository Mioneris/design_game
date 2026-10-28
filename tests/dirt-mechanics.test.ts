import { describe, expect, it } from 'vitest';
import { canBreak, isDirected, mechanicOf } from '../src/application/dirt-mechanics';
import { loadGameContent } from '../src/content';

describe('mechanicOf', () => {
  it('drags trash and old furniture, wipes stains', () => {
    expect(mechanicOf('trash')).toBe('drag');
    expect(mechanicOf('furniture')).toBe('drag');
    expect(mechanicOf('stain')).toBe('erase');
  });

  it('pulls wallpaper off, breaks it where the room is tile, and always breaks the floor', () => {
    expect(mechanicOf('wallpaper')).toBe('pull');
    expect(mechanicOf('floor')).toBe('break');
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

describe('canBreak', () => {
  const task = (kind: 'trash' | 'stain' | 'furniture' | 'floor' | 'wallpaper', done = false) => ({
    kind,
    done,
  });

  it('is open when only the floor and the wallpaper are left', () => {
    expect(canBreak([task('floor'), task('wallpaper')])).toBe(true);
    expect(canBreak([])).toBe(true);
  });

  it('waits for trash, stains and old furniture', () => {
    for (const kind of ['trash', 'stain', 'furniture'] as const) {
      expect(canBreak([task(kind), task('floor')])).toBe(false);
      expect(canBreak([task(kind, true), task('floor')])).toBe(true);
    }
  });
});
