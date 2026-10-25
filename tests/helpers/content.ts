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
        tier: 'standard',
      });
    }
    const id = `${room}/${zone}_premium`;
    list.push({ id, zoneId: zone, roomTypeId: room, palette: 'premium', tier: 'premium' });
  }
  return list;
}

const spots = [
  { u: 0, v: 0, kinds: ['trash', 'stain'] },
  { u: 1, v: 0, kinds: ['trash'] },
  { u: 2, v: 0, kinds: ['trash'] },
  { u: 0, v: 1, kinds: ['stain'] },
  { u: 1, v: 1, kinds: ['trash', 'stain'] },
];

type DeepMutable<T> = { -readonly [K in keyof T]: DeepMutable<T[K]> };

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
        zones: [
          { id: 'z1', shared: true },
          { id: 'z2', shared: true },
          { id: 'z3', shared: false },
        ],
        grid: { width: 4, height: 4 },
        dirtSpots: spots,
        dirtCounts: { trash: { min: 2, max: 2 }, stain: { min: 1, max: 1 } },
      },
      {
        id: 'r2',
        zones: [{ id: 'z1', shared: true }],
        grid: { width: 4, height: 4 },
        dirtSpots: spots,
        dirtCounts: { trash: { min: 0, max: 0 }, stain: { min: 0, max: 0 } },
      },
    ],
    variants: [...variantsFor('r1', ['z1', 'z2', 'z3']), ...variantsFor('r2', ['z1'])],
    clients: [
      {
        id: 'ann',
        nameKey: 'client.ann.name',
        portrait: { skin: 's1', hair: 'h1', outfit: 'o1' },
        favoriteStyleId: 'a',
        secondaryStyleId: 'c',
      },
      {
        id: 'bob',
        nameKey: 'client.bob.name',
        portrait: { skin: 's2', hair: 'h2', outfit: 'o2' },
        favoriteStyleId: 'b',
        secondaryStyleId: 'a',
      },
      {
        id: 'cat',
        nameKey: 'client.cat.name',
        portrait: { skin: 's3', hair: 'h3', outfit: 'o3' },
        favoriteStyleId: 'c',
        secondaryStyleId: 'b',
      },
    ],
    orderTemplates: [
      { id: 'one', roomTypeIds: ['r1'], baseReward: { min: 100, max: 200 }, weight: 1 },
      { id: 'two', roomTypeIds: ['r1', 'r2'], baseReward: { min: 300, max: 400 }, weight: 1 },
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
        slots: [
          { id: 'h1/r1', roomTypeId: 'r1' },
          { id: 'h1/r2', roomTypeId: 'r2' },
        ],
      },
      { id: 'h2', facadePalette: 'sand', slots: [{ id: 'h2/r1', roomTypeId: 'r1' }] },
    ],
    economy: {
      startingCoins: 0,
      stars: { thresholds: [0.3, 0.6, 0.9], multipliers: [0.5, 1, 1.5, 2] },
      scoring: { primary: 1, secondary: 0.5, other: 0 },
      cleaning: { stainDoneThreshold: 0.85 },
      generator: { baseSeed: 42, closedStyleChance: 0.5 },
      catalog: { stylePrices: { b: 100, c: 200 }, variantPrice: 30 },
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
