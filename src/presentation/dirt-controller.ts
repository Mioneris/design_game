import Phaser from 'phaser';
import { mechanicOf, type Mechanic } from '../application/dirt-mechanics';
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
import type { CleanFx } from './clean-fx';
import { directionBetween, exitPoint, type Velocity } from './fling-math';
import { FloorSheet } from './floor-sheet';
import { ROOM_OUTLINE, unproject } from './iso';
import { BASE_HEIGHT, BASE_WIDTH, SCREEN } from './layout';
import { alongOf as foldAlong } from './peel-curl';
import { PeelSheet, type SheetFeel, type SheetStrip } from './peel-sheet';
import type { PeelStripPlan } from './dirt-plan';
import type { DirtHandle, RoomWorld } from './room-world';
import { TileZone, type TileFeel } from './tile-zone';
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
/** The finger takes a strip's corner from this far (base px): a fingertip is wider than the corner. */
const GRAB_RADIUS = 40;
/** Side of one tile of a floor (the wall's tiles are those of the art, 13 x 12). */
const TILE_SIZE = 13;
/** The sheet is heard tearing once it has lifted this far off the wall, px. */
const TEAR_HEARD_AT = 3;
const BASE_FRAME = { left: 0, top: 0, right: BASE_WIDTH, bottom: BASE_HEIGHT };

const stripKey = (handle: DirtHandle): string => `${handle.taskId}#${handle.strip?.index ?? 0}`;

/** Where the finger takes a strip: its corner, in the stage's coordinates. */
const cornerOf = (peel: PeelStripPlan): Point => ({
  x: peel.anchorAt.x + peel.corner[0],
  y: peel.anchorAt.y + peel.corner[1],
});

/** How far along the strip, from its corner, a point is (a fold line on a wall slopes with the wall). */
const alongOf = (peel: PeelStripPlan, at: Point): number =>
  foldAlong(at, {
    dir: { x: peel.dir[0], y: peel.dir[1] },
    origin: cornerOf(peel),
    shear: peel.shear,
  });

/** What a sheet or a zone is made from: the strip's picture and where it lies. */
const sheetStripOf = (peel: PeelStripPlan, rt: Phaser.GameObjects.RenderTexture): SheetStrip => ({
  index: peel.index,
  rt,
  anchorAt: peel.anchorAt,
  rect: peel.rect,
  hit: peel.hit,
  dir: peel.dir,
  corner: peel.corner,
  length: peel.length,
  surface: peel.surface,
  shear: peel.shear,
});

