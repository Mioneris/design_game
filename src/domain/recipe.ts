import type { Recipe, Zone } from './content';

/** One art file of an assembled item: the slot it fills and the pass it is drawn in, if any. */
export interface PartFile {
  readonly slot: string;
  readonly pass: string | null;
  /** Asset id in art/src/<room>/ (STYLE §13.1: `<zone>-<slot>-<style>[-<pass>]`). */
  readonly assetId: string;
}

/**
 * Files a recipe is built from, in the zone's slot order (not the drawing order: see slotOrder). A slot with passes expands into one
 * file per pass (`sofa-arms-loft` -> `...-back`, `...-front`); an empty optional slot is skipped.
 * Slots the recipe does not name are ignored here; tools/validate-content rejects them.
 */
export function recipePartFiles(zone: Zone, recipe: Recipe): PartFile[] {
  const files: PartFile[] = [];
  for (const slot of zone.slots) {
    const base = recipe.parts[slot.id];
    if (base === undefined) continue;
    if (slot.passes.length === 0) files.push({ slot: slot.id, pass: null, assetId: base });
    else {
      for (const pass of slot.passes) {
        files.push({ slot: slot.id, pass, assetId: `${base}-${pass}` });
      }
    }
  }
  return files;
}
