import type { Appearance, AppearanceConfig } from '../domain/appearance';
import type {
  Client,
  SpotKind,
  WallPlane,
  DirtSpot,
  Economy,
  GameContent,
  House,
  HouseShape,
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
    tiled: boolean;
    zones: readonly {
      id: string;
      shared: boolean;
      glow?: boolean;
      slots: readonly { id: string; optional?: boolean; passes?: readonly string[] }[];
    }[];
    grid: { width: number; height: number };
    dirtSpots: readonly { u: number; v: number; kinds: readonly string[] }[];
    dirtCounts: Record<SpotKind, Range>;
    removals: {
      furniture: readonly { id: string; u: number; v: number }[];
      wallPlanes: readonly string[];
      wallpaperCount: Range;
    };
  }[];
  readonly recipes: readonly {
    id: string;
    roomTypeId: string;
    zoneId: string;
    /** Optional slots are absent; JSON inference may also yield `undefined` for them. */
    parts: Readonly<Record<string, string | undefined>>;
    /** Further forms of a slot (STYLE §13.9); absent for a recipe without variations. */
    altForms?: Readonly<Record<string, readonly string[] | undefined>> | undefined;
  }[];
  /**
   * A standard entry is one variant (palette = style, `recipeIds` = A, B). A premium entry is a
   * set: it becomes one variant per recipe and palette (`expandPremium`), so an ad unlocks an
   * ordinary variant id and the save keeps working as before.
   */
  readonly variants: readonly {
    id: string;
    recipeIds: readonly string[];
    styleId: string;
    zoneId: string;
    roomTypeId: string;
    /** Standard: the style's palette. Premium: the palettes the set is built in. */
    palette?: string | undefined;
    palettes?: readonly string[] | undefined;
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
    readonly facialNameKeys: readonly string[];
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
    cleaning?:
      | {
          furniture: string;
          wallpaper: readonly string[];
          floor: boolean;
          trash?: number | undefined;
          stain?: number | undefined;
        }
      | undefined;
    presetZones?: readonly string[] | undefined;
  }[];
  readonly houses: readonly {
    id: string;
    facadePalette: string;
    shape: HouseShape;
    slots: readonly { id: string; roomTypeId: string }[];
  }[];
  /** Absent: the street ends with `houses`. */
  readonly houseGenerator?:
    | {
        readonly forms: { readonly [part in keyof HouseShape]: readonly string[] };
        readonly palettes: readonly string[];
        readonly roomTypes: readonly string[];
        readonly minRooms: number;
        readonly maxRooms: number;
      }
    | undefined;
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
        tiled: r.tiled,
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
        dirtSpots: r.dirtSpots.map((s): DirtSpot => ({ ...s, kinds: s.kinds as SpotKind[] })),
        dirtCounts: r.dirtCounts,
        removals: { ...r.removals, wallPlanes: r.removals.wallPlanes as WallPlane[] },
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
        altForms: Object.fromEntries(
          Object.entries(r.altForms ?? {}).filter(
            (e): e is [string, string[]] => e[1] !== undefined,
          ),
        ),
      })),
      'recipe',
    ),
    variants: indexById(raw.variants.flatMap(buildVariants), 'variant'),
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
      // The shape is checked by tools/validate-content, as the walls of the rooms are.
      ...(o.cleaning === undefined
        ? {}
        : {
            cleaning: {
              furniture: o.cleaning.furniture === 'none' ? 'none' : 'all',
              wallpaper: o.cleaning.wallpaper as WallPlane[],
              floor: o.cleaning.floor,
              ...(o.cleaning.trash === undefined ? {} : { trash: o.cleaning.trash }),
              ...(o.cleaning.stain === undefined ? {} : { stain: o.cleaning.stain }),
            },
          }),
      ...(o.presetZones === undefined ? {} : { presetZones: o.presetZones.map(zoneId) }),
    })),
    houses: checkUnique(
      raw.houses.map((h): House => ({
        id: houseId(h.id),
        facadePalette: h.facadePalette,
        shape: h.shape,
        slots: h.slots.map((s) => ({ id: slotId(s.id), roomTypeId: roomTypeId(s.roomTypeId) })),
      })),
      'house',
    ),
    houseGenerator: raw.houseGenerator
      ? { ...raw.houseGenerator, roomTypes: raw.houseGenerator.roomTypes.map(roomTypeId) }
      : null,
    economy: buildEconomy(raw.economy),
  };
}

function buildAppearance(raw: RawContent['appearance']): AppearanceConfig {
  return {
    ...raw,
    accessories: raw.accessories.map((a) => ({ ...a, ownBy: a.ownBy.map(styleId) })),
  };
}

function buildVariants(v: RawContent['variants'][number]): Variant[] {
  const base = {
    zoneId: zoneId(v.zoneId),
    roomTypeId: roomTypeId(v.roomTypeId),
    styleId: styleId(v.styleId),
  };
  if (v.tier === 'standard' && v.palette !== undefined) {
    return [
      {
        ...base,
        id: variantId(v.id),
        tier: 'standard',
        palette: paletteId(v.palette),
        recipeIds: v.recipeIds.map(recipeId),
      },
    ];
  }
  if (v.tier === 'premium' && v.palettes !== undefined) {
    return v.recipeIds.flatMap((recipe) =>
      v.palettes!.map((palette): Variant => ({
        ...base,
        id: variantId(
          `${v.id}_${recipe.slice(recipe.lastIndexOf('_') + 1)}_${palette.replace(/^premium-/, '')}`,
        ),
        tier: 'premium',
        palette: paletteId(palette),
        recipeId: recipeId(recipe),
      })),
    );
  }
  throw new DomainError('INVALID_ARGUMENT', `Variant ${v.id}: unknown tier or missing palette`);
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
