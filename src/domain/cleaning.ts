import type { DirtKind, Economy, RoomType, SpotKind, WallPlane } from './content';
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

const SPOT_KINDS: readonly SpotKind[] = ['trash', 'stain'];

/**
 * Cleaning tasks for one room, fully determined by the seed (T5). Spots are shuffled once and
 * handed out to trash first, then stains, so two tasks never share a cell. Furniture, wallpaper
 * and the floor come after, from the same stream: the first draws, and so the layout of trash and
 * stains, stay as they were before those tasks existed.
 */
export function layoutDirt(
  roomType: RoomType,
  seed: Seed,
  rules: Economy['cleaning'],
): CleaningTask[] {
  const rng = new Rng(seed);
  const spots = rng.shuffle(roomType.dirtSpots);
  const tasks: CleaningTask[] = [];
  for (const kind of SPOT_KINDS) {
    const range = roomType.dirtCounts[kind];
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
  const { removals, grid } = roomType;
  const furnitureWanted = rng.int(removals.furnitureCount.min, removals.furnitureCount.max);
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
