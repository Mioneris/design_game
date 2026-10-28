import type { DirtKind, Economy, Range, RoomType, SpotKind, WallPlane } from './content';
import { DomainError } from './errors';
import type { Seed } from './ids';
import { deriveSeed, Rng } from './rng';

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

/** The one floor task of a room: there is a single floor, so no suffix is needed. */
export const FLOOR_TASK_ID = 'floor:main';

export function furnitureTaskId(assetId: string): string {
  return `furniture:${assetId}`;
}

export function wallpaperTaskId(plane: WallPlane): string {
  return `wallpaper:${plane}`;
}

/** The art asset of a furniture task, or null for any other task. */
export function furnitureAssetOf(task: {
  readonly id: string;
  readonly kind: DirtKind;
}): string | null {
  return task.kind === 'furniture' ? task.id.slice('furniture:'.length) : null;
}

/** The wall of a wallpaper task, or null for any other task. */
export function wallPlaneOf(task: {
  readonly id: string;
  readonly kind: DirtKind;
}): WallPlane | null {
  return task.kind === 'wallpaper' ? (task.id.endsWith(':L') ? 'L' : 'R') : null;
}

/**
 * The floor rule (TZ, «Уборка»): the floor is torn up only when the room's floor is ruined. This is a
 * roll of its own stream per room seed, so it never shifts the rest of the layout, and the same
 * room of the same order is always ruined or always sound.
 */
export function floorNeedsStripping(roomSeed: Seed, damagedChance: number): boolean {
  return new Rng(deriveSeed(roomSeed, 'floor')).chance(damagedChance);
}

/**
 * How many pieces of old furniture of a room become tasks (TZ, «Уборка в полном MVP»): a share of
 * all of them, at least `rules.furnitureMin` (a room with fewer has them all), at most all. The
 * count is the only thing rolled here; which pieces is the caller's shuffle.
 */
export function furnitureCountFor(
  total: number,
  rules: Pick<Economy['cleaning'], 'furnitureShare' | 'furnitureMin'>,
  rng: Rng,
): number {
  // The epsilon keeps 0.6 of 5 at 3, not 4: 0.6 * 5 is 3.0000000000000004 in floating point.
  const low = Math.min(
    total,
    Math.max(rules.furnitureMin, Math.ceil(total * rules.furnitureShare.min - 1e-9)),
  );
  const high = Math.max(low, Math.min(total, Math.floor(total * rules.furnitureShare.max + 1e-9)));
  return rng.int(low, high);
}

export interface LayoutOptions {
  /** The tutorial order: only trash and stains, in the counts of `rules.tutorialCounts`. */
  readonly tutorial?: boolean;
}

const SPOT_KINDS: readonly SpotKind[] = ['trash', 'stain'];

/**
 * Cleaning tasks for one room, fully determined by the seed (T5). The pool is everything old in the
 * room: the dirt spots, all the old furniture, both walls and the floor; an order takes a part of
 * it. Spots are shuffled once and handed out to trash first, then stains, so two tasks never
 * share a cell. Furniture, wallpaper and the floor come after, from the same stream: the draws of
 * trash and stains, and so their layout, do not depend on whether those tasks exist. The tutorial
 * order has trash and stains only, in the tutorial counts.
 */
export function layoutDirt(
  roomType: RoomType,
  seed: Seed,
  rules: Economy['cleaning'],
  options: LayoutOptions = {},
): CleaningTask[] {
  const rng = new Rng(seed);
  const spots = rng.shuffle(roomType.dirtSpots);
  const tasks: CleaningTask[] = [];
  const counts: Readonly<Record<SpotKind, Range>> = options.tutorial
    ? rules.tutorialCounts
    : roomType.dirtCounts;
  for (const kind of SPOT_KINDS) {
    const range = counts[kind];
    const wanted = rng.int(range.min, range.max);
    const completeAt = kind === 'stain' ? rules.stainDoneThreshold : 1;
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
  if (options.tutorial) return tasks;
  const { removals, grid } = roomType;
  const furnitureWanted = furnitureCountFor(removals.furniture.length, rules, rng);
  for (const piece of rng.shuffle(removals.furniture).slice(0, furnitureWanted)) {
    tasks.push(CleaningTask.create(furnitureTaskId(piece.id), 'furniture', piece.u, piece.v, 1));
  }
  const wallsWanted = rng.int(removals.wallpaperCount.min, removals.wallpaperCount.max);
  for (const plane of rng.shuffle(removals.wallPlanes).slice(0, wallsWanted)) {
    const u = plane === 'L' ? 0 : grid.width / 2;
    const v = plane === 'L' ? grid.height / 2 : 0;
    tasks.push(CleaningTask.create(wallpaperTaskId(plane), 'wallpaper', u, v, 1));
  }
  if (floorNeedsStripping(seed, rules.floorDamagedChance)) {
    tasks.push(CleaningTask.create(FLOOR_TASK_ID, 'floor', grid.width / 2, grid.height / 2, 1));
  }
  return tasks;
}
