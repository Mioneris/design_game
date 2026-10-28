import type { GameContent, Recipe, Zone } from '../domain/content';
import { recipePartFiles } from '../domain/recipe';
import { compareDrawOrder, type ArtManifest } from '../presentation/art-manifest';
import { planCompanions, planItem, planScenery, type ItemPlan } from '../presentation/item-plan';
import { project } from '../presentation/iso';
import { boundsOf, drawItem, prepareCanvas, type FrameSource } from './plan-canvas';
import { PREMIUM_RECIPES, premiumItems, premiumRooms, type PremiumRecipe } from './premium-recipes';

export interface RecipesView {
  palette: string;
  dark: boolean;
  scale: 1 | 2;
  /** `premium`: the premium recipes of STYLE §13.8 (read off the manifest) instead of the content's variants. */
  mode: 'standard' | 'premium';
  premiumStyle: string;
  premiumRecipe: PremiumRecipe;
  /** Standard mode: recipe A or B, and the default or the second form of the slots that have two. */
  recipe: 'a' | 'b';
  forms: 1 | 2;
}

type Make = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props?: Partial<HTMLElementTagNameMap[K]>,
  ...children: (Node | string)[]
) => HTMLElementTagNameMap[K];

/** The room is 360 x 330 base px around the slab, walls and the lamp glow (T7 constants). */
export const ROOM_BOX = { minX: 0, minY: 120, maxX: 360, maxY: 450 };

/** The recipe of a style in a zone that the view picks: A or B, each slot in its first or second form. */
function recipeOf(
  content: GameContent,
  roomId: string,
  zoneId: string,
  view: Pick<RecipesView, 'palette' | 'recipe' | 'forms'>,
): Recipe | undefined {
  const variant = [...content.variants.values()].find(
    (v) =>
      v.tier === 'standard' &&
      v.roomTypeId === roomId &&
      v.zoneId === zoneId &&
      v.palette === view.palette,
  );
  if (variant?.tier !== 'standard') return undefined;
  const recipeId = variant.recipeIds[view.recipe === 'b' ? 1 : 0] ?? variant.recipeIds[0];
  const recipe = recipeId && content.recipes.get(recipeId);
  if (!recipe) return undefined;
  if (view.forms === 1) return recipe;
  const parts = { ...recipe.parts };
  for (const [slot, forms] of Object.entries(recipe.altForms)) if (forms[0]) parts[slot] = forms[0];
  return { ...recipe, parts };
}

/** Everything the chosen palette puts into the room: recipe items, zone companions, room scenery. */
export function roomPlans(
  manifest: ArtManifest,
  content: GameContent,
  roomId: string,
  view: Pick<RecipesView, 'palette' | 'recipe' | 'forms'>,
): { plans: ItemPlan[]; errors: string[] } {
  const room = content.roomTypes.get(roomId as never);
  const plans: ItemPlan[] = [];
  const errors: string[] = [];
  if (!room) return { plans, errors: [`no room ${roomId}`] };
  for (const zone of room.zones) {
    const recipe = recipeOf(content, roomId, zone.id, view);
    if (!recipe) {
      errors.push(`${zone.id}: no variant in palette ${view.palette}`);
      continue;
    }
    try {
      plans.push(planItem(manifest, zone, recipe, view.palette));
      plans.push(...planCompanions(manifest, roomId, zone.id, view.palette));
    } catch (error) {
      errors.push(`${zone.id}: ${String(error instanceof Error ? error.message : error)}`);
    }
  }
  // Scenery that follows the room, not a zone (window, picture, shelf, table, cat).
  plans.push(...planScenery(manifest, roomId));
  plans.sort(compareDrawOrder);
  return { plans, errors };
}

export function zoneCard(
  el: Make,
  source: FrameSource,
  view: RecipesView,
  zone: Zone,
  recipe: Recipe,
  plan: ItemPlan,
): HTMLElement {
  const box = boundsOf(source, plan);
  const margin = 10;
  const canvas = el('canvas');
  const ctx = prepareCanvas(
    canvas,
    {
      minX: Math.min(box.minX, -4) - margin,
      minY: Math.min(box.minY, -4) - margin,
      maxX: Math.max(box.maxX, 4) + margin,
      maxY: Math.max(box.maxY, 4) + margin,
    },
    view.scale,
  );
  let missing: string[] = [];
  if (ctx) {
    missing = drawItem(ctx, source, plan, { x: 0, y: 0 });
    // The shared anchor: if any part sits off it the cross shows where the item is hung.
    ctx.lineWidth = 1 / view.scale;
    ctx.strokeStyle = '#0096ff';
    ctx.beginPath();
    ctx.moveTo(-4, 0);
    ctx.lineTo(4, 0);
    ctx.moveTo(0, -4);
    ctx.lineTo(0, 4);
    ctx.stroke();
  }
  const files = recipePartFiles(zone, recipe).map((f) => f.assetId);
  return el(
    'div',
    { className: missing.length ? 'card missing' : 'card' },
    el('div', { className: 'scroll' }, canvas),
    el('div', { className: 'name' }, `${zone.id} · ${recipe.id}`),
    el(
      'div',
      { className: 'info' },
      `слоёв: ${plan.sprites.length}${plan.glow ? ' + свечение' : ''}`,
    ),
    el('div', { className: 'info' }, files.join(' → ')),
    ...(missing.length
      ? [el('div', { className: 'info' }, `НЕТ КАДРОВ: ${missing.join(', ')}`)]
      : []),
  );
}

