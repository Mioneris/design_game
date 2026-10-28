import Phaser from 'phaser';
import { mechanicOf } from '../application/dirt-mechanics';
import type { FeelSettings } from '../application/feel';
import type { GameSession } from '../application/game-session';
import { DomainError } from '../domain/errors';
import { insidePolygon } from '../domain/erase-grid';
import { StripPeel } from '../domain/strip-peel';
import type { SlotId } from '../domain/ids';
import { BrushGesture } from './brush-gesture';
import type { Point } from './camera-math';
import type { DeliveryZone } from './delivery-zone';
import { DragGesture } from './drag-gesture';
import type { Effects } from './effects';
import { directionBetween, exitPoint, type Velocity } from './fling-math';
import { ROOM_OUTLINE, unproject } from './iso';
import { BASE_HEIGHT, BASE_WIDTH, SCREEN } from './layout';
import type { DirtHandle, RoomWorld } from './room-world';
import type { AudioService } from './audio';

/** A stain reports its progress to the session each time it has grown by this much. */
const REPORT_STEP = 0.05;
/** The domain completes a stain at `completeAt`; only the scene says when it is done, so stay below. */
const BELOW_DONE = 0.001;
/** A delivered piece must be this far past the screen edge when its flight ends. */
const EXIT_MARGIN = 60;
const MAGNET_MS = 110;
const FRAME_MS = 16;
const DISSOLVE_MS = 280;
const SPIN_DEGREES = 200;
/** Added to the distance of a piece of furniture: trash within reach of the finger wins over it. */
const FURNITURE_PENALTY = 1000;
const BASE_FRAME = { left: 0, top: 0, right: BASE_WIDTH, bottom: BASE_HEIGHT };

export interface DirtControllerDeps {
  readonly scene: Phaser.Scene;
  /** The world container: the pointer is turned into its coordinates. */
  readonly stage: Phaser.GameObjects.Container;
  readonly world: RoomWorld;
  readonly session: GameSession;
  readonly slot: SlotId;
  readonly feel: FeelSettings;
  readonly effects: Effects;
  readonly audio: AudioService;
  readonly zone: DeliveryZone;
  /** Interactive objects that may lie under a press without blocking it (the camera's surface). */
  readonly passThrough: readonly Phaser.GameObjects.GameObject[];
}

interface Held {
  readonly handle: DirtHandle;
  /** Where the finger took hold, against the piece (stage coordinates). */
  readonly offset: Point;
  over: boolean;
}

/**
 * The player's hands in a dirty room: a finger on a piece of trash or old furniture drags it (and
 * delivers it by letting go in the lit area behind the room, or by a flick); a finger anywhere else
 * is the brush that erases every stain, wall and floor it crosses. These are the only two gestures
 * (`DragGesture`, `BrushGesture`); which one a task takes is `dirt-mechanics`. It decides nothing
 * about the game: it reports progress and completion to the session (`reportCleaning`) and draws
 * the effects. Wallpaper and floor come off in strips, in the order of the domain's `StripPeel`.
 */
export class DirtController {
  private readonly matrix = new Phaser.GameObjects.Components.TransformMatrix();
  private readonly drag: DragGesture<Held>;
  private readonly brush: BrushGesture;
  /** Progress last reported for a stain, and the stains the current stroke touched. */
  private readonly reported = new Map<string, number>();
  private readonly touched = new Set<string>();
  private completeAt = new Map<string, number>();
  /** Which strip of a wall or floor may be wiped now: one per task, made when the brush first meets it. */
  private readonly peels = new Map<string, StripPeel>();
  private lastStrokeAt: number | null = null;

  constructor(private readonly deps: DirtControllerDeps) {
    this.drag = new DragGesture<Held>(SCREEN.deliveryWindow, {
      move: (held, point) => this.moveHeld(held, point),
      release: (held, point, velocity) => this.releaseHeld(held, point, velocity),
    });
    this.brush = new BrushGesture({
      stroke: (from, to) => this.stroke(from, to),
      end: () => this.endStroke(),
    });
    const { input } = deps.scene;
    input.on(Phaser.Input.Events.POINTER_DOWN, this.onDown, this);
    input.on(Phaser.Input.Events.POINTER_MOVE, this.onMove, this);
    input.on(Phaser.Input.Events.POINTER_UP, this.onUp, this);
    input.on(Phaser.Input.Events.POINTER_UP_OUTSIDE, this.onUp, this);
  }

