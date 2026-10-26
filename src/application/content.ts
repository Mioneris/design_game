import type { Appearance, AppearanceConfig } from '../domain/appearance';
import type {
  Client,
  DirtKind,
  DirtSpot,
  Economy,
  GameContent,
  House,
  ManualOrder,
  OrderTemplate,
  Range,
  Recipe,
  RoomType,
  Style,
  Variant,
} from '../domain/content';
import {
  clientId,
  houseId,
  paletteId,
  partSlotId,
  orderId,
  recipeId,
  roomTypeId,
  slotId,
  styleId,
  templateId,
  variantId,
  zoneId,
} from '../domain/ids';
import { DomainError } from '../domain/errors';

/** Shape of src/content/*.json as the files are written: plain strings, no branded ids. */
export interface RawContent {
  readonly styles: readonly { id: string; defaultUnlocked: boolean }[];
  readonly rooms: readonly {
    id: string;
    zones: readonly {
      id: string;
      shared: boolean;
      glow?: boolean;
      slots: readonly { id: string; optional?: boolean; passes?: readonly string[] }[];
    }[];
    grid: { width: number; height: number };
    dirtSpots: readonly { u: number; v: number; kinds: readonly string[] }[];
    dirtCounts: Record<DirtKind, Range>;
  }[];
  readonly recipes: readonly {
    id: string;
    roomTypeId: string;
    zoneId: string;
    /** Optional slots are absent; JSON inference may also yield `undefined` for them. */
    parts: Readonly<Record<string, string | undefined>>;
  }[];
  readonly variants: readonly {
    id: string;
    recipeId: string;
    /** Absent on premium variants: they have no style. */
    styleId?: string;
    zoneId: string;
    roomTypeId: string;
    palette: string;
    tier: string;
  }[];
  readonly clients: readonly {
    id: string;
    nameKey: string;
    portrait: Appearance;
    favoriteStyleId: string;
    secondaryStyleId: string;
  }[];
  readonly appearance: {
    readonly slotChance: number;
    readonly ownShare: number;
    readonly skins: readonly string[];
    readonly hairs: readonly string[];
    readonly hairColors: readonly string[];
    readonly outfits: readonly string[];
    readonly slots: readonly string[];
    readonly accessories: readonly { id: string; slot: string; ownBy: readonly string[] }[];
    readonly nameKeys: readonly string[];
  };
  readonly orderTemplates: readonly {
    id: string;
    roomTypeIds: readonly string[];
    baseReward: Range;
    weight: number;
  }[];
  readonly manualOrders: readonly {
    id: string;
    clientId: string;
    roomTypeIds: readonly string[];
    wishStyleId: string;
    wishKey?: string | undefined;
    basePayout: number;
    seed: number;
  }[];
  readonly houses: readonly {
    id: string;
    facadePalette: string;
    slots: readonly { id: string; roomTypeId: string }[];
  }[];
  readonly economy: Omit<Economy, 'stars'> & {
    readonly stars: { thresholds: readonly number[]; multipliers: readonly number[] };
  };
}

/**
 * Brands the raw JSON and indexes it. Referential integrity is checked at build time by
 * tools/validate-content; here only duplicate ids are rejected, as they would be silently lost.
 */
