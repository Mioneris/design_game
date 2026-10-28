import type { GameContent, House, HouseGeneratorConfig, HouseShape } from './content';
import { houseId, slotId, type RoomTypeId, type Seed } from './ids';
import { deriveSeed, Rng } from './rng';

/**
 * A house of the generated street (STYLE §14.6). The look and the rooms come from two separate
 * streams of the random generator, so the rules for the rooms never shift the look of a house.
 * The order of the rolls is a contract (the seed stops reproducing the house otherwise): body,
 * roof, palette, windows, door, porch, fence, chimney. The side of the chimney is not rolled: it
 * follows the roof (`seat` in the art manifest).
 *
 * Against the previous house: the same pair "body + roof" takes the next roof of the list, the same
 * palette the next palette, so neighbours differ. Every list is a fresh roll, also when the rule
 * then moves it on.
 */
export function generateHouse(
  index: number,
  previous: House,
  config: HouseGeneratorConfig,
  baseSeed: Seed,
): House {
  const look = new Rng(deriveSeed(baseSeed, `house:${index}:look`));
  const { forms } = config;
  const body = look.pick(forms.body);
  let roof = look.pick(forms.roof);
  let palette = look.pick(config.palettes);
  const shape: HouseShape = {
    body,
    roof,
    windows: look.pick(forms.windows),
    door: look.pick(forms.door),
    porch: look.pick(forms.porch),
    fence: look.pick(forms.fence),
    chimney: look.pick(forms.chimney),
  };
  if (body === previous.shape.body && roof === previous.shape.roof) {
    roof = nextOf(forms.roof, roof);
  }
  if (palette === previous.facadePalette) palette = nextOf(config.palettes, palette);

  const id = houseId(`house_${String(index + 1).padStart(2, '0')}`);
  return {
    id,
    facadePalette: palette,
    shape: { ...shape, roof },
    slots: roomTypesOf(index, config, baseSeed).map((type) => ({
      id: slotId(`${id}/${type}`),
      roomTypeId: type,
    })),
  };
}

/** Which of the room types the house has, in the street's order: `minRooms` to `maxRooms` of them. */
function roomTypesOf(index: number, config: HouseGeneratorConfig, baseSeed: Seed): RoomTypeId[] {
  const rng = new Rng(deriveSeed(baseSeed, `house:${index}:rooms`));
  const count = Math.min(rng.int(config.minRooms, config.maxRooms), config.roomTypes.length);
  const types = [...config.roomTypes];
  while (types.length > count) types.splice(rng.int(0, types.length - 1), 1);
  return types;
}

function nextOf(list: readonly string[], item: string): string {
  return list[(list.indexOf(item) + 1) % list.length] as string;
}

/**
 * The street's houses by position: the written ones first, then the generated, each made from the
 * one before. Made on demand and kept, so the street has no end and costs only what it shows.
 */
export class HousePlan {
  private readonly houses: House[];

  constructor(
    fixed: readonly House[],
    private readonly config: HouseGeneratorConfig | null,
    private readonly baseSeed: Seed,
  ) {
    this.houses = [...fixed];
  }

  static of(content: GameContent): HousePlan {
    return new HousePlan(
      content.houses,
      content.houseGenerator,
      content.economy.generator.baseSeed,
    );
  }

  /** The house at the position (0 is the first), or null past the end of a finite street. */
  at(index: number): House | null {
    if (index < 0 || !Number.isInteger(index)) return null;
    if (this.config === null) return this.houses[index] ?? null;
    while (this.houses.length <= index) {
      const previous = this.houses[this.houses.length - 1];
      if (!previous) return null;
      this.houses.push(generateHouse(this.houses.length, previous, this.config, this.baseSeed));
    }
    return this.houses[index] ?? null;
  }

  /** Position of the house with that id, or -1 when the street has none. */
  indexOf(id: House['id']): number {
    const known = this.houses.findIndex((h) => h.id === id);
    if (known >= 0) return known;
    const number = /^house_(\d+)$/.exec(id)?.[1];
    if (number === undefined || this.config === null) return -1;
    const index = Number(number) - 1;
    return index < MAX_HOUSES && this.at(index)?.id === id ? index : -1;
  }
}

/** A sanity bound for ids read from a save, not an end of the street. */
const MAX_HOUSES = 10_000;