  destroy(): void {
    const { input } = this.deps.scene;
    input.off(Phaser.Input.Events.POINTER_DOWN, this.onDown, this);
    input.off(Phaser.Input.Events.POINTER_MOVE, this.onMove, this);
    input.off(Phaser.Input.Events.POINTER_UP, this.onUp, this);
    input.off(Phaser.Input.Events.POINTER_UP_OUTSIDE, this.onUp, this);
    this.drag.cancel();
    this.brush.cancel();
    this.deps.audio.scrubStop();
    this.deps.zone.hide();
  }

  // --- pointer ---

  private onDown(pointer: Phaser.Input.Pointer): void {
    if (this.drag.active || this.brush.active || !this.accepts(pointer)) return;
    const view = this.deps.session.roomView(this.deps.slot);
    if (view.isCleaned) return;
    this.completeAt = new Map(view.tasks.map((t) => [t.id, t.completeAt]));
    const local = this.toLocal({ x: pointer.worldX, y: pointer.worldY });
    const handles = this.deps.world.dirt();
    const piece = this.nearestDraggable(handles, local);
    if (piece) {
      this.grab(piece, pointer, local);
    } else if (handles.some((h) => h.stain)) {
      this.brush.begin(pointer.id, local);
    }
  }

  private onMove(pointer: Phaser.Input.Pointer): void {
    if (this.drag.active) this.drag.move(pointer);
    else if (this.brush.active) {
      this.brush.move(pointer.id, this.toLocal({ x: pointer.worldX, y: pointer.worldY }));
    }
  }

  private onUp(pointer: Phaser.Input.Pointer): void {
    if (this.drag.active) this.drag.end(pointer);
    else if (this.brush.active) this.brush.end(pointer.id);
  }

  /** A press starts a gesture inside the delivery window, and only when no UI element lies under it. */
  private accepts(pointer: Phaser.Input.Pointer): boolean {
    const w = SCREEN.deliveryWindow;
    const inside =
      pointer.worldX >= w.left &&
      pointer.worldX <= w.right &&
      pointer.worldY >= w.top &&
      pointer.worldY <= w.bottom;
    if (!inside) return false;
    const under = this.deps.scene.input.hitTestPointer(pointer);
    return under.every((object) => this.deps.passThrough.includes(object));
  }

  // --- trash ---

  private grab(handle: DirtHandle, pointer: Phaser.Input.Pointer, local: Point): void {
    const { world, zone, audio, feel } = this.deps;
    const { display } = handle;
    world.lift(display);
    zone.show(this.plateOnScreen());
    this.scaleTo(display, this.heldScale(handle), feel.get('bounceMs'), 'Back.easeOut');
    audio.play('pick');
    this.drag.begin(
      { handle, offset: { x: local.x - display.x, y: local.y - display.y }, over: false },
      pointer,
    );
  }

  private moveHeld(held: Held, point: Point): void {
    const { display } = held.handle;
    const local = this.toLocal(point);
    display.setPosition(local.x - held.offset.x, local.y - held.offset.y);
    const over = this.deps.zone.contains(point);
    if (over === held.over) return;
    held.over = over;
    this.deps.zone.setHot(over);
    if (over) this.deps.audio.play('magnet');
    const { feel } = this.deps;
    const scale = this.heldScale(held.handle) * (over ? feel.get('magnetScale') : 1);
    this.scaleTo(display, scale, MAGNET_MS, 'Sine.easeOut');
  }

  private releaseHeld(held: Held, point: Point, velocity: Velocity): void {
    const { zone, feel } = this.deps;
    zone.hide();
    const flick = velocity.speed >= feel.get('flickMinSpeed');
    if (held.over || flick) this.deliver(held, point, flick ? velocity : null);
    else this.putDown(held);
  }

  /** Let go in the room: the piece stays where it was put, and sorts by its new place. */
  private putDown(held: Held): void {
    const { feel, world, audio } = this.deps;
    const { display, taskId } = held.handle;
    this.scaleTo(display, 1, feel.get('bounceMs'), 'Bounce.easeOut');
    const cell = unproject(display.x, display.y);
    world.moveDirt(taskId, cell.u, cell.v);
    audio.play('put');
  }

  /**
   * Let go in the lit area, or flicked: the piece flies out of the room along the throw (or away
   * from the middle of the room), the task is reported done, sparks fly. The picture is handed
   * over by the world before the report, or the room would drop it at once.
   */
  private deliver(held: Held, point: Point, flick: Velocity | null): void {
    const { world, feel, effects, zone } = this.deps;
    const handle = world.release(held.handle.taskId);
    if (!handle) return;
    const { display } = handle;
    const from = this.toScreen({ x: display.x, y: display.y });
    const heading = flick
      ? { x: flick.x / flick.speed, y: flick.y / flick.speed }
      : directionBetween(zone.plateCenter, point);
    const to = this.toLocal(exitPoint(from, heading, BASE_FRAME, EXIT_MARGIN));

    effects.burst(from.x, from.y);
    this.report(handle.taskId, 1);

    const { scene } = this.deps;
    const duration = feel.get('flyMs');
    scene.tweens.killTweensOf(display);
    scene.tweens.add({
      targets: display,
      x: to.x,
      y: to.y,
      scale: 0.4,
      angle: (heading.x >= 0 ? 1 : -1) * SPIN_DEGREES,
      duration,
      ease: 'Sine.easeIn',
    });
    scene.tweens.add({
      targets: display,
      alpha: 0,
      delay: duration * 0.45,
      duration: duration * 0.55,
      onComplete: () => display.destroy(),
    });
  }

