import Phaser from 'phaser';
import type { Point } from '../domain/erase-grid';
import type { CleanFx } from './clean-fx';
import {
  FLOOR_END_FAR,
  FLOOR_END_NEAR,
  FLOOR_TREMBLE_S,
  pickBy,
  sectionDoneAfterS,
  sectionPose,
} from './clean-fx-math';
import type { PlaneStamps } from './plane-stamps';
import type { SheetStrip } from './peel-sheet';
import { floorCellGrid } from './tile-grid';
import type { BreakZone, TileEvents, TileFeel } from './tile-zone';

interface Piece {
  readonly container: Phaser.GameObjects.Container;
  /** Corners in stage coordinates, and the middle of the piece. */
  readonly corners: readonly Point[];
  readonly x: number;
  readonly y: number;
  /** How near a finger must be to touch it, px. */
  readonly reach: number;
  /** When it was touched (ms of the scene clock); null while it lies whole. A time to come: it goes in a wave. */
  brokenAt: number | null;
  announced: boolean;
  thrown: boolean;
  caps: PlaneStamps[];
}

/** A zone at the threshold lets the rest go over this long, ms (each at a beat of its own). */
const CASCADE_MS = 300;
const SPLINTERS = 3;
const mid = (a: Point, b: Point): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

/**
 * A row of the floor's boards, broken piece by piece under the finger (Ф10.7b, the second round):
 * the row is cut into pieces, one per cell along it; a piece the finger touches trembles, shows the
 * torn ends of its boards (`floor-edge`), slides one cell along the row without turning, lifting a
 * little and fading, throws splinters and a puff. The finger goes where it likes. A zone with
 * `threshold` of its pieces broken lets the rest go by itself. `root` is built into the room in
 * place of the strip's render texture, as `TileZone`'s is.
 */
