import { describe, expect, it } from 'vitest';
import { loadGameContent } from '../src/content';
import { generateHouse, HousePlan } from '../src/domain/house-look';
import { houseId } from '../src/domain/ids';

const content = loadGameContent();
const config = content.houseGenerator!;
const first = content.houses[0]!;
const seed = content.economy.generator.baseSeed;

const street = (baseSeed = seed, count = 60) => {
  const plan = new HousePlan(content.houses, config, baseSeed);
  return Array.from({ length: count }, (_, i) => plan.at(i)!);
};

describe('house_01', () => {
  it('is the fixed first house: classic, gable, brick, four rooms of the four types', () => {
    expect(first).toMatchObject({
      id: 'house_01',
      facadePalette: 'brick',
      shape: {
        body: 'classic',
        roof: 'gable',
        windows: 'rect',
        door: 'panel',
        porch: 'canopy',
        fence: 'picket',
        chimney: 'brick',
      },
    });
    expect(first.slots.map((s) => s.roomTypeId)).toEqual([
      'living',
      'kitchen',
      'bedroom',
      'bathroom',
    ]);
    expect(street(seed, 1)[0]).toBe(first);
  });
});

describe('generateHouse (STYLE §14.6)', () => {
  it('the same seed and index make the same house, another seed another street', () => {
    expect(street()).toEqual(street());
    expect(street(seed + 1)).not.toEqual(street());
    expect(generateHouse(5, first, config, seed)).toEqual(generateHouse(5, first, config, seed));
  });

  it('numbers the houses house_02, house_03 … and their rooms house_NN/<type>', () => {
    const houses = street(seed, 12);
    expect(houses.map((h) => h.id).slice(0, 3)).toEqual(['house_01', 'house_02', 'house_03']);
    expect(houses[11]!.id).toBe('house_12');
    for (const h of houses.slice(1)) {
      for (const slot of h.slots) expect(slot.id).toBe(`${h.id}/${slot.roomTypeId}`);
    }
  });

  it('every part is a form the table lists, every palette one of the six', () => {
    for (const h of street().slice(1)) {
      expect(config.forms.body).toContain(h.shape.body);
      expect(config.forms.roof).toContain(h.shape.roof);
      expect(config.forms.windows).toContain(h.shape.windows);
      expect(config.forms.door).toContain(h.shape.door);
      expect(config.forms.porch).toContain(h.shape.porch);
      expect(config.forms.fence).toContain(h.shape.fence);
      expect(config.forms.chimney).toContain(h.shape.chimney);
      expect(config.palettes).toContain(h.facadePalette);
    }
  });

  it('neighbours never share a palette, nor the pair body + roof', () => {
    const houses = street(seed, 400);
    for (let i = 1; i < houses.length; i++) {
      const [a, b] = [houses[i - 1]!, houses[i]!];
      expect(b.facadePalette, b.id).not.toBe(a.facadePalette);
      expect([b.shape.body, b.shape.roof], b.id).not.toEqual([a.shape.body, a.shape.roof]);
    }
  });

  it('a house has three or four rooms of different types, in the street order', () => {
    const counts = new Set<number>();
    for (const h of street(seed, 200).slice(1)) {
      const types = h.slots.map((s) => s.roomTypeId);
      counts.add(types.length);
      expect(new Set(types).size).toBe(types.length);
      expect(types.map((t) => config.roomTypes.indexOf(t))).toEqual(
        [...types.map((t) => config.roomTypes.indexOf(t))].sort((a, b) => a - b),
      );
    }
    expect([...counts].sort()).toEqual([3, 4]);
  });

  it('the rooms are a stream of their own: changing the room rules does not move the look', () => {
    const wide = { ...config, minRooms: 4, maxRooms: 4 };
    const [a, b] = [generateHouse(7, first, config, seed), generateHouse(7, first, wide, seed)];
    expect(b.shape).toEqual(a.shape);
    expect(b.facadePalette).toBe(a.facadePalette);
    expect(b.slots).toHaveLength(4);
  });

  it('over a long street every form of every part comes up', () => {
    const houses = street(seed, 300);
    const seen = (pick: (h: (typeof houses)[number]) => string) => new Set(houses.map(pick));
    expect(seen((h) => h.shape.body).size).toBe(3);
    expect(seen((h) => h.shape.roof).size).toBe(3);
    expect(seen((h) => h.shape.windows).size).toBe(3);
    expect(seen((h) => h.shape.door).size).toBe(3);
    expect(seen((h) => h.shape.porch).size).toBe(3);
    expect(seen((h) => h.shape.fence).size).toBe(3);
    expect(seen((h) => h.shape.chimney).size).toBe(3);
    expect(seen((h) => h.facadePalette).size).toBe(6);
  });
});

describe('HousePlan', () => {
  it('has no end with a generator, and a finite street without one', () => {
    const endless = new HousePlan(content.houses, config, seed);
    expect(endless.at(500)?.id).toBe('house_501');
    const finite = new HousePlan(content.houses, null, seed);
    expect(finite.at(0)).toBe(first);
    expect(finite.at(1)).toBeNull();
  });

  it('finds a house by id, also one that has not been made yet', () => {
    const plan = new HousePlan(content.houses, config, seed);
    expect(plan.indexOf(houseId('house_01'))).toBe(0);
    expect(plan.indexOf(houseId('house_42'))).toBe(41);
    expect(plan.indexOf(houseId('house_00'))).toBe(-1);
    expect(plan.indexOf(houseId('nope'))).toBe(-1);
    expect(new HousePlan(content.houses, null, seed).indexOf(houseId('house_02'))).toBe(-1);
  });
});