  // --- stains ---

  private stroke(from: Point, to: Point): void {
    const { feel, audio } = this.deps;
    const speed = this.strokeSpeed(from, to);
    for (const handle of this.deps.world.dirt()) {
      const { stain, strip } = handle;
      if (!stain) continue;
      // Of a wall or floor only the strip that is next in order takes the brush.
      if (strip && !this.peelOf(handle).canWipe(strip.index)) continue;
      const radius = feel.get(strip ? 'peelRadius' : 'brushRadius');
      if (!stain.eraseSegment([from.x, from.y], [to.x, to.y], radius)) continue;
      this.touched.add(handle.taskId);
      audio.scrub(speed);
      this.afterErase(handle);
    }
  }

  /** How fast the finger moved over the last stroke, px/s; the first stroke of a gesture counts one frame. */
  private strokeSpeed(from: Point, to: Point): number {
    const now = this.deps.scene.time.now;
    const dt = Math.min(100, Math.max(1, now - (this.lastStrokeAt ?? now - FRAME_MS)));
    this.lastStrokeAt = now;
    return (Math.hypot(to.x - from.x, to.y - from.y) / dt) * 1000;
  }

  private afterErase(handle: DirtHandle): void {
    if (handle.strip) {
      this.afterPeel(handle, handle.strip.index);
      return;
    }
    const grid = handle.stain?.grid.progress ?? 0;
    if (grid >= this.deps.feel.get('stainThreshold')) {
      this.finishStain(handle);
    } else if (grid - (this.reported.get(handle.taskId) ?? 0) >= REPORT_STEP) {
      this.reportProgress(handle.taskId, grid);
    }
  }

  /** The finger let go: whatever the stroke wiped but did not report yet is reported now. */
  private endStroke(): void {
    for (const handle of this.deps.world.dirt()) {
      if (!this.touched.has(handle.taskId) || !handle.stain) continue;
      const grid = handle.strip ? this.peelOf(handle).progress : handle.stain.grid.progress;
      if (grid > (this.reported.get(handle.taskId) ?? 0)) this.reportProgress(handle.taskId, grid);
    }
    this.touched.clear();
    this.lastStrokeAt = null;
    this.deps.audio.scrubStop();
  }

  /** Progress short of done: below `completeAt` whatever the threshold slider says. */
  private reportProgress(taskId: string, grid: number): void {
    const ceiling = (this.completeAt.get(taskId) ?? 1) - BELOW_DONE;
    const progress = Math.min(grid, ceiling);
    this.reported.set(taskId, progress);
    this.report(taskId, progress);
  }

  // --- wallpaper and floor ---

  /** The order of the strips of a task, made when the brush first meets it. */
  private peelOf(handle: DirtHandle): StripPeel {
    let peel = this.peels.get(handle.taskId);
    if (!peel) {
      peel = new StripPeel(handle.strip?.count ?? 1, this.deps.feel.get('peelThreshold'));
      this.peels.set(handle.taskId, peel);
    }
    return peel;
  }

  /** A strip was wiped a bit more: report it to the domain's order, and finish it once it is peeled. */
  private afterPeel(handle: DirtHandle, index: number): void {
    const peel = this.peelOf(handle);
    peel.report(index, Math.min(1, handle.stain?.grid.progress ?? 0));
    if (peel.isDone(index)) {
      this.finishStrip(handle, index, peel);
    } else if (peel.progress - (this.reported.get(handle.taskId) ?? 0) >= REPORT_STEP) {
      this.reportProgress(handle.taskId, peel.progress);
    }
  }

  /** The rest of the strip vanishes with sparks; the task is done with its last strip. */
  private finishStrip(handle: DirtHandle, index: number, peel: StripPeel): void {
    const { world, effects, scene } = this.deps;
    const released = world.release(handle.taskId, index);
    if (!released) return;
    const { display, stain } = released;
    effects.scatter(this.sparkPoints(stain, display, stain?.hitArea ?? []));
    if (peel.done) {
      this.touched.delete(handle.taskId);
      this.report(handle.taskId, 1);
    } else {
      this.reportProgress(handle.taskId, peel.progress);
    }
    scene.tweens.add({
      targets: display,
      alpha: 0,
      duration: DISSOLVE_MS,
      ease: 'Sine.easeIn',
      onComplete: () => display.destroy(),
    });
  }

