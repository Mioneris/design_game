import type { HubLayout } from '../application/hub-layout';
import type { GameContent, House } from '../domain/content';
import { HousePlan } from '../domain/house-look';
import { frameName, paletteInRoom, type ArtManifest } from '../presentation/art-manifest';
import { housePartsOf } from '../presentation/house-parts';
import { HUB_ROOM, planHub, type HubDisplay, type HubWindowView } from '../presentation/hub-plan';
import { spriteOf } from '../presentation/item-plan';
import { drawSprite, prepareCanvas, type FrameSource } from './plan-canvas';

export interface HousesGalleryView {
  /** Base seed of the street shown (the game's is `economy.generator.baseSeed`). */
  housesSeed: number;
  scale: 1 | 2;
  dark: boolean;
}

type Make = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props?: Partial<HTMLElementTagNameMap[K]>,
  ...children: (Node | string)[]
) => HTMLElementTagNameMap[K];

/** Houses of the street shown, the first being house_01. */
const STREET_LENGTH = 12;
/** The part of the 360 x 640 hub that holds the lot and the house. */
const HOUSE_BOX = { minX: 20, minY: 70, maxX: 340, maxY: 420 };
const STATES = ['closed', 'open', 'done:scandi', 'done:loft', 'done:boho', 'done:premium', 'shut'];

/** What the windows of a house show: one finished, one waiting, the rest closed, as on a street mid-way. */
function windowsOf(house: House, frame: number): HubWindowView[] {
  const looks = ['scandi', 'loft', 'boho', 'premium'];
  return house.slots.map((_, i) =>
    i === 0
      ? { state: 'done', look: looks[frame % looks.length] ?? 'scandi' }
      : { state: i === 1 ? 'open' : 'closed', look: null },
  );
}

function displayOf(house: House, frame: number): HubDisplay {
  return {
    facadePalette: house.facadePalette,
    shape: house.shape,
    windows: windowsOf(house, frame),
    flowers: frame % 2 === 0,
    markSlot: 1,
    queuedSlots: house.slots.length > 2 ? [2] : [],
  };
}

/**
 * Tab "Дома" (STYLE §14): the street the game would build from a seed, house by house, and every form of
 * the window in every state, the shutters included. The houses come from the same generator and the
 * same plan as the hub of the game.
 */
export function housesTab(
  el: Make,
  manifest: ArtManifest,
  content: GameContent,
  layout: HubLayout,
  source: FrameSource,
  view: HousesGalleryView,
): Node[] {
  const plan = new HousePlan(content.houses, content.houseGenerator, view.housesSeed);
  const out: Node[] = [];
  const cards = el('div', { className: 'cards' });
  for (let n = 0; n < STREET_LENGTH; n++) {
    const house = plan.at(n);
    if (!house) break;
    const canvas = el('canvas');
    const ctx = prepareCanvas(canvas, HOUSE_BOX, view.scale);
    const missing: string[] = [];
    if (ctx) {
      ctx.fillStyle = view.dark ? '#1b1824' : '#86c97f';
      ctx.fillRect(HOUSE_BOX.minX, HOUSE_BOX.minY, 320, 350);
      const hub = planHub(manifest, layout, displayOf(house, n));
      for (const s of [...hub.world, ...hub.smoke, ...(hub.mark ? [hub.mark] : [])]) {
        if (!drawSprite(ctx, source, s, s.x, s.y)) missing.push(s.frame);
      }
    }
    const { shape } = house;
    cards.append(
      el(
        'div',
        { className: missing.length ? 'card missing' : 'card' },
        el('div', { className: 'scroll' }, canvas),
        el(
          'div',
          { className: 'name' },
          `${house.id} · ${house.facadePalette} · ${house.slots.length} комнаты`,
        ),
        el(
          'div',
          { className: 'info' },
          `${shape.body} · ${shape.roof} · окна ${shape.windows} · дверь ${shape.door} · крыльцо ${shape.porch} · забор ${shape.fence} · труба ${shape.chimney}`,
        ),
        el('div', { className: 'info' }, house.slots.map((s) => s.roomTypeId).join(', ')),
        ...(missing.length
          ? [el('div', { className: 'info' }, `НЕТ КАДРОВ: ${missing.join(', ')}`)]
          : []),
      ),
    );
  }
  out.push(el('h2', {}, 'Улица ', el('small', {}, `seed ${view.housesSeed}`)), cards);

  // Every window form in every state: the room waits, is the order, is done in a style, is no room.
  const windowForms = content.houseGenerator?.forms.windows ?? ['rect'];
  const windows = el('div', { className: 'cards' });
  for (const form of windowForms) {
    const parts = housePartsOf({ ...content.houses[0]!.shape, windows: form });
    for (const choice of STATES) {
      const [state, look] = choice.split(':') as [Parameters<typeof parts.window>[0], string?];
      const id = parts.window(state, look);
      const canvas = el('canvas');
      const asset = manifest.rooms[HUB_ROOM]?.assets[id];
      let found = false;
      if (asset) {
        const palette = paletteInRoom(manifest, HUB_ROOM, asset, content.houses[0]!.facadePalette);
        const sprite = spriteOf(manifest, HUB_ROOM, id, asset, palette);
        const box = {
          minX: -asset.anchor[0] - 4,
          minY: -asset.anchor[1] - 4,
          maxX: asset.size[0] - asset.anchor[0] + 4,
          maxY: asset.size[1] - asset.anchor[1] + 4,
        };
        const ctx = prepareCanvas(canvas, box, view.scale * 2);
        if (ctx) {
          ctx.fillStyle = view.dark ? '#1b1824' : '#d8c9a8';
          ctx.fillRect(box.minX, box.minY, box.maxX - box.minX, box.maxY - box.minY);
          found = drawSprite(ctx, source, sprite, 0, 0);
        }
      }
      windows.append(
        el(
          'div',
          { className: found ? 'card' : 'card missing' },
          el('div', { className: 'scroll' }, canvas),
          el('div', { className: 'name' }, id),
          el(
            'div',
            { className: 'info' },
            found ? frameName(HUB_ROOM, id, content.houses[0]!.facadePalette) : 'НЕТ КАДРА',
          ),
        ),
      );
    }
  }
  out.push(
    el(
      'h2',
      {},
      'Окна ',
      el('small', {}, `${windowForms.length} формы × ${STATES.length} состояний`),
    ),
    windows,
  );
  return out;
}
