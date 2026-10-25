import { generateAppearance, type Appearance } from '../domain/appearance';
import type { Client, GameContent } from '../domain/content';
import { generateGuest } from '../domain/guest';
import { clientId, type Emotion, type StyleId } from '../domain/ids';
import { deriveSeed, Rng } from '../domain/rng';
import type { ArtManifest } from '../presentation/art-manifest';
import { planPortrait } from '../presentation/portrait-plan';
import type en from '../content/i18n/en.json';
import { drawSprite, prepareCanvas, type FrameSource } from './plan-canvas';

export const EMOTIONS: readonly Emotion[] = [
  'neutral',
  'happy',
  'delighted',
  'doubtful',
  'unhappy',
];
export const GUESTS_SHOWN = 20;
/** Looks drawn for the statistics line (not shown): enough for the shares to settle. */
const STATS_LOOKS = 4000;

export interface ClientsView {
  clientStyle: StyleId;
  emotion: Emotion;
  seed: number;
  dark: boolean;
  scale: 1 | 2;
}

type Make = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props?: Partial<HTMLElementTagNameMap[K]>,
  ...children: (Node | string)[]
) => HTMLElementTagNameMap[K];

export type Names = Readonly<Record<'en' | 'ru', Readonly<Record<string, string>>>>;
export type NameDictionary = typeof en;

/** The portrait frame is 116 x 124 around the face centre (STYLE §12). */
const PORTRAIT_BOX = { minX: -58, minY: -50, maxX: 58, maxY: 74 };

function portraitCard(
  el: Make,
  manifest: ArtManifest,
  source: FrameSource,
  view: ClientsView,
  client: Client,
  names: Names,
  note: string,
): HTMLElement {
  const canvas = el('canvas');
  const ctx = prepareCanvas(canvas, PORTRAIT_BOX, view.scale);
  const missing: string[] = [];
  if (ctx) {
    try {
      for (const sprite of planPortrait(manifest, client.portrait, view.emotion).sprites) {
        if (!drawSprite(ctx, source, sprite, 0, 0)) missing.push(sprite.frame);
      }
    } catch (error) {
      missing.push(String(error instanceof Error ? error.message : error));
    }
  }
  const p = client.portrait;
  const look = [p.skin, p.hair, p.hairColor, p.outfit, ...p.accessories].join(' · ');
  return el(
    'div',
    { className: missing.length ? 'card missing' : 'card' },
    el('div', { className: 'scroll' }, canvas),
    el(
      'div',
      { className: 'name' },
      `${names.en[client.nameKey] ?? client.nameKey} / ${names.ru[client.nameKey] ?? ''}`,
    ),
    el(
      'div',
      { className: 'info' },
      `${client.favoriteStyleId} → ${client.secondaryStyleId} · ${note}`,
    ),
    el('div', { className: 'info' }, look),
    ...(missing.length
      ? [el('div', { className: 'info' }, `НЕТ КАДРОВ: ${missing.join(', ')}`)]
      : []),
  );
}

/** Shares over many seeds: how often a slot is filled, and how often the own accessory is taken. */
export function statsFor(content: GameContent, style: StyleId, count = STATS_LOOKS) {
  const { accessories, slots } = content.appearance;
  let filled = 0;
  let withOwnSlot = 0;
  let own = 0;
  let anyOwn = 0;
  for (let i = 0; i < count; i++) {
    const look: Appearance = generateAppearance(
      new Rng(deriveSeed(1, i)),
      style,
      content.appearance,
    );
    let hasOwn = false;
    for (const id of look.accessories) {
      const acc = accessories.find((a) => a.id === id)!;
      filled++;
      if (accessories.some((a) => a.slot === acc.slot && a.ownBy.includes(style))) {
        withOwnSlot++;
        if (acc.ownBy.includes(style)) {
          own++;
          hasOwn = true;
        }
      }
    }
    if (hasOwn) anyOwn++;
  }
  return {
    slotShare: filled / (count * slots.length),
    ownShare: withOwnSlot === 0 ? 0 : own / withOwnSlot,
    anyOwn: anyOwn / count,
  };
}

/** Tab "Клиенты": the six named clients and 20 generated ones for a seed and a favorite style. */
export function clientsTab(
  el: Make,
  manifest: ArtManifest,
  content: GameContent,
  source: FrameSource,
  view: ClientsView,
  names: Names,
): Node[] {
  const out: Node[] = [];
  out.push(
    el(
      'h2',
      {},
      'Именные ',
      el('small', {}, `${content.clients.size} · внешность из clients.json`),
    ),
  );
  const named = el('div', { className: 'cards' });
  for (const client of content.clients.values()) {
    named.append(portraitCard(el, manifest, source, view, client, names, 'именной'));
  }
  out.push(named);

  const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
  const stats = statsFor(content, view.clientStyle);
  const { slotChance, ownShare } = content.appearance;
  out.push(
    el(
      'h2',
      {},
      `Сгенерированные — любят ${view.clientStyle}, seed ${view.seed} `,
      el('small', {}, `${GUESTS_SHOWN} штук`),
    ),
    el(
      'div',
      { className: 'info' },
      `По ${STATS_LOOKS} клиентам: слот занят ${pct(stats.slotShare)} (в конфиге ${pct(slotChance)}), ` +
        `«свой» там, где он есть, ${pct(stats.ownShare)} (в конфиге ${pct(ownShare)}), ` +
        `хотя бы один свой у ${pct(stats.anyOwn)}.`,
    ),
  );
  const guests = el('div', { className: 'cards' });
  for (let i = 0; i < GUESTS_SHOWN; i++) {
    const seed = deriveSeed(view.seed, i);
    const guest = generateGuest(clientId(`guest_${i}`), seed, view.clientStyle, content);
    const own = guest.portrait.accessories.filter((id) =>
      content.appearance.accessories.find((a) => a.id === id)?.ownBy.includes(view.clientStyle),
    ).length;
    guests.append(portraitCard(el, manifest, source, view, guest, names, `свои: ${own}`));
  }
  out.push(guests);
  return out;
}
