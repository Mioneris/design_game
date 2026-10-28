import { describe, expect, it } from 'vitest';
import { loadGameContent } from '../src/content';
import { recipePartFiles } from '../src/domain/recipe';
import { recipeFiles } from '../tools/validate-content.mjs';

describe('recipes', () => {
  const content = loadGameContent();
  const zoneOf = (roomTypeId: string, zoneId: string) => {
    const zone = [...content.roomTypes.values()]
      .find((r) => r.id === roomTypeId)
      ?.zones.find((z) => z.id === zoneId);
    if (!zone) throw new Error(`no zone ${roomTypeId}/${zoneId}`);
    return zone;
  };

  it('every variant points at recipes of its own zone: two for a style, the premium set apart', () => {
    const variants = [...content.variants.values()];
    // 4 rooms x 7 zones x 3 styles: a standard variant each, and 2 recipes x 4 palettes premium looks.
    expect(variants.filter((v) => v.tier === 'standard')).toHaveLength(84);
    expect(variants.filter((v) => v.tier === 'premium')).toHaveLength(84 * 8);
    const used = new Set<string>();
    for (const v of variants) {
      const ids = v.tier === 'standard' ? v.recipeIds : [v.recipeId];
      if (v.tier === 'standard') expect(ids, v.id).toHaveLength(2);
      for (const id of ids) {
        const recipe = content.recipes.get(id);
        expect(recipe, v.id).toBeDefined();
        expect([recipe?.roomTypeId, recipe?.zoneId]).toEqual([v.roomTypeId, v.zoneId]);
        used.add(id);
      }
    }
    expect(used.size).toBe(content.recipes.size);
    expect(content.recipes.size).toBe(336);
  });

  it('a slot with passes expands into one file per pass, in slot order', () => {
    const recipe = content.recipes.get('living/sofa_loft' as never);
    const files = recipePartFiles(zoneOf('living', 'sofa'), recipe!);
    expect(files.map((f) => f.assetId)).toEqual([
      'sofa-legs-loft',
      'sofa-frame-loft',
      'sofa-arms-loft-back',
      'sofa-arms-loft-front',
      'sofa-cushions-loft',
    ]);
  });

  it('an optional slot left empty is skipped; scandi plants have a stand, the rest do not', () => {
    const plants = zoneOf('living', 'plants');
    const slots = (id: string) =>
      recipePartFiles(plants, content.recipes.get(id as never)!).map((f) => f.slot);
    expect(slots('living/plants_scandi')).toEqual(['stand', 'pot', 'foliage']);
    expect(slots('living/plants_boho')).toEqual(['pot', 'foliage']);
  });

  it('the TypeScript and the Node (validator) implementations agree on every recipe', () => {
    for (const recipe of content.recipes.values()) {
      const zone = zoneOf(recipe.roomTypeId, recipe.zoneId);
      const plain = { slots: zone.slots.map((s) => ({ ...s })) };
      expect(recipeFiles(plain, recipe)).toEqual(recipePartFiles(zone, recipe));
    }
  });
});
