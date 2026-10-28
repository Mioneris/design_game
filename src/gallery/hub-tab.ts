import { loadGameContent } from '../content';
import type { HubLayout } from '../application/hub-layout';
import type { ArtManifest } from '../presentation/art-manifest';
import {
  HUB_ROOM,
  planHub,
  type HubDisplay,
  type HubSprite,
  type HubWindowView,
} from '../presentation/hub-plan';
import { BASE_HEIGHT, BASE_WIDTH } from '../presentation/layout';
import { drawSprite, prepareCanvas, type FrameSource } from './plan-canvas';

export interface HubGalleryView {
  /** Palette of the house (`brick`, `sand`, `mint`, `sky`). */
  hubPalette: string;
  /** One entry per window: `closed`, `open` or `done:<look>`. */
  hubWindows: string[];
  hubFlowers: boolean;
  hubMark: boolean;
  hubPoints: boolean;
  scale: 1 | 2;
  dark: boolean;
}

type Make = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props?: Partial<HTMLElementTagNameMap[K]>,
  ...children: (Node | string)[]
) => HTMLElementTagNameMap[K];

export const HUB_WINDOW_CHOICES = [
  'closed',
  'open',
  'done:scandi',
  'done:loft',
  'done:boho',
  'done:premium',
] as const;

const DEFAULT_WINDOWS = ['open', 'done:scandi', 'closed', 'closed'];

export const defaultHubView = (): Pick<
  HubGalleryView,
  'hubPalette' | 'hubWindows' | 'hubFlowers' | 'hubMark' | 'hubPoints'
> => ({
  hubPalette: 'brick',
  hubWindows: [...DEFAULT_WINDOWS],
  hubFlowers: true,
  hubMark: true,
  hubPoints: false,
});

function windowOf(choice: string): HubWindowView {
  if (choice.startsWith('done:')) return { state: 'done', look: choice.slice('done:'.length) };
  return { state: choice === 'open' ? 'open' : 'closed', look: null };
}

export function displayOf(view: HubGalleryView): HubDisplay {
  return {
    facadePalette: view.hubPalette,
    shape: loadGameContent().houses[0]!.shape,
    windows: view.hubWindows.map(windowOf),
    flowers: view.hubFlowers,
    markSlot: view.hubMark ? view.hubWindows.findIndex((w) => w === 'open') : null,
    queuedSlots: [],
  };
}

/** Palettes of the hub, in the order of the manifest (its own, not the room styles). */
export const hubPalettes = (manifest: ArtManifest): string[] =>
  manifest.rooms[HUB_ROOM]?.palettes ?? [];

function drawAll(
  ctx: CanvasRenderingContext2D,
  source: FrameSource,
  sprites: readonly HubSprite[],
): string[] {
  const missing: string[] = [];
  for (const s of sprites) if (!drawSprite(ctx, source, s, s.x, s.y)) missing.push(s.frame);
  return missing;
}

/** Tab "Хаб": the hub scene assembled by the same plan the game uses, with the state of each window switchable. */
export function hubTab(
  el: Make,
  manifest: ArtManifest,
  layout: HubLayout,
  source: FrameSource,
  view: HubGalleryView,
  refresh: () => void,
): Node[] {
  const plan = planHub(manifest, layout, displayOf(view));
  const canvas = el('canvas');
  const ctx = prepareCanvas(
    canvas,
    { minX: 0, minY: 0, maxX: BASE_WIDTH, maxY: BASE_HEIGHT },
    view.scale,
  );
  const missing: string[] = [];
  if (ctx) {
    ctx.fillStyle = view.dark ? '#1b1824' : '#86c97f';
    ctx.fillRect(0, 0, BASE_WIDTH, BASE_HEIGHT);
    missing.push(
      ...drawAll(ctx, source, plan.behind),
      ...drawAll(ctx, source, plan.world),
      ...drawAll(ctx, source, plan.smoke),
      ...drawAll(ctx, source, plan.butterflies),
      ...(plan.mark ? drawAll(ctx, source, [plan.mark]) : []),
    );
    // The card of the order covers the lower part of the screen (TZ, UI/UX → Хаб): show where.
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fillRect(0, 440, BASE_WIDTH, BASE_HEIGHT - 440);
    ctx.fillStyle = 'rgba(47,31,77,0.18)';
    ctx.fillRect(0, 0, BASE_WIDTH, 48);
    if (view.hubPoints) {
      ctx.lineWidth = 1 / view.scale;
      ctx.strokeStyle = '#0096ff';
      ctx.fillStyle = '#0096ff';
      ctx.font = `${10}px sans-serif`;
      const cross = (x: number, y: number, label: string): void => {
        ctx.beginPath();
        ctx.moveTo(x - 5, y);
        ctx.lineTo(x + 5, y);
        ctx.moveTo(x, y - 5);
        ctx.lineTo(x, y + 5);
        ctx.stroke();
        ctx.fillText(label, x + 6, y - 3);
      };
      plan.windowCenters.forEach((p, i) => cross(p.x, p.y, `window.${i}`));
      cross(plan.smokeFrom.x, plan.smokeFrom.y, 'smoke');
      cross(layout.origin.x, layout.origin.y, 'lot (0,0)');
    }
  }

  const group = (label: string, ...children: Node[]): HTMLElement =>
    el('div', { className: 'group' }, el('span', {}, label), ...children);
  const pick = (label: string, pressed: boolean, onClick: () => void): HTMLButtonElement => {
    const b = el('button', { type: 'button' }, label);
    b.setAttribute('aria-pressed', String(pressed));
    b.addEventListener('click', onClick);
    return b;
  };

  const palette = group(
    'Палитра дома',
    ...hubPalettes(manifest).map((id) =>
      pick(id, view.hubPalette === id, () => {
        view.hubPalette = id;
        refresh();
      }),
    ),
  );
  const windows = view.hubWindows.map((choice, slot) => {
    const select = el('select');
    for (const value of HUB_WINDOW_CHOICES) {
      const option = el('option', { value }, value);
      option.selected = value === choice;
      select.append(option);
    }
    select.addEventListener('change', () => {
      view.hubWindows[slot] = select.value;
      refresh();
    });
    return group(`окно ${slot}`, select);
  });
  const flags = group(
    'Показать',
    pick('цветы', view.hubFlowers, () => {
      view.hubFlowers = !view.hubFlowers;
      refresh();
    }),
    pick('метка', view.hubMark, () => {
      view.hubMark = !view.hubMark;
      refresh();
    }),
    pick('точки', view.hubPoints, () => {
      view.hubPoints = !view.hubPoints;
      refresh();
    }),
  );

  return [
    el('div', { className: 'bar' }, palette, ...windows, flags),
    el(
      'p',
      { className: 'info' },
      'Картинка 360×640 как в игре: сверху панель (затемнена), снизу карточка заказа (осветлена). Метка висит на окне «open».',
    ),
    ...(missing.length
      ? [el('p', { className: 'info' }, `НЕТ КАДРОВ: ${missing.join(', ')}`)]
      : []),
    el('div', { className: 'scroll' }, canvas),
  ];
}