/** Tab "Рецепты": the room assembled from the recipes of one palette, and every zone item on its own. */
export function recipesTab(
  el: Make,
  manifest: ArtManifest,
  content: GameContent,
  source: FrameSource,
  view: RecipesView,
): Node[] {
  if (view.mode === 'premium') return premiumTab(el, manifest, source, view);
  const out: Node[] = [];
  for (const room of content.roomTypes.values()) {
    const { plans, errors } = roomPlans(manifest, content, room.id, view);
    const canvas = el('canvas');
    const ctx = prepareCanvas(canvas, ROOM_BOX, view.scale);
    const missing: string[] = [];
    if (ctx) {
      // Scenery frames are named, not planned through an atlas: draw them by name.
      for (const plan of plans)
        missing.push(
          ...drawItem(ctx, source, plan, project(plan.place.u, plan.place.v, plan.place.z)),
        );
    }
    out.push(
      el(
        'h2',
        {},
        `${room.id} — ${view.palette} ${view.recipe.toUpperCase()}${view.forms === 2 ? ' · форма 2' : ''} `,
        el('small', {}, `${plans.length} слоёв предметов`),
      ),
      el('div', { className: 'card' }, el('div', { className: 'scroll' }, canvas)),
    );
    if (missing.length)
      out.push(el('div', { className: 'error' }, `нет кадров: ${missing.join(', ')}`));
    if (errors.length) out.push(el('div', { className: 'error' }, errors.join('\n')));

    out.push(
      el('h2', {}, 'Предметы по зонам ', el('small', {}, 'рецепт → детали в порядке рисования')),
    );
    const cards = el('div', { className: 'cards' });
    for (const zone of room.zones) {
      const recipe = recipeOf(content, room.id, zone.id, view);
      if (!recipe) continue;
      try {
        cards.append(
          zoneCard(el, source, view, zone, recipe, planItem(manifest, zone, recipe, view.palette)),
        );
      } catch (error) {
        cards.append(el('div', { className: 'card missing' }, `${zone.id}: ${String(error)}`));
      }
    }
    out.push(cards);
  }
  return out;
}

/**
 * Tab "Рецепты", mode "премиум" (STYLE §13.8): per room that has premium recipes, the room with one
 * style's recipe A or B in the chosen premium palette, then each zone's A and B side by side.
 */
function premiumTab(
  el: Make,
  manifest: ArtManifest,
  source: FrameSource,
  view: RecipesView,
): Node[] {
  const out: Node[] = [];
  const rooms = premiumRooms(manifest);
  if (!rooms.length) {
    return [
      el('div', { className: 'error' }, 'В манифесте нет премиум-рецептов (parts с premium)'),
    ];
  }
  for (const room of rooms) {
    const plans: ItemPlan[] = [];
    const errors: string[] = [];
    const items = premiumItems(manifest, room, view.premiumStyle, view.premiumRecipe);
    for (const { zone, recipe } of items) {
      try {
        plans.push(planItem(manifest, zone, recipe, view.palette));
        plans.push(...planCompanions(manifest, room, zone.id, view.palette));
      } catch (error) {
        errors.push(`${zone.id}: ${String(error instanceof Error ? error.message : error)}`);
      }
    }
    plans.push(...planScenery(manifest, room));
    plans.sort(compareDrawOrder);

    const canvas = el('canvas');
    const ctx = prepareCanvas(canvas, ROOM_BOX, view.scale);
    const missing: string[] = [];
    if (ctx) {
      for (const plan of plans)
        missing.push(
          ...drawItem(ctx, source, plan, project(plan.place.u, plan.place.v, plan.place.z)),
        );
    }
    out.push(
      el(
        'h2',
        {},
        `${room} — ${view.premiumStyle} ${view.premiumRecipe.toUpperCase()} · ${view.palette} `,
        el('small', {}, `${items.length} зон, ${plans.length} слоёв предметов`),
      ),
      el('div', { className: 'card' }, el('div', { className: 'scroll' }, canvas)),
    );
    if (missing.length)
      out.push(el('div', { className: 'error' }, `нет кадров: ${missing.join(', ')}`));
    if (errors.length) out.push(el('div', { className: 'error' }, errors.join('\n')));

    out.push(
      el(
        'h2',
        {},
        'Предметы по зонам ',
        el('small', {}, 'A и B, рецепт → детали в порядке рисования'),
      ),
    );
    const cards = el('div', { className: 'cards' });
    for (const zoneItem of items) {
      for (const which of PREMIUM_RECIPES) {
        const pair = premiumItems(manifest, room, view.premiumStyle, which).find(
          (i) => i.zone.id === zoneItem.zone.id,
        );
        if (!pair) continue;
        try {
          cards.append(
            zoneCard(
              el,
              source,
              view,
              pair.zone,
              pair.recipe,
              planItem(manifest, pair.zone, pair.recipe, view.palette),
            ),
          );
        } catch (error) {
          cards.append(
            el('div', { className: 'card missing' }, `${pair.zone.id}: ${String(error)}`),
          );
        }
      }
    }
    out.push(cards);
  }
  return out;
}