export interface DirtControllerDeps {
  readonly scene: Phaser.Scene;
  /** The world container: the pointer is turned into its coordinates. */
  readonly stage: Phaser.GameObjects.Container;
  readonly world: RoomWorld;
  readonly session: GameSession;
  readonly slot: SlotId;
  readonly feel: FeelSettings;
  readonly effects: Effects;
  /** The drawn effects: pieces, puffs and glints of the tearing (Ф10.7b). */
  readonly fx: CleanFx;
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
 * delivers it by letting go in the lit area behind the room, or by a flick); a finger on the corner
 * of the current strip of wallpaper or boards pulls it off (`PeelSheet`); on tile it breaks the
 * tile (`TileZone`); anywhere else it is the brush that erases the stains it crosses. Which gesture
 * a task takes is `dirt-mechanics`. It decides nothing about the game: it reports progress and
 * completion to the session (`reportCleaning`) and draws the effects. Wallpaper and boards come
 * off strip by strip in the order of the domain's `StripPeel`; tile zone by zone, in any order.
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
  /** The room's walls and floor are tile: read at each press. */
  private tiled = false;
  /** The strip being pulled off, and what the finger took it by. */
  private pull: {
    readonly sheet: PeelSheet | FloorSheet;
    readonly handle: DirtHandle;
    readonly pointerId: number;
    /** How far along the strip the finger was when it took hold, so the sheet does not jump. */
    readonly from: number;
    /** The tearing has been heard in this grab. */
    heard: boolean;
  } | null = null;
  /** Rows of floor with some sections gone and the finger off: they wait to be taken again. */
  private readonly floors = new Map<string, FloorSheet>();
  /** How much of a row of floor has been reported to the strips' order, by strip. */
  private readonly floorShare = new Map<string, number>();
  private readonly breaker: BrushGesture;
  /** The zones of tile that have been touched, by task, and how many of a task's zones are done. */
  private readonly zones = new Map<string, TileZone[]>();
  private readonly zonesDone = new Map<string, number>();
  /** Strips whose sheet is in the air or falling back: they cannot be taken again yet. */
  private readonly loose = new Set<string>();

  constructor(private readonly deps: DirtControllerDeps) {
    this.drag = new DragGesture<Held>(SCREEN.deliveryWindow, {
      move: (held, point) => this.moveHeld(held, point),
      release: (held, point, velocity) => this.releaseHeld(held, point, velocity),
    });
    this.brush = new BrushGesture({
      stroke: (from, to) => this.stroke(from, to),
      end: () => this.endStroke(),
    });
    this.breaker = new BrushGesture({
      stroke: (from, to) => this.breakStroke(from, to),
      end: () => undefined,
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
    this.breaker.cancel();
    this.pull?.sheet.destroy();
    this.pull = null;
    for (const sheet of this.floors.values()) sheet.destroy();
    this.floors.clear();
    for (const zones of this.zones.values()) zones.forEach((zone) => zone.destroy());
    this.zones.clear();
    this.deps.audio.scrubStop();
    this.deps.zone.hide();
  }

  // --- pointer ---

  private onDown(pointer: Phaser.Input.Pointer): void {
    if (this.busy() || !this.accepts(pointer)) return;
    const view = this.deps.session.roomView(this.deps.slot);
    if (view.isCleaned) return;
    this.tiled = view.tiled;
    this.completeAt = new Map(view.tasks.map((t) => [t.id, t.completeAt]));
    const local = this.toLocal({ x: pointer.worldX, y: pointer.worldY });
    const handles = this.deps.world.dirt();
    const piece = this.nearestDraggable(handles, local);
    if (piece) return this.grab(piece, pointer, local);
    const corner = this.cornerUnder(handles, local);
    if (corner) return this.beginPull(corner, pointer);
    if (handles.some((h) => this.mechanic(h) === 'break' && this.zoneUnder(h, local))) {
      return this.breaker.begin(pointer.id, local);
    }
    if (handles.some((h) => h.stain && this.mechanic(h) === 'erase')) {
      this.brush.begin(pointer.id, local);
    }
  }

  private onMove(pointer: Phaser.Input.Pointer): void {
    const local = this.toLocal({ x: pointer.worldX, y: pointer.worldY });
    if (this.drag.active) this.drag.move(pointer);
    else if (this.pull && this.pull.pointerId === pointer.id) this.pullTo(local);
    else if (this.breaker.active) this.breaker.move(pointer.id, local);
    else if (this.brush.active) this.brush.move(pointer.id, local);
  }

  private onUp(pointer: Phaser.Input.Pointer): void {
    if (this.drag.active) this.drag.end(pointer);
    else if (this.pull && this.pull.pointerId === pointer.id) this.endPull();
    else if (this.breaker.active) this.breaker.end(pointer.id);
    else if (this.brush.active) this.brush.end(pointer.id);
  }

  /** A gesture is going on: another press waits for it. */
  private busy(): boolean {
    return this.drag.active || this.brush.active || this.breaker.active || this.pull !== null;
  }

  private mechanic(handle: DirtHandle): Mechanic {
    return mechanicOf(handle.kind, this.tiled);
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
      const { stain } = handle;
      if (!stain || this.mechanic(handle) !== 'erase') continue;
      if (!stain.eraseSegment([from.x, from.y], [to.x, to.y], feel.get('brushRadius'))) continue;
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
      const grid = handle.stain.grid.progress;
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

  // --- wallpaper and boards: pulled off by the corner ---

  /** The order of the strips of a task, made when the finger first meets it. */
  private peelOf(handle: DirtHandle): StripPeel {
    let peel = this.peels.get(handle.taskId);
    if (!peel) {
      peel = new StripPeel(handle.strip?.count ?? 1, this.deps.feel.get('peelThreshold'));
      this.peels.set(handle.taskId, peel);
    }
    return peel;
  }

  /** The strip whose corner is under the finger: of a task only the strip next in order can be taken. */
  private cornerUnder(handles: readonly DirtHandle[], local: Point): DirtHandle | null {
    let best: DirtHandle | null = null;
    let nearest = GRAB_RADIUS;
    for (const handle of handles) {
      const { peel, strip } = handle;
      if (this.mechanic(handle) !== 'pull' || !peel || !strip) continue;
      if (this.loose.has(stripKey(handle)) || !this.peelOf(handle).canWipe(strip.index)) continue;
      const corner = cornerOf(peel);
      const distance = Math.hypot(local.x - corner.x, local.y - corner.y);
      if (distance <= nearest) {
        best = handle;
        nearest = distance;
      }
    }
    return best;
  }

  private beginPull(handle: DirtHandle, pointer: Phaser.Input.Pointer): void {
    const { peel, strip, stain } = handle;
    if (!peel || !strip || !stain) return;
    if (peel.surface === 'floor') return this.beginFloorPull(handle, pointer);
    const { world, scene, fx } = this.deps;
    const rt = stain.rt;
    const key = stripKey(handle);
    const sheet = new PeelSheet(
      scene,
      sheetStripOf(peel, rt),
      () => this.sheetFeel(),
      {
        onShare: () => undefined,
        onDetach: () => this.detachStrip(handle),
        onGone: () => {
          this.loose.delete(key);
          sheet.destroy();
          rt.destroy();
        },
        onBack: () => {
          this.loose.delete(key);
          rt.setVisible(true);
          world.swapDisplay(handle.taskId, strip.index, rt);
          sheet.destroy();
        },
      },
      fx,
    );
    world.swapDisplay(handle.taskId, strip.index, sheet.root);
    // Out of the room's layer the texture would be drawn on its own, over the sheet.
    rt.setVisible(false);
    this.loose.add(key);
    const at = this.toLocal({ x: pointer.worldX, y: pointer.worldY });
    this.pull = { sheet, handle, pointerId: pointer.id, from: alongOf(peel, at), heard: false };
  }

  /** A row of floor: it breaks into sections as the finger drags along it; a section that has gone stays gone. */
  private beginFloorPull(handle: DirtHandle, pointer: Phaser.Input.Pointer): void {
    const { peel, strip, stain } = handle;
    if (!peel || !strip || !stain) return;
    const { world, scene, audio, fx } = this.deps;
    const rt = stain.rt;
    const key = stripKey(handle);
    const at = this.toLocal({ x: pointer.worldX, y: pointer.worldY });
    const known = this.floors.get(key);
    if (known) {
      known.regrab();
      this.loose.add(key);
      this.pull = {
        sheet: known,
        handle,
        pointerId: pointer.id,
        from: alongOf(peel, at),
        heard: true,
      };
      return;
    }
    const sheet: FloorSheet = new FloorSheet(
      scene,
      sheetStripOf(peel, rt),
      () => this.sheetFeel(),
      {
        onShare: (share) => this.reportFloorShare(handle, share),
        onDetach: () => this.detachStrip(handle),
        onGone: () => {
          this.loose.delete(key);
          this.floors.delete(key);
          sheet.destroy();
          rt.destroy();
        },
        onBack: () => {
          this.loose.delete(key);
          this.floors.delete(key);
          rt.setVisible(true);
          world.swapDisplay(handle.taskId, strip.index, rt);
          sheet.destroy();
        },
        onBreak: () => audio.play('boardSnap'),
        onIdle: () => {
          this.loose.delete(key);
        },
      },
      fx,
    );
    this.floors.set(key, sheet);
    world.swapDisplay(handle.taskId, strip.index, sheet.root);
    rt.setVisible(false);
    this.loose.add(key);
    this.pull = { sheet, handle, pointerId: pointer.id, from: alongOf(peel, at), heard: true };
  }

  /** Sections of a row that have gone count as the row's progress, short of done. */
  private reportFloorShare(handle: DirtHandle, share: number): void {
    const strip = handle.strip;
    if (!strip || share <= 0 || share >= 1) return;
    const key = stripKey(handle);
    if (share <= (this.floorShare.get(key) ?? 0)) return;
    this.floorShare.set(key, share);
    const peel = this.peelOf(handle);
    if (peel.report(strip.index, share)) this.reportProgress(handle.taskId, peel.progress);
  }

  private pullTo(local: Point): void {
    const pull = this.pull;
    const peel = pull?.handle.peel;
    if (!pull || !peel) return;
    const distance = alongOf(peel, local) - pull.from;
    pull.sheet.pullTo(distance);
    // The paper is heard the moment it lifts off the wall.
    if (!pull.heard && distance > TEAR_HEARD_AT) {
      pull.heard = true;
      this.deps.audio.play('paperTear');
    }
  }

  /** The finger let go: a sheet torn far enough has already gone by itself, any other falls back. */
  private endPull(): void {
    this.pull?.sheet.letGo();
    this.pull = null;
  }

  /** Torn far enough: the strip is done, the sheet flies off on its own, and the task is done with its last strip. */
  private detachStrip(handle: DirtHandle): void {
    const { world, audio } = this.deps;
    const strip = handle.strip;
    if (!strip) return;
    const peel = this.peelOf(handle);
    peel.report(strip.index, 1);
    const released = world.release(handle.taskId, strip.index);
    if (!released) return;
    this.pull = null;
    // The wallpaper lets go with a last tear (the floor was heard section by section).
    if (handle.peel?.surface !== 'floor') audio.play('paperTear');
    if (peel.done) this.report(handle.taskId, 1);
    else this.reportProgress(handle.taskId, peel.progress);
  }

  private sheetFeel(): SheetFeel {
    const { feel } = this.deps;
    return {
      followHz: feel.get('peelFollowHz'),
      curlRadius: feel.get('peelCurlRadius'),
      lift: feel.get('peelLift'),
      threshold: feel.get('peelThreshold'),
      fallMs: feel.get('peelFallMs'),
      fallGravity: feel.get('peelFallGravity'),
    };
  }

  // --- tile: broken under the finger ---

  private zoneUnder(handle: DirtHandle, at: Point): boolean {
    const { peel } = handle;
    return (
      !!peel &&
      insidePolygon(peel.hit as [number, number][], at.x - peel.anchorAt.x, at.y - peel.anchorAt.y)
    );
  }

  /** The finger went from one point to the next: tiles along the way crack. */
  private breakStroke(from: Point, to: Point): void {
    const radius = this.deps.feel.get('peelRadius');
    const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / (radius / 2)));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      this.breakAt({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t }, radius);
    }
  }

  private breakAt(at: Point, radius: number): void {
    const handles = this.deps.world.dirt();
    for (const handle of handles) {
      if (this.mechanic(handle) === 'break' && this.zoneUnder(handle, at))
        this.zonesOf(handle.taskId, handles);
    }
    for (const zones of this.zones.values())
      zones.forEach((zone) => zone.touch(at.x, at.y, radius));
  }

  /** The zones of a task of tile, made when the finger first reaches it: each takes its strip's place in the room. */
  private tileFeel(): TileFeel {
    const { feel } = this.deps;
    return {
      tileSize: TILE_SIZE,
      threshold: feel.get('peelThreshold'),
      shards: feel.get('fxTileShards'),
      shakePx: feel.get('fxShakePx'),
      pulse: feel.get('fxPulse'),
      pulseMs: feel.get('fxPulseMs'),
      puffShare: feel.get('fxPuffShare'),
    };
  }

  private zonesOf(taskId: string, handles: readonly DirtHandle[]): TileZone[] {
    const known = this.zones.get(taskId);
    if (known) return known;
    const { world, audio, fx, scene } = this.deps;
    const zones: TileZone[] = [];
    for (const handle of handles) {
      const { peel, strip, stain } = handle;
      if (handle.taskId !== taskId || !peel || !strip || !stain) continue;
      const rt = stain.rt;
      const zone: TileZone = new TileZone(
        scene,
        sheetStripOf(peel, rt),
        () => this.tileFeel(),
        {
          onShare: () => undefined,
          onBreak: () => audio.play('tileBreak'),
          onDone: () => {
            // The zone is handed over before the task is reported, or the room would drop it at once.
            if (!world.release(taskId, strip.index)) return;
            const done = (this.zonesDone.get(taskId) ?? 0) + 1;
            this.zonesDone.set(taskId, done);
            if (done >= strip.count) this.report(taskId, 1);
            else this.reportProgress(taskId, done / strip.count);
          },
          onGone: () => {
            zone.destroy();
            rt.destroy();
          },
        },
        fx,
      );
      world.swapDisplay(taskId, strip.index, zone.root);
      rt.setVisible(false);
      zones.push(zone);
    }
    this.zones.set(taskId, zones);
    return zones;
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
