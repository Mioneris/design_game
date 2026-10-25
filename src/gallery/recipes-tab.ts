import type { GameContent, Recipe, Zone } from '../domain/content';
import { recipePartFiles } from '../domain/recipe';
import { compareDrawOrder, type ArtAsset, type ArtManifest } from '../presentation/art-manifest';
import { planCompanions, planItem, type ItemPlan } from '../presentation/item-plan';
import { project } from '../presentation/iso';
import { boundsOf, drawItem, prepareCanvas, type FrameSource } from './plan-canvas';

export interface RecipesView {
  palette: string;
  dark: boolean;
  scale: 1 | 2;
}

type Make = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props?: Partial<HTMLElementTagNameMap[K]>,
  ...children: (Node | string)[]
) => HTMLElementTagNameMap[K];

/** The room is 360 x 330 base px around the slab, walls and the lamp glow (T7 constants). */
const ROOM_BOX = { minX: 0, minY: 120, maxX: 360, maxY: 450 };

/** The standard variant of a style, or the premium one, of a zone: what the palette picks. */
function variantOf(content: GameContent, roomId: string, zoneId: string, palette: string) {
  return [...content.variants.values()].find(
    (v) => v.roomTypeId === roomId && v.zoneId === zoneId && v.palette === palette,
  );
}

/** Everything the chosen palette puts into the room: recipe items, zone companions, room scenery. */
export function roomPlans(
  manifest: ArtManifest,
  content: GameContent,
  roomId: string,
  palette: string,
): { plans: ItemPlan[]; errors: string[] } {
  const room = content.roomTypes.get(roomId as never);
  const plans: ItemPlan[] = [];
  const errors: string[] = [];
  if (!room) return { plans, errors: [`no room ${roomId}`] };
  for (const zone of room.zones) {
    const variant = variantOf(content, roomId, zone.id, palette);
    const recipe = variant && content.recipes.get(variant.recipeId);
    if (!variant || !recipe) {
      errors.push(`${zone.id}: no variant in palette ${palette}`);
      continue;
    }
    try {
      plans.push(planItem(manifest, zone, recipe, variant.palette));
      plans.push(...planCompanions(manifest, roomId, zone.id, variant.palette));
    } catch (error) {
      errors.push(`${zone.id}: ${String(error instanceof Error ? error.message : error)}`);
    }
  }
  // Scenery that follows the room, not a zone (window, picture, shelf, table, cat).
  const assets: Record<string, ArtAsset> = manifest.rooms[roomId]?.assets ?? {};
  for (const [id, asset] of Object.entries(assets)) {
    if (asset.zone !== null || asset.state === 'before') continue;
    const frame = `${roomId}/${id}@${manifest.defaultPalette}`;
    plans.push({
      id,
      layer: asset.layer,
      order: asset.order,
      sortKey: asset.sortKey,
      z: asset.place.z,
      place: asset.place,
      sprites: [
        {
          assetId: id,
          atlas: '',
          frame,
          origin: { x: asset.anchor[0] / asset.size[0], y: asset.anchor[1] / asset.size[1] },
          animation: asset.animation,
        },
      ],
      glow: null,
    });
  }
  plans.sort(compareDrawOrder);
  return { plans, errors };
}

function zoneCard(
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
  const out: Node[] = [];
  for (const room of content.roomTypes.values()) {
    const { plans, errors } = roomPlans(manifest, content, room.id, view.palette);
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
        `${room.id} — ${view.palette} `,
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
      const variant = variantOf(content, room.id, zone.id, view.palette);
      const recipe = variant && content.recipes.get(variant.recipeId);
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
