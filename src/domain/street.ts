import type { GameContent, House, RoomSlot } from './content';
import { DomainError } from './errors';
import { EventSource } from './events';
import { HousePlan } from './house-look';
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
 * A done slot also remembers its look (what its window shows from outside). The street has no end
 * when the content has a house generator (`HousePlan` makes the houses after the written ones).
 */
export class Street extends EventSource {
  private constructor(
    private readonly plan: HousePlan,
    private readonly completed: Map<SlotId, PaletteId | null>,
  ) {
    super();
  }

  static initial(content: GameContent): Street {
    return new Street(HousePlan.of(content), new Map());
  }

  /** Slot ids the content no longer knows are dropped. */
  static restore(content: GameContent, snapshot: StreetSnapshot): Street {
    const plan = HousePlan.of(content);
    const known = (slot: SlotId): boolean => {
      const house = plan.at(plan.indexOf(houseIdOf(slot)));
      return house?.slots.some((s) => s.id === slot) ?? false;
    };
    return new Street(
      plan,
      new Map(
        snapshot.completedSlots
          .filter(known)
          .map((id): [SlotId, PaletteId | null] => [id, snapshot.looks[id] ?? null]),
      ),
    );
  }

  /** The house with that id; throws for one the street does not have. */
  house(id: HouseId): House {
    const house = this.plan.at(this.plan.indexOf(id));
    if (!house) throw new DomainError('UNKNOWN_REF', `House ${id}`);
    return house;
  }

  /** Position of the house on the street (0 is the first). */
  indexOf(id: HouseId): number {
    return this.plan.indexOf(id);
  }

  /** The house at a position, or null past the end of a finite street. */
  houseAt(index: number): House | null {
    return this.plan.at(index);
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
    const house = this.house(id);
    if (this.isHouseDone(house)) return 'done';
    return current?.id === id ? 'open' : 'locked';
  }

  /** First house that still has work to do; null once a finite street is finished. */
  currentHouse(): House | null {
    for (let i = 0; ; i++) {
      const house = this.plan.at(i);
      if (house === null || !this.isHouseDone(house)) return house;
    }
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

/** `house_03/kitchen` is a slot of `house_03`. */
function houseIdOf(slot: SlotId): HouseId {
  return slot.slice(0, Math.max(slot.indexOf('/'), 0)) as HouseId;
}
