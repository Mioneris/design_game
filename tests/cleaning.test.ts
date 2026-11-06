import { describe, expect, it } from 'vitest';
import {
  CleaningTask,
  FLOOR_TASK_ID,
  floorNeedsStripping,
  furnitureAssetOf,
  furnitureCountFor,
  furnitureTaskId,
  layoutDirt,
  wallPlaneOf,
  wallpaperTaskId,
} from '../src/domain/cleaning';
import { DomainError } from '../src/domain/errors';
import { roomTypeId } from '../src/domain/ids';
import { Rng } from '../src/domain/rng';
import { loadGameContent } from '../src/content';
import { testContent } from './helpers/content';

const room = testContent().roomTypes.get(roomTypeId('r1'))!;
const rules = testContent().economy.cleaning;
const spotTasks = (tasks: CleaningTask[]) =>
  tasks.filter((t) => t.kind === 'trash' || t.kind === 'stain');

describe('layoutDirt (T5: layout comes from the seed)', () => {
  it('is identical for the same seed and differs between seeds', () => {
    const snap = (seed: number) => layoutDirt(room, seed, rules).map((t) => t.toSnapshot());
    expect(snap(1)).toEqual(snap(1));
    const variants = new Set([1, 2, 3, 4, 5, 6].map((seed) => JSON.stringify(snap(seed))));
    expect(variants.size).toBeGreaterThan(1);
  });

  it('places the configured counts of each kind', () => {
    const tasks = layoutDirt(room, 9, rules);
    expect(tasks.filter((t) => t.kind === 'trash')).toHaveLength(2);
    expect(tasks.filter((t) => t.kind === 'stain')).toHaveLength(1);
  });

  it('never puts two tasks on one cell, and only on spots that allow the kind', () => {
    for (let seed = 0; seed < 50; seed++) {
      const tasks = spotTasks(layoutDirt(room, seed, rules));
      const cells = tasks.map((t) => `${t.u},${t.v}`);
      expect(new Set(cells).size).toBe(cells.length);
      for (const t of tasks) {
        const spot = room.dirtSpots.find((s) => s.u === t.u && s.v === t.v);
        expect(spot?.kinds).toContain(t.kind);
      }
    }
  });

  it('stains finish at the configured threshold, trash only at 100%', () => {
    const tasks = layoutDirt(room, 4, { ...rules, stainDoneThreshold: 0.7 });
    expect(tasks.filter((t) => t.kind === 'stain').every((t) => t.completeAt === 0.7)).toBe(true);
    expect(tasks.filter((t) => t.kind === 'trash').every((t) => t.completeAt === 1)).toBe(true);
  });

  it('gives a room without dirt counts no tasks', () => {
    const clean = testContent().roomTypes.get(roomTypeId('r2'))!;
    expect(layoutDirt(clean, 1, { ...rules, floorDamagedChance: 0 })).toEqual([]);
  });
});

describe('layoutDirt: furniture, wallpaper and the floor', () => {
  const tasksOf = (seed: number) => layoutDirt(room, seed, rules);

  it('hands out the configured counts, from the listed pieces and walls', () => {
    for (let seed = 0; seed < 40; seed++) {
      const tasks = tasksOf(seed);
      const furniture = tasks.filter((t) => t.kind === 'furniture');
      const walls = tasks.filter((t) => t.kind === 'wallpaper');
      // Two pieces in the pool and a minimum of two: both are tasks.
      expect(furniture).toHaveLength(2);
      expect(walls.length).toBeGreaterThanOrEqual(1);
      expect(walls.length).toBeLessThanOrEqual(2);
      expect(['old-a', 'old-b']).toContain(furnitureAssetOf(furniture[0]!));
      expect(['L', 'R']).toContain(wallPlaneOf(walls[0]!));
      expect(tasks.filter((t) => t.kind === 'floor').length).toBeLessThanOrEqual(1);
    }
  });

  it('names the tasks by what they are, so the scene finds the asset', () => {
    expect(furnitureTaskId('old-sofa')).toBe('furniture:old-sofa');
    expect(wallpaperTaskId('L')).toBe('wallpaper:L');
    const [floor] = layoutDirt(room, 1, { ...rules, floorDamagedChance: 1 }).filter(
      (t) => t.kind === 'floor',
    );
    expect(floor?.id).toBe(FLOOR_TASK_ID);
    expect(furnitureAssetOf(floor!)).toBeNull();
    expect(wallPlaneOf(floor!)).toBeNull();
  });

  it('needs the whole piece moved and the whole wall and floor peeled', () => {
    const tasks = layoutDirt(room, 3, { ...rules, floorDamagedChance: 1 });
    for (const kind of ['furniture', 'wallpaper', 'floor'] as const) {
      const ofKind = tasks.filter((t) => t.kind === kind);
      expect(ofKind.length).toBeGreaterThan(0);
      expect(ofKind.every((t) => t.completeAt === 1)).toBe(true);
    }
  });

  it('leaves the trash and the stains where they were before these tasks existed', () => {
    const bare = {
      ...room,
      removals: {
        ...room.removals,
        furniture: [],
        wallpaperCount: { min: 0, max: 0 },
      },
    };
    for (let seed = 0; seed < 30; seed++) {
      const without = layoutDirt(bare, seed, { ...rules, floorDamagedChance: 0 });
      expect(spotTasks(tasksOf(seed)).map((t) => t.toSnapshot())).toEqual(
        without.map((t) => t.toSnapshot()),
      );
    }
  });
});

