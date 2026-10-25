import { CleaningTask, type CleaningTaskSnapshot } from './cleaning';
import type { RoomType } from './content';
import type { SlotId, VariantId, ZoneId } from './ids';

export interface RoomStateSnapshot {
  readonly slotId: SlotId;
  readonly tasks: readonly CleaningTaskSnapshot[];
  readonly selections: readonly (readonly [ZoneId, VariantId])[];
}

/** One room inside an order: its dirt and the variant chosen per zone. */
export class RoomState {
  private readonly chosen: Map<ZoneId, VariantId>;

  constructor(
    readonly slotId: SlotId,
    readonly roomType: RoomType,
    readonly tasks: readonly CleaningTask[],
    selections: ReadonlyMap<ZoneId, VariantId> = new Map(),
  ) {
    this.chosen = new Map(selections);
  }

  get isCleaned(): boolean {
    return this.tasks.every((t) => t.done);
  }

  /** Every zone of the room has a variant (hypothesis: this activates "Done"). */
  get isFullyFurnished(): boolean {
    return this.roomType.zones.every((z) => this.chosen.has(z.id));
  }

  hasZone(id: ZoneId): boolean {
    return this.roomType.zones.some((z) => z.id === id);
  }

  task(id: string): CleaningTask | undefined {
    return this.tasks.find((t) => t.id === id);
  }

  selection(zone: ZoneId): VariantId | null {
    return this.chosen.get(zone) ?? null;
  }

  select(zone: ZoneId, variant: VariantId): void {
    this.chosen.set(zone, variant);
  }

  selections(): ReadonlyMap<ZoneId, VariantId> {
    return this.chosen;
  }

  toSnapshot(): RoomStateSnapshot {
    return {
      slotId: this.slotId,
      tasks: this.tasks.map((t) => t.toSnapshot()),
      selections: [...this.chosen],
    };
  }

  static restore(roomType: RoomType, snapshot: RoomStateSnapshot): RoomState {
    return new RoomState(
      snapshot.slotId,
      roomType,
      snapshot.tasks.map((t) => CleaningTask.restore(t)),
      new Map(snapshot.selections),
    );
  }
}
