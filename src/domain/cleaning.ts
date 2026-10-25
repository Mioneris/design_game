import type { DirtKind, RoomType } from './content';
import { DomainError } from './errors';
import type { Seed } from './ids';
import { Rng } from './rng';

export interface CleaningTaskSnapshot {
  readonly id: string;
  readonly kind: DirtKind;
  readonly u: number;
  readonly v: number;
  readonly completeAt: number;
  readonly progress: number;
  readonly done: boolean;
}

export interface CleaningUpdate {
  readonly progressed: boolean;
  readonly completed: boolean;
}

/** One piece of dirt. Progress only grows; the task is done once it reaches `completeAt`. */
export class CleaningTask {
  private constructor(
    readonly id: string,
    readonly kind: DirtKind,
    readonly u: number,
    readonly v: number,
    readonly completeAt: number,
    private currentProgress: number,
    private isDone: boolean,
  ) {}

  static create(
    id: string,
    kind: DirtKind,
    u: number,
    v: number,
    completeAt: number,
  ): CleaningTask {
    return new CleaningTask(id, kind, u, v, completeAt, 0, false);
  }

  static restore(s: CleaningTaskSnapshot): CleaningTask {
    return new CleaningTask(s.id, s.kind, s.u, s.v, s.completeAt, s.progress, s.done);
  }

  get progress(): number {
    return this.currentProgress;
  }

  get done(): boolean {
    return this.isDone;
  }

  report(progress: number): CleaningUpdate {
    if (!Number.isFinite(progress) || progress < 0 || progress > 1) {
      throw new DomainError('INVALID_ARGUMENT', `Cleaning progress out of range: ${progress}`);
    }
    if (this.isDone || progress <= this.currentProgress) {
      return { progressed: false, completed: false };
    }
    this.currentProgress = progress;
    if (progress >= this.completeAt) {
      this.currentProgress = 1;
      this.isDone = true;
      return { progressed: true, completed: true };
    }
    return { progressed: true, completed: false };
  }

  toSnapshot(): CleaningTaskSnapshot {
    return {
      id: this.id,
      kind: this.kind,
      u: this.u,
      v: this.v,
      completeAt: this.completeAt,
      progress: this.currentProgress,
      done: this.isDone,
    };
  }
}

/**
 * Dirt layout for one room, fully determined by the seed (T5). Spots are shuffled once and
 * handed out to trash first, then stains, so two tasks never share a cell.
 */
export function layoutDirt(
  roomType: RoomType,
  seed: Seed,
  stainDoneThreshold: number,
): CleaningTask[] {
  const rng = new Rng(seed);
  const spots = rng.shuffle(roomType.dirtSpots);
  const tasks: CleaningTask[] = [];
  for (const kind of ['trash', 'stain'] as const) {
    const range = roomType.dirtCounts[kind];
    const wanted = rng.int(range.min, range.max);
    const completeAt = kind === 'stain' ? stainDoneThreshold : 1;
    let placed = 0;
    for (let i = 0; i < spots.length && placed < wanted; i++) {
      const spot = spots[i];
      if (!spot || !spot.kinds.includes(kind)) continue;
      spots.splice(i, 1);
      i--;
      placed++;
      tasks.push(CleaningTask.create(`${kind}_${placed}`, kind, spot.u, spot.v, completeAt));
    }
  }
  return tasks;
}