describe('floorNeedsStripping (the floor rule)', () => {
  it('is the same for the same room seed, whatever else is rolled', () => {
    for (let seed = 0; seed < 30; seed++) {
      expect(floorNeedsStripping(seed, 0.5)).toBe(floorNeedsStripping(seed, 0.5));
    }
  });

  it('never tears up a floor at chance 0 and always does at chance 1', () => {
    for (let seed = 0; seed < 30; seed++) {
      expect(floorNeedsStripping(seed, 0)).toBe(false);
      expect(floorNeedsStripping(seed, 1)).toBe(true);
    }
  });

  it('follows the chance over many rooms', () => {
    const ruined = Array.from({ length: 400 }, (_, seed) => floorNeedsStripping(seed, 0.3));
    const share = ruined.filter(Boolean).length / ruined.length;
    expect(share).toBeGreaterThan(0.2);
    expect(share).toBeLessThan(0.4);
  });

  it('puts a floor task in the room exactly when the rule says so', () => {
    for (let seed = 0; seed < 40; seed++) {
      const has = layoutDirt(room, seed, rules).some((t) => t.kind === 'floor');
      expect(has).toBe(floorNeedsStripping(seed, rules.floorDamagedChance));
    }
  });
});

describe('CleaningTask', () => {
  const stain = () => CleaningTask.create('stain_1', 'stain', 0, 0, 0.85);

  it('progress only grows', () => {
    const task = stain();
    expect(task.report(0.5)).toEqual({ progressed: true, completed: false });
    expect(task.report(0.3)).toEqual({ progressed: false, completed: false });
    expect(task.progress).toBe(0.5);
  });

  it('completes at the threshold and snaps to 100%', () => {
    const task = stain();
    expect(task.report(0.84).completed).toBe(false);
    expect(task.report(0.85)).toEqual({ progressed: true, completed: true });
    expect(task.done).toBe(true);
    expect(task.progress).toBe(1);
  });

  it('ignores reports after completion', () => {
    const task = stain();
    task.report(1);
    expect(task.report(1)).toEqual({ progressed: false, completed: false });
  });

  it.each([-0.1, 1.1, Number.NaN])('rejects progress %s', (value) => {
    expect(() => stain().report(value)).toThrow(DomainError);
  });

  it('survives a snapshot round trip', () => {
    const task = stain();
    task.report(0.4);
    expect(CleaningTask.restore(task.toSnapshot()).toSnapshot()).toEqual(task.toSnapshot());
  });
});

describe('furnitureCountFor (60–100% of the pieces, at least two)', () => {
  const share = { furnitureShare: { min: 0.6, max: 1 }, furnitureMin: 2 };
  const counts = (total: number): Set<number> =>
    new Set(
      Array.from({ length: 300 }, (_, seed) => furnitureCountFor(total, share, new Rng(seed))),
    );

  it.each([
    [0, [0]],
    [1, [1]],
    [2, [2]],
    [3, [2, 3]],
    [4, [3, 4]],
    [5, [3, 4, 5]],
    [10, [6, 7, 8, 9, 10]],
  ])('a pool of %i gives %j', (total, wanted) => {
    expect([...counts(total)].sort((a, b) => a - b)).toEqual(wanted);
  });
});

