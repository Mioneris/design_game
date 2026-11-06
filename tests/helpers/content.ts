import { buildContent, type RawContent } from '../../src/application/content';
import type { GameContent } from '../../src/domain/content';
import {
  clientId,
  slotId,
  styleId,
  variantId,
  zoneId,
  type SlotId,
  type StyleId,
  type VariantId,
  type ZoneId,
} from '../../src/domain/ids';
import type { SaveStore } from '../../src/ports';

/**
 * Small content set for rule tests: styles a (open), b and c (closed), room r1 with zones
 * z1..z3, room r2 with zone z1, two houses (h1: r1 + r2, h2: r1), one manual order.
 */
const STYLES = ['a', 'b', 'c'];

function variantsFor(room: string, zones: string[]): RawContent['variants'][number][] {
  const list: RawContent['variants'][number][] = [];
  for (const zone of zones) {
    for (const style of STYLES) {
      const id = `${room}/${zone}_${style}`;
      list.push({
        id,
        styleId: style,
        zoneId: zone,
        roomTypeId: room,
        palette: style,
        recipeIds: [id, `${id}_b`],
        tier: 'standard',
      });
      list.push({
        id: `${room}/${zone}_premium_${style}`,
        styleId: style,
        zoneId: zone,
        roomTypeId: room,
        palettes: PREMIUM_PALETTES,
        recipeIds: [`${id}_pa`, `${id}_pb`],
        tier: 'premium',
      });
    }
  }
  return list;
}

/** Palettes of the premium sets of the test content. */
export const PREMIUM_PALETTES = ['premium-gold', 'premium-rose'];

/** Id of an expanded premium look of the test content (`buildContent` names it so). */
export const premiumId = (
  room: string,
  zone: string,
  style: string,
  recipe: 'pa' | 'pb' = 'pa',
  palette = 'gold',
): VariantId => variantId(`${room}/${zone}_premium_${style}_${recipe}_${palette}`);

const spots = [
  { u: 0, v: 0, kinds: ['trash', 'stain'] },
  { u: 1, v: 0, kinds: ['trash'] },
  { u: 2, v: 0, kinds: ['trash'] },
  { u: 0, v: 1, kinds: ['stain'] },
  { u: 1, v: 1, kinds: ['trash', 'stain'] },
];

/** Every recipe of every variant, one part per recipe: the test zones have a single slot "main". */
function recipesFor(
  variants: readonly RawContent['variants'][number][],
): RawContent['recipes'][number][] {
  return variants.flatMap((v) =>
    v.recipeIds.map((id) => ({
      id,
      roomTypeId: v.roomTypeId,
      zoneId: v.zoneId,
      parts: { main: `${v.zoneId}-main-${id.split('/')[1]}` },
    })),
  );
}

type DeepMutable<T> = { -readonly [K in keyof T]: DeepMutable<T[K]> };

function testVariants(): RawContent['variants'][number][] {
  return [...variantsFor('r1', ['z1', 'z2', 'z3']), ...variantsFor('r2', ['z1'])];
}