export function buildContent(raw: RawContent): GameContent {
  return {
    styles: indexById(
      raw.styles.map((s): Style => ({ id: styleId(s.id), defaultUnlocked: s.defaultUnlocked })),
      'style',
    ),
    roomTypes: indexById(
      raw.rooms.map((r): RoomType => ({
        id: roomTypeId(r.id),
        zones: r.zones.map((z) => ({
          id: zoneId(z.id),
          shared: z.shared,
          glow: z.glow ?? false,
          slots: z.slots.map((slot) => ({
            id: partSlotId(slot.id),
            optional: slot.optional ?? false,
            passes: slot.passes ?? [],
          })),
        })),
        grid: r.grid,
        dirtSpots: r.dirtSpots.map((s): DirtSpot => ({ ...s, kinds: s.kinds as DirtKind[] })),
        dirtCounts: r.dirtCounts,
      })),
      'room type',
    ),
    recipes: indexById(
      raw.recipes.map((r): Recipe => ({
        id: recipeId(r.id),
        roomTypeId: roomTypeId(r.roomTypeId),
        zoneId: zoneId(r.zoneId),
        parts: Object.fromEntries(
          Object.entries(r.parts).filter((e): e is [string, string] => e[1] !== undefined),
        ),
      })),
      'recipe',
    ),
    variants: indexById(raw.variants.map(buildVariant), 'variant'),
    appearance: buildAppearance(raw.appearance),
    clients: indexById(
      raw.clients.map((c): Client => ({
        id: clientId(c.id),
        nameKey: c.nameKey,
        portrait: c.portrait,
        favoriteStyleId: styleId(c.favoriteStyleId),
        secondaryStyleId: styleId(c.secondaryStyleId),
      })),
      'client',
    ),
    templates: raw.orderTemplates.map((t): OrderTemplate => ({
      id: templateId(t.id),
      roomTypeIds: t.roomTypeIds.map(roomTypeId),
      baseReward: t.baseReward,
      weight: t.weight,
    })),
    manualOrders: raw.manualOrders.map((o): ManualOrder => ({
      id: orderId(o.id),
      clientId: clientId(o.clientId),
      roomTypeIds: o.roomTypeIds.map(roomTypeId),
      wishStyleId: styleId(o.wishStyleId),
      ...(o.wishKey === undefined ? {} : { wishKey: o.wishKey }),
      basePayout: o.basePayout,
      seed: o.seed,
    })),
    houses: checkUnique(
      raw.houses.map((h): House => ({
        id: houseId(h.id),
        facadePalette: h.facadePalette,
        slots: h.slots.map((s) => ({ id: slotId(s.id), roomTypeId: roomTypeId(s.roomTypeId) })),
      })),
      'house',
    ),
    economy: buildEconomy(raw.economy),
  };
}

function buildAppearance(raw: RawContent['appearance']): AppearanceConfig {
  return {
    ...raw,
    accessories: raw.accessories.map((a) => ({ ...a, ownBy: a.ownBy.map(styleId) })),
  };
}

function buildVariant(v: RawContent['variants'][number]): Variant {
  const base = {
    id: variantId(v.id),
    zoneId: zoneId(v.zoneId),
    roomTypeId: roomTypeId(v.roomTypeId),
    recipeId: recipeId(v.recipeId),
    palette: paletteId(v.palette),
  };
  if (v.tier === 'premium') return { ...base, tier: 'premium' };
  if (v.tier === 'standard' && v.styleId !== undefined) {
    return { ...base, tier: 'standard', styleId: styleId(v.styleId) };
  }
  throw new DomainError('INVALID_ARGUMENT', `Variant ${v.id}: unknown tier or missing style`);
}

function buildEconomy(raw: RawContent['economy']): Economy {
  const { thresholds, multipliers } = raw.stars;
  const [t1, t2, t3] = thresholds;
  const [m0, m1, m2, m3] = multipliers;
  if (
    thresholds.length !== 3 ||
    multipliers.length !== 4 ||
    t1 === undefined ||
    t2 === undefined ||
    t3 === undefined ||
    m0 === undefined ||
    m1 === undefined ||
    m2 === undefined ||
    m3 === undefined
  ) {
    throw new DomainError(
      'INVALID_ARGUMENT',
      'economy.stars: expected 3 thresholds, 4 multipliers',
    );
  }
  return { ...raw, stars: { thresholds: [t1, t2, t3], multipliers: [m0, m1, m2, m3] } };
}

function checkUnique<T extends { id: string }>(items: T[], label: string): T[] {
  indexById(items, label);
  return items;
}

function indexById<T extends { id: K }, K extends string>(
  items: readonly T[],
  label: string,
): Map<K, T> {
  const map = new Map<K, T>();
  for (const item of items) {
    if (map.has(item.id))
      throw new DomainError('INVALID_ARGUMENT', `Duplicate ${label} id ${item.id}`);
    map.set(item.id, item);
  }
  return map;
}
