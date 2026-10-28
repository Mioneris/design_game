import { DomainError } from './errors';

/**
 * Directed wiping (wallpaper, floor): the surface is cut into strips that come off in order, the
 * first strip first. A strip can only be wiped once the one before it is done, so the player works
 * down the wall (or the floor) instead of scrubbing at random. The gesture is the ordinary brush;
 * the order lives here, apart from Phaser. Not saved: a half-peeled wall is peeled again after a
 * reload, like a half-wiped stain.
 */
export class StripPeel {
  private readonly progressOfStrip: number[];

  /** `doneAt`: share of a strip that has to be wiped for it to count as done, in (0, 1]. */
  constructor(
    readonly count: number,
    readonly doneAt: number,
  ) {
    if (!Number.isInteger(count) || count < 1) {
      throw new DomainError('INVALID_ARGUMENT', `Strip count: ${count}`);
    }
    if (!(doneAt > 0 && doneAt <= 1)) {
      throw new DomainError('INVALID_ARGUMENT', `Strip threshold: ${doneAt}`);
    }
    this.progressOfStrip = Array.from({ length: count }, () => 0);
  }

  isDone(strip: number): boolean {
    return this.at(strip) >= 1;
  }

  /** The strip the brush works on now: the first one not done yet; null when all are done. */
  get current(): number | null {
    const index = this.progressOfStrip.findIndex((p) => p < 1);
    return index === -1 ? null : index;
  }

  /** Only the current strip takes the brush: earlier ones are done, later ones are locked. */
  canWipe(strip: number): boolean {
    return this.current === this.index(strip);
  }

  /**
   * Reports how much of a strip is wiped (0..1). Returns whether it was taken: a locked strip or a
   * lower value than before changes nothing. A strip at `doneAt` snaps to done.
   */
  report(strip: number, progress: number): boolean {
    if (!Number.isFinite(progress) || progress < 0 || progress > 1) {
      throw new DomainError('INVALID_ARGUMENT', `Strip progress out of range: ${progress}`);
    }
    if (!this.canWipe(strip) || progress <= this.at(strip)) return false;
    this.progressOfStrip[strip] = progress >= this.doneAt ? 1 : progress;
    return true;
  }

  progressOf(strip: number): number {
    return this.at(strip);
  }

  /** Mean of the strips, 0..1: the progress of the whole task. */
  get progress(): number {
    return this.progressOfStrip.reduce((sum, p) => sum + p, 0) / this.count;
  }

  get done(): boolean {
    return this.current === null;
  }

  private at(strip: number): number {
    return this.progressOfStrip[this.index(strip)] as number;
  }

  private index(strip: number): number {
    if (!Number.isInteger(strip) || strip < 0 || strip >= this.count) {
      throw new DomainError('INVALID_ARGUMENT', `Strip ${strip} of ${this.count}`);
    }
    return strip;
  }
}