  /** The rest of the stain vanishes with sparks, and the task is reported done. */
  private finishStain(handle: DirtHandle): void {
    const { world, effects, scene } = this.deps;
    const released = world.release(handle.taskId);
    if (!released) return;
    const { display, stain } = released;
    this.touched.delete(handle.taskId);
    effects.scatter(this.sparkPoints(stain, display, stain?.hitArea ?? []));
    this.report(handle.taskId, 1);
    scene.tweens.add({
      targets: display,
      alpha: 0,
      duration: DISSOLVE_MS,
      ease: 'Sine.easeIn',
      onComplete: () => display.destroy(),
    });
  }

  /** Spots on the stain, in scene coordinates, for the sparks to rise from. */
  private sparkPoints(
    stain: DirtHandle['stain'],
    display: DirtHandle['display'],
    hit: readonly [number, number][],
  ): Point[] {
    if (hit.length === 0 || !stain) return [this.toScreen({ x: display.x, y: display.y })];
    const xs = hit.map((p) => p[0]);
    const ys = hit.map((p) => p[1]);
    const points: Point[] = [];
    for (let tries = 0; points.length < this.deps.feel.get('sparkCount') && tries < 200; tries++) {
      const x = Phaser.Math.FloatBetween(Math.min(...xs), Math.max(...xs));
      const y = Phaser.Math.FloatBetween(Math.min(...ys), Math.max(...ys));
      if (insidePolygon(hit as [number, number][], x, y)) {
        points.push(this.toScreen({ x: stain.origin.x + x, y: stain.origin.y + y }));
      }
    }
    return points;
  }

  // --- helpers ---

  private report(taskId: string, progress: number): void {
    try {
      this.deps.session.reportCleaning(this.deps.slot, taskId, progress);
    } catch (error) {
      if (!(error instanceof DomainError)) throw error;
      console.warn(`[dirt] report refused: ${error.code} ${error.message}`);
    }
  }

  private scaleTo(
    display: DirtHandle['display'],
    scale: number,
    duration: number,
    ease: string,
  ): void {
    this.deps.scene.tweens.killTweensOf(display);
    this.deps.scene.tweens.add({ targets: display, scale, duration, ease });
  }

  /** How big a piece is while the finger holds it: trash pops up, a big old piece shrinks. */
  private heldScale(handle: DirtHandle): number {
    const { feel } = this.deps;
    return feel.get(handle.kind === 'furniture' ? 'furniturePickScale' : 'pickScale');
  }

  /**
   * The piece under the finger that a drag takes. Boxes of neighbours overlap (a frame is bigger
   * than the thing in it), so of those that hold the point the one whose middle is nearest wins;
   * trash lies on top of furniture, so a piece of trash on a sofa is picked before the sofa.
   */
  private nearestDraggable(handles: readonly DirtHandle[], local: Point): DirtHandle | undefined {
    let best: DirtHandle | undefined;
    let bestDistance = Infinity;
    for (const handle of handles) {
      if (mechanicOf(handle.kind) !== 'drag' || !this.inBox(handle, local)) continue;
      const { display, box } = handle;
      const d =
        Math.hypot(
          local.x - (display.x + (box.left + box.right) / 2),
          local.y - (display.y + (box.top + box.bottom) / 2),
        ) + (handle.kind === 'trash' ? 0 : FURNITURE_PENALTY);
      if (d < bestDistance) {
        best = handle;
        bestDistance = d;
      }
    }
    return best;
  }

  private inBox(handle: DirtHandle, local: Point): boolean {
    const { display, box } = handle;
    return (
      local.x >= display.x + box.left &&
      local.x <= display.x + box.right &&
      local.y >= display.y + box.top &&
      local.y <= display.y + box.bottom
    );
  }

  /** Scene coordinates (the pointer's) to the stage's. */
  private toLocal(p: Point): Point {
    const m = this.deps.stage.getWorldTransformMatrix(this.matrix);
    const out = m.applyInverse(p.x, p.y);
    return { x: out.x, y: out.y };
  }

  /** The stage's coordinates to the scene's. */
  private toScreen(p: Point): Point {
    const m = this.deps.stage.getWorldTransformMatrix(this.matrix);
    const out = m.transformPoint(p.x, p.y);
    return { x: out.x, y: out.y };
  }

  private plateOnScreen(): Point[] {
    return ROOM_OUTLINE.map((p) => this.toScreen(p));
  }
}
