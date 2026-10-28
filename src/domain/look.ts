import type { GameContent, Recipe, Variant } from './content';
import { DomainError } from './errors';
import type { Seed, SlotId } from './ids';
import { deriveSeed, Rng } from './rng';

/**
 * The recipe an order shows for a variant, forms of the slots chosen (STYLE §13.9, TZ «Разнообразие
 * мебели»). A standard variant has several recipes (A, B); which one, and which form of each slot
 * that has two, is a pure function of the order's seed, the room slot and the zone, so the same
 * order always shows the same item and nothing is saved. The choice does not read the style: all
 * three styles of a zone show recipe A together or recipe B together, so the tray compares like
 * with like.
 *
 * The order of draws is a contract (the seed stops reproducing the order otherwise): the recipe,
 * then one form per slot of the zone in the zone's slot order. The form roll is spent for every
 * slot, also for those with a single form, so the number of draws depends on the zone only.
 * A premium variant is one recipe already: its forms are the default ones.
 */
export function lookOf(variant: Variant, seed: Seed, slot: SlotId, content: GameContent): Recipe {
  if (variant.tier === 'premium') return recipeOf(content, variant.recipeId);
  const rng = new Rng(deriveSeed(seed, `look:${slot}:${variant.zoneId}`));
  const recipe = recipeOf(content, rng.pick(variant.recipeIds));
  const zone = content.roomTypes
    .get(variant.roomTypeId)
    ?.zones.find((z) => z.id === variant.zoneId);
  if (!zone) throw new DomainError('UNKNOWN_REF', `Zone ${variant.zoneId} of ${variant.id}`);
  const parts: Record<string, string> = { ...recipe.parts };
  const picked: number[] = [];
  for (const { id } of zone.slots) {
    const forms = [recipe.parts[id], ...(recipe.altForms[id] ?? [])].filter(
      (form): form is string => form !== undefined,
    );
    const index = rng.int(0, Math.max(forms.length, 1) - 1);
    picked.push(index);
    if (forms[index] !== undefined) parts[id] = forms[index];
  }
  if (picked.every((i) => i === 0)) return recipe;
  return { ...recipe, id: `${recipe.id}~${picked.join('')}` as Recipe['id'], parts };
}

function recipeOf(content: GameContent, id: Recipe['id']): Recipe {
  const recipe = content.recipes.get(id);
  if (!recipe) throw new DomainError('UNKNOWN_REF', `Recipe ${id}`);
  return recipe;
}