export function rawTestContent(): RawContent {
  return {
    styles: [
      { id: 'a', defaultUnlocked: true },
      { id: 'b', defaultUnlocked: false },
      { id: 'c', defaultUnlocked: false },
    ],
    rooms: [
      {
        id: 'r1',
        tiled: false,
        zones: [
          { id: 'z1', shared: true, slots: [{ id: 'main' }] },
          { id: 'z2', shared: true, slots: [{ id: 'main' }] },
          { id: 'z3', shared: false, slots: [{ id: 'main' }] },
        ],
        grid: { width: 4, height: 4 },
        dirtSpots: spots,
        dirtCounts: { trash: { min: 2, max: 2 }, stain: { min: 1, max: 1 } },
        removals: {
          furniture: [
            { id: 'old-a', u: 1, v: 1 },
            { id: 'old-b', u: 2, v: 2 },
          ],
          wallPlanes: ['L', 'R'],
          wallpaperCount: { min: 1, max: 1 },
        },
      },
      {
        id: 'r2',
        tiled: false,
        zones: [{ id: 'z1', shared: true, slots: [{ id: 'main' }] }],
        grid: { width: 4, height: 4 },
        dirtSpots: spots,
        dirtCounts: { trash: { min: 0, max: 0 }, stain: { min: 0, max: 0 } },
        removals: {
          furniture: [],
          wallPlanes: [],
          wallpaperCount: { min: 0, max: 0 },
        },
      },
    ],
    recipes: recipesFor(testVariants()),
    variants: testVariants(),
    appearance: {
      slotChance: 0.3,
      ownShare: 0.7,
      skins: ['s1', 's2'],
      hairs: ['h1', 'h2', 'h3'],
      hairColors: ['c1', 'c2'],
      outfits: ['o1', 'o2'],
      slots: ['hat', 'glasses'],
      accessories: [
        { id: 'hat_a', slot: 'hat', ownBy: ['a'] },
        { id: 'hat_b', slot: 'hat', ownBy: [] },
        { id: 'glasses_x', slot: 'glasses', ownBy: [] },
      ],
      nameKeys: ['guest.name.1', 'guest.name.2'],
      facialNameKeys: ['guest.name.1'],
    },
    clients: [
      {
        id: 'ann',
        nameKey: 'client.ann.name',
        portrait: { skin: 's1', hair: 'h1', hairColor: 'c1', outfit: 'o1', accessories: [] },
        favoriteStyleId: 'a',
        secondaryStyleId: 'c',
      },
      {
        id: 'bob',
        nameKey: 'client.bob.name',
        portrait: { skin: 's2', hair: 'h2', hairColor: 'c2', outfit: 'o2', accessories: [] },
        favoriteStyleId: 'b',
        secondaryStyleId: 'a',
      },
      {
        id: 'cat',
        nameKey: 'client.cat.name',
        portrait: { skin: 's2', hair: 'h3', hairColor: 'c1', outfit: 'o1', accessories: [] },
        favoriteStyleId: 'c',
        secondaryStyleId: 'b',
      },
    ],
    orderTemplates: [
      { id: 'one', roomTypeIds: ['r1'], baseReward: { min: 100, max: 200 }, weight: 1 },
      { id: 'solo_r2', roomTypeIds: ['r2'], baseReward: { min: 50, max: 60 }, weight: 1 },
    ],
    manualOrders: [
      {
        id: 'm1',
        clientId: 'bob',
        roomTypeIds: ['r1'],
        wishStyleId: 'b',
        basePayout: 100,
        seed: 11,
      },
    ],
    houses: [
      {
        id: 'h1',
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
        slots: [
          { id: 'h1/r1', roomTypeId: 'r1' },
          { id: 'h1/r2', roomTypeId: 'r2' },
        ],
      },
      {
        id: 'h2',
        facadePalette: 'sand',
        shape: {
          body: 'classic',
          roof: 'gable',
          windows: 'rect',
          door: 'panel',
          porch: 'canopy',
          fence: 'picket',
          chimney: 'brick',
        },
        slots: [{ id: 'h2/r1', roomTypeId: 'r1' }],
      },
    ],
    economy: {
      startingCoins: 0,
      stars: { thresholds: [0.3, 0.6, 0.9], multipliers: [0.5, 1, 1.5, 2] },
      scoring: { premium: 1.25, primary: 1, secondary: 0.5, other: 0 },
      emotion: { happyFrom: 0.75, doubtfulFrom: 0.25 },
      rewarded: { payoutMultiplier: 2, gift: { options: 3, minRecipes: 2, recentMemory: 6 } },
      cleaning: {
        stainDoneThreshold: 0.85,
        floorDamagedChance: 0.5,
        furnitureShare: { min: 0.6, max: 1 },
        furnitureMin: 2,
      },
      generator: {
        baseSeed: 42,
        closedStyleChance: 0.5,
        namedClientChance: 0.5,
        twoRoomChance: 0.5,
        twoRoomBonus: 1.25,
        mixedRoomsChance: 0.5,
        maxSameStyleInRow: 2,
      },
      // Р7. Off by default in the rule tests (payouts and wallets stay as they were); the tests of
      // the streak and of the parcel switch them on.
      styleBoost: { orders: 3, weight: 0.6 },
      streak: { multipliers: [1] },
      sessionGift: { every: 0, variantWeight: 1, coins: [{ amount: 50, weight: 1 }] },
      catalog: { stylePrices: { b: 100, c: 200 }, variantPrice: 30 },
      themes: { prices: { dusk: 50, dawn: 80 } },
      goal: { includeVariants: false, visible: true },
    },
  } as unknown as RawContent;
}

export function testContent(patch?: (raw: DeepMutable<RawContent>) => void): GameContent {
  const raw = rawTestContent();
  patch?.(raw as DeepMutable<RawContent>);
  return buildContent(raw);
}

export class MemorySaveStore implements SaveStore {
  constructor(public raw: string | null = null) {}
  failWrites = false;
  load(): Promise<string | null> {
    return Promise.resolve(this.raw);
  }
  save(raw: string): Promise<void> {
    if (this.failWrites) return Promise.reject(new Error('disk full'));
    this.raw = raw;
    return Promise.resolve();
  }
  clear(): Promise<void> {
    this.raw = null;
    return Promise.resolve();
  }
}

export const S = (raw: string): StyleId => styleId(raw);
export const Z = (raw: string): ZoneId => zoneId(raw);
export const V = (raw: string): VariantId => variantId(raw);
export const SL = (raw: string): SlotId => slotId(raw);
export const C = clientId;