describe('layoutDirt: a fixed set with counts (Р7, the first order)', () => {
  const fixed = {
    furniture: 'none',
    wallpaper: ['L', 'R'],
    floor: true,
    trash: 2,
    stain: 1,
  } as const;

  it('has the given trash and stains, no old furniture, both walls and the floor', () => {
    for (let seed = 0; seed < 40; seed++) {
      const tasks = layoutDirt(room, seed, rules, { fixed });
      expect(tasks.filter((t) => t.kind === 'trash')).toHaveLength(2);
      expect(tasks.filter((t) => t.kind === 'stain')).toHaveLength(1);
      expect(tasks.filter((t) => t.kind === 'furniture')).toHaveLength(0);
      expect(tasks.filter((t) => t.kind === 'wallpaper').map((t) => t.id)).toEqual([
        'wallpaper:L',
        'wallpaper:R',
      ]);
      expect(tasks.filter((t) => t.kind === 'floor')).toHaveLength(1);
    }
  });

  it('a set without counts keeps the trash and stains of the seed (Р6a orders do not change)', () => {
    const plain = { furniture: 'all', wallpaper: ['L'], floor: false } as const;
    for (let seed = 0; seed < 20; seed++) {
      const spots = (fixedSet?: typeof plain) =>
        layoutDirt(room, seed, rules, fixedSet ? { fixed: fixedSet } : {})
          .filter((t) => t.kind === 'trash' || t.kind === 'stain')
          .map((t) => `${t.id}@${t.u},${t.v}`);
      expect(spots(plain)).toEqual(spots());
    }
  });

  it('every order has the new kinds again', () => {
    const kinds = new Set(
      Array.from({ length: 20 }, (_, seed) =>
        layoutDirt(room, seed, rules).map((t) => t.kind),
      ).flat(),
    );
    expect(kinds).toEqual(new Set(['trash', 'stain', 'furniture', 'wallpaper', 'floor']));
  });
});

describe('layoutDirt: the real rooms (Ф10.6)', () => {
  const content = loadGameContent();
  const { cleaning } = content.economy;

  it.each([...content.roomTypes.values()].map((r) => [r.id, r] as const))(
    '%s: counts stay in the ranges of the plan and the spots are enough',
    (_id, roomType) => {
      const total = roomType.removals.furniture.length;
      const lowest = Math.min(total, Math.max(2, Math.ceil(total * 0.6 - 1e-9)));
      for (let seed = 0; seed < 300; seed++) {
        const tasks = layoutDirt(roomType, seed, cleaning);
        const of = (kind: string) => tasks.filter((t) => t.kind === kind).length;
        expect(of('trash')).toBeGreaterThanOrEqual(5);
        expect(of('trash')).toBeLessThanOrEqual(8);
        expect(of('stain')).toBeGreaterThanOrEqual(3);
        expect(of('stain')).toBeLessThanOrEqual(5);
        expect(of('furniture')).toBeGreaterThanOrEqual(lowest);
        expect(of('furniture')).toBeLessThanOrEqual(total);
        expect(of('wallpaper')).toBeGreaterThanOrEqual(1);
        expect(of('wallpaper')).toBeLessThanOrEqual(2);
        expect(of('floor')).toBeLessThanOrEqual(1);
      }
    },
  );

  it('orders of one room on different seeds do not repeat one set of tasks', () => {
    const kitchen = content.roomTypes.get(roomTypeId('kitchen'))!;
    const sets = new Set(
      Array.from({ length: 30 }, (_, seed) =>
        layoutDirt(kitchen, seed, cleaning)
          .filter((t) => t.kind === 'furniture' || t.kind === 'wallpaper' || t.kind === 'floor')
          .map((t) => t.id)
          .sort()
          .join('|'),
      ),
    );
    expect(sets.size).toBeGreaterThanOrEqual(8);
  });

  it('tears up the floor in about 70% of the rooms', () => {
    const bathroom = content.roomTypes.get(roomTypeId('bathroom'))!;
    const torn = Array.from({ length: 400 }, (_, seed) =>
      layoutDirt(bathroom, seed, cleaning).some((t) => t.kind === 'floor'),
    ).filter(Boolean).length;
    expect(torn / 400).toBeGreaterThan(0.62);
    expect(torn / 400).toBeLessThan(0.78);
  });
});
