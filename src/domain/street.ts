import type { GameContent, House, RoomSlot } from './content';
import { DomainError } from './errors';
import { EventSource } from './events';
import type { HouseId, PaletteId, SlotId } from './ids';

export type HouseStatus = 'locked' | 'open' | 'done';

export interface StreetSnapshot {
  readonly completedSlots: readonly SlotId[];
  /**
   * How a finished room looks from outside: the palette of the curtains the player chose. A slot
   * without an entry (an old save, a room without curtains) is shown with the plain finished window.
   */
  readonly looks: Readonly<Record<string, PaletteId>>;
}

/**
 * The street of houses. A slot is done after one finished order on it; a house opens when
 * every earlier house is done, so statuses are derived and cannot drift from the slot set.
 * A done slot also remembers its look (what its window shows from outside).
 */
export class Street extends EventSource {
  private constructor(
    private readonly houses: readonly House[],
    private readonly completed: Map<SlotId, PaletteId | null>,
  ) {
    super();
  }

  static initial(content: GameContent): Street {
    return new Street(content.houses, new Map());
  }

  /** Slot ids the content no longer knows are dropped. */
  static restore(content: GameContent, snapshot: StreetSnapshot): Street {
    const known = new Set(content.houses.flatMap((h) => h.slots.map((s) => s.id)));
    return new Street(
      content.houses,
      new Map(
        snapshot.completedSlots
          .filter((id) => known.has(id))
          .map((id): [SlotId, PaletteId | null] => [id, snapshot.looks[id] ?? null]),
      ),
    );
  }

  isSlotDone(id: SlotId): boolean {
    return this.completed.has(id);
  }

  /** The look of a done slot; null while it is not done or when none was recorded. */
  lookOf(id: SlotId): PaletteId | null {
    return this.completed.get(id) ?? null;
  }

  status(id: HouseId): HouseStatus {
    const current = this.currentHouse();
    const index = this.houses.findIndex((h) => h.id === id);
    if (index < 0) throw new DomainError('UNKNOWN_REF', `House ${id}`);
    const house = this.houses[index] as House;
    if (this.isHouseDone(house)) return 'done';
    return current?.id === id ? 'open' : 'locked';
  }

  /** First house that still has work to do; null once the whole street is finished. */
  currentHouse(): House | null {
    return this.houses.find((h) => !this.isHouseDone(h)) ?? null;
  }

  /** Slots of the current house that no order has finished yet. */
  openSlots(): RoomSlot[] {
    return this.currentHouse()?.slots.filter((s) => !this.completed.has(s.id)) ?? [];
  }

  completeSlots(ids: readonly SlotId[], looks: Readonly<Record<string, PaletteId>> = {}): void {
    const house = this.currentHouse();
    if (!house) throw new DomainError('HOUSE_NOT_OPEN', 'The street is finished');
    for (const id of ids) {
      if (!house.slots.some((s) => s.id === id)) {
        throw new DomainError('HOUSE_NOT_OPEN', `Slot ${id} is not in the open house ${house.id}`);
      }
    }
    for (const id of ids) {
      if (this.completed.has(id)) continue;
      const look = looks[id] ?? null;
      this.completed.set(id, look);
      this.record({ type: 'RoomSlotCompleted', houseId: house.id, slotId: id, look });
    }
    if (!this.isHouseDone(house)) return;
    this.record({ type: 'HouseCompleted', houseId: house.id });
    const next = this.currentHouse();
    this.record(next ? { type: 'HouseOpened', houseId: next.id } : { type: 'StreetCompleted' });
  }

  toSnapshot(): StreetSnapshot {
    const looks: Record<string, PaletteId> = {};
    for (const [id, look] of this.completed) if (look) looks[id] = look;
    return { completedSlots: [...this.completed.keys()], looks };
  }

  private isHouseDone(house: House): boolean {
    return house.slots.every((s) => this.completed.has(s.id));
  }
}
