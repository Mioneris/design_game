import { describe, expect, it } from 'vitest';
import { generateAppearance, type AppearanceConfig } from '../src/domain/appearance';
import { loadGameContent } from '../src/content';
import { styleId } from '../src/domain/ids';
import { Rng } from '../src/domain/rng';

const content = loadGameContent();
const config = content.appearance;
const scandi = styleId('scandi');
const loft = styleId('loft');
const boho = styleId('boho');

const look = (seed: number, style = scandi, cfg: AppearanceConfig = config) =>
  generateAppearance(new Rng(seed), style, cfg);

describe('appearance generator (T5, STYLE §12)', () => {
  it('is deterministic: the same seed and style give the same look', () => {
    for (const seed of [0, 1, 7, 123456, 4294967295]) expect(look(seed)).toEqual(look(seed));
  });

  it('different seeds give different looks', () => {
    const looks = new Set(Array.from({ length: 200 }, (_, i) => JSON.stringify(look(i + 1))));
    expect(looks.size).toBeGreaterThan(150);
  });

  // Golden values: if these change, every stored seed now draws another client, i.e. the order of
  // draws moved. Update them on purpose (and say so in the report), never to make a test green.
  it.each([
    [1, scandi],
    [2, loft],
    [3, boho],
  ])('draws parts, colour and accessories in the fixed order (seed %i)', (seed, style) => {
    expect(look(seed, style)).toMatchSnapshot();
  });

  it('draws skin, hair, hair colour and outfit first: accessories never shift them', () => {
    const none = { ...config, slotChance: 0 };
    const all = { ...config, slotChance: 1 };
    for (let seed = 1; seed < 50; seed++) {
      const a = look(seed, scandi, none);
      const b = look(seed, scandi, all);
      expect([b.skin, b.hair, b.hairColor, b.outfit]).toEqual([
        a.skin,
        a.hair,
        a.hairColor,
        a.outfit,
      ]);
      expect(a.accessories).toEqual([]);
      expect(b.accessories).toHaveLength(config.slots.length);
    }
  });

  it('takes only listed parts, at most one accessory per slot, in slot order', () => {
    for (let seed = 1; seed <= 500; seed++) {
      const a = look(seed, [scandi, loft, boho][seed % 3]!);
      expect(config.skins).toContain(a.skin);
      expect(config.hairs).toContain(a.hair);
      expect(config.hairColors).toContain(a.hairColor);
      expect(config.outfits).toContain(a.outfit);
      const slots = a.accessories.map((id) => config.accessories.find((x) => x.id === id)!.slot);
      expect(new Set(slots).size).toBe(slots.length);
      expect(slots).toEqual(config.slots.filter((s) => slots.includes(s)));
    }
  });

  describe('weights', () => {
    const N = 20000;
    const stats = (style: typeof scandi) => {
      let filled = 0;
      let ownWhereAvailable = 0;
      let availableSlots = 0;
      let total = 0;
      for (let seed = 1; seed <= N; seed++) {
        const a = look(seed, style);
        total += config.slots.length;
        for (const id of a.accessories) {
          const acc = config.accessories.find((x) => x.id === id)!;
          filled++;
          const hasOwn = config.accessories.some(
            (x) => x.slot === acc.slot && x.ownBy.includes(style),
          );
          if (hasOwn) {
            availableSlots++;
            if (acc.ownBy.includes(style)) ownWhereAvailable++;
          }
        }
      }
      return { slotShare: filled / total, ownShare: ownWhereAvailable / availableSlots };
    };

    it('a slot is filled with the configured chance', () => {
      expect(stats(scandi).slotShare).toBeCloseTo(config.slotChance, 1);
      expect(Math.abs(stats(scandi).slotShare - config.slotChance)).toBeLessThan(0.01);
    });

    it.each([scandi, loft, boho])(
      'where the style has own accessories, they make the configured share (%s)',
      (style) => {
        expect(Math.abs(stats(style).ownShare - config.ownShare)).toBeLessThan(0.02);
      },
    );

    it('a style with no accessory of its own in a slot picks among all of them', () => {
      const premiumLike = styleId('nobody');
      const seen = new Set<string>();
      for (let seed = 1; seed <= 3000; seed++) {
        for (const id of look(seed, premiumLike).accessories) seen.add(id);
      }
      expect(seen).toEqual(new Set(config.accessories.map((a) => a.id)));
    });

    it('ownShare 1 gives only own accessories where they exist, 0 only the others', () => {
      for (const [share, wantOwn] of [
        [1, true],
        [0, false],
      ] as const) {
        const cfg = { ...config, slotChance: 1, ownShare: share };
        for (let seed = 1; seed <= 200; seed++) {
          for (const id of look(seed, loft, cfg).accessories) {
            const acc = cfg.accessories.find((x) => x.id === id)!;
            const hasOwn = cfg.accessories.some(
              (x) => x.slot === acc.slot && x.ownBy.includes(loft),
            );
            if (hasOwn) expect(acc.ownBy.includes(loft)).toBe(wantOwn);
          }
        }
      }
    });
  });
});