export class BoardZone implements BreakZone {
  readonly root: Phaser.GameObjects.Container;
  private readonly pieces: Piece[] = [];
  private broken = 0;
  private finishing = false;
  private finished = false;
  private gone = false;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly strip: SheetStrip,
    private readonly feel: () => TileFeel,
    private readonly events: TileEvents,
    private readonly fx: CleanFx,
  ) {
    const { anchorAt, rect, rt } = strip;
    const left = anchorAt.x + rect.left;
    const top = anchorAt.y + rect.top;
    const width = rect.right - rect.left;
    const height = rect.bottom - rect.top;
    this.root = scene.add.container(0, 0);
    for (const cell of floorCellGrid(strip.index)) {
      const corners = cell.corners.map((p): Point => [anchorAt.x + p[0], anchorAt.y + p[1]]);
      const x = anchorAt.x + cell.centre[0];
      const y = anchorAt.y + cell.centre[1];
      const verts: number[] = [];
      for (const p of corners) verts.push(p[0], p[1], (p[0] - left) / width, (p[1] - top) / height);
      const mesh = new Phaser.GameObjects.Mesh2D(
        scene,
        0,
        0,
        rt.texture,
        verts,
        [0, 1, 2, 0, 0, 2, 3, 0],
        true,
      );
      mesh.renderAsTriangles = true;
      const container = new Phaser.GameObjects.Container(scene, 0, 0);
      container.add(mesh);
      const spread =
        corners.reduce((sum, p) => sum + Math.hypot(p[0] - x, p[1] - y), 0) / corners.length;
      this.pieces.push({
        container,
        corners,
        x,
        y,
        reach: spread * 0.6,
        brokenAt: null,
        announced: false,
        thrown: false,
        caps: [],
      });
    }
    // The near pieces lie on top: the one that slides goes over its neighbour on the far side.
    for (let i = this.pieces.length - 1; i >= 0; i--) {
      this.root.add((this.pieces[i] as Piece).container);
    }
    scene.events.on(Phaser.Scenes.Events.UPDATE, this.onUpdate, this);
  }

  get done(): boolean {
    return this.finishing;
  }

  get texture(): Phaser.GameObjects.RenderTexture {
    return this.strip.rt;
  }

  /** The finger is at (x, y), stage coordinates: pieces within `radius` break. */
  touch(x: number, y: number, radius: number): boolean {
    if (this.finishing) return false;
    let touched = false;
    for (const piece of this.pieces) {
      if (piece.brokenAt !== null) continue;
      if (Math.hypot(x - piece.x, y - piece.y) > radius + piece.reach) continue;
      piece.brokenAt = this.scene.time.now;
      this.broken++;
      touched = true;
    }
    if (touched) this.events.onShare(this.broken / this.pieces.length);
    this.checkThreshold();
    return touched;
  }

  /** Whether any piece of the zone lies within `radius` of the point (to tell which zone a finger is on). */
  near(x: number, y: number, radius: number): boolean {
    return this.pieces.some(
      (p) => p.brokenAt === null && Math.hypot(x - p.x, y - p.y) <= radius + p.reach,
    );
  }

  destroy(): void {
    this.scene.events.off(Phaser.Scenes.Events.UPDATE, this.onUpdate, this);
    this.gone = true;
    this.root.destroy();
  }

  private checkThreshold(): void {
    if (this.finishing || this.broken < this.pieces.length * this.feel().threshold) return;
    this.finishing = true;
    const now = this.scene.time.now;
    for (const piece of this.pieces) {
      if (piece.brokenAt !== null) continue;
      piece.brokenAt = now + Phaser.Math.Between(0, CASCADE_MS);
      this.broken++;
    }
    this.events.onDone();
  }

  // --- motion ---

  private onUpdate(time: number): void {
    if (this.gone) return;
    const [dx, dy] = this.strip.dir;
    let allGone = true;
    this.pieces.forEach((piece, index) => {
      if (piece.brokenAt === null) return void (allGone = false);
      const age = (time - piece.brokenAt) / 1000;
      if (age < 0) return void (allGone = false);
      if (!piece.announced) this.announce(piece);
      const pose = sectionPose(age);
      const along = pose.along + pose.shake;
      piece.container.setPosition(dx * along, dy * along - pose.lift).setAlpha(pose.alpha);
      if (!piece.thrown && age >= FLOOR_TREMBLE_S) this.release(piece, index);
      if (age < sectionDoneAfterS()) allGone = false;
    });
    if (this.finishing && !this.finished && allGone) {
      this.finished = true;
      this.gone = true;
      this.events.onGone();
    }
  }

  /** The piece starts to go: its torn ends show, the sound is made. */
  private announce(piece: Piece): void {
    piece.announced = true;
    const near = mid(piece.corners[3] as Point, piece.corners[2] as Point);
    const far = mid(piece.corners[0] as Point, piece.corners[1] as Point);
    for (const [end, at, matrix] of [
      ['near', near, FLOOR_END_NEAR],
      ['far', far, FLOOR_END_FAR],
    ] as const) {
      const stamps = this.fx.stamps(matrix);
      const stamp = stamps.add(`floor-edge-${end === 'near' ? 'a' : 'b'}`, {
        x: at[0],
        y: at[1],
        px: -4,
        py: 0,
      });
      if (!stamp) {
        stamps.destroy();
        continue;
      }
      piece.container.add(stamps.root);
      piece.caps.push(stamps);
    }
    this.events.onBreak?.(piece.x, piece.y);
  }

  /** The piece lets go: splinters fly from its far end, a puff and a glint flash there. */
  private release(piece: Piece, index: number): void {
    piece.thrown = true;
    const far = mid(piece.corners[0] as Point, piece.corners[1] as Point);
    for (let k = 0; k < SPLINTERS; k++) {
      this.fx.bit(
        `splinter-${'abcd'[(index + k) % 4]}`,
        far[0] + (Math.random() - 0.5) * 12,
        far[1],
        {
          flight: {
            vx: (Math.random() - 0.5) * 40,
            vy: -25 - Math.random() * 40,
            spin: (Math.random() - 0.5) * 700,
            angle: Math.random() * 360,
          },
          life: 1,
          tail: 0.25,
        },
      );
    }
    if (pickBy(index, this.feel().puffShare)) this.fx.puff(far[0], far[1] - 2, { scale: 0.95 });
    if (pickBy(index * 7 + 3, 0.5)) {
      this.fx.glint(far[0] + 8, far[1] - 6, 'abc'[index % 3] as 'a' | 'b' | 'c', 1);
    }
  }
}
