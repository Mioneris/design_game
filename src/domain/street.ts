import type { GameContent, House, RoomSlot } from './content';
import { DomainError } from './errors';
import { EventSource } from './events';
import type { HouseId, SlotId } from './ids';

export type HouseStatus = 'locked' | 'open' | 'done';

export interface StreetSnapshot {
  readonly completedSlots: readonly SlotId[];
}

/**
 * The street of houses. A slot is done after one finished order on it; a house opens when
 * every earlier house is done, so statuses are derived and cannot drift from the slot set.
 */
export class Street extends EventSource {
  private constructor(
    private readonly houses: readonly House[],
    private readonly completed: Set<SlotId>,
  ) {
    super();
  }

  static initial(content: GameContent): Street {
    return new Street(content.houses, new Set());
  }

  /** Slot ids the content no longer knows are dropped. */
  static restore(content: GameContent, snapshot: StreetSnapshot): Street {
    const known = new Set(content.houses.flatMap((h) => h.slots.map((s) => s.id)));
    return new Street(
      content.houses,
      new Set(snapshot.completedSlots.filter((id) => known.has(id))),
    );
  }

  isSlotDone(id: SlotId): boolean {
    return this.completed.has(id);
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

  completeSlots(ids: readonly SlotId[]): void {
    const house = this.currentHouse();
    if (!house) throw new DomainError('HOUSE_NOT_OPEN', 'The street is finished');
    for (const id of ids) {
      if (!house.slots.some((s) => s.id === id)) {
        throw new DomainError('HOUSE_NOT_OPEN', `Slot ${id} is not in the open house ${house.id}`);
      }
    }
    for (const id of ids) {
      if (this.completed.has(id)) continue;
      this.completed.add(id);
      this.record({ type: 'RoomSlotCompleted', houseId: house.id, slotId: id });
    }
    if (!this.isHouseDone(house)) return;
    this.record({ type: 'HouseCompleted', houseId: house.id });
    const next = this.currentHouse();
    this.record(next ? { type: 'HouseOpened', houseId: next.id } : { type: 'StreetCompleted' });
  }

  toSnapshot(): StreetSnapshot {
    return { completedSlots: [...this.completed] };
  }

  private isHouseDone(house: House): boolean {
    return house.slots.every((s) => this.completed.has(s.id));
  }
}
