import Phaser from 'phaser';
import type { Point } from '../domain/erase-grid';
import type { CleanFx } from './clean-fx';
import type { PlaneStamps, Stamp } from './plane-stamps';
import {
  CRACK_GROW,
  CRACK_S,
  PIT_SCALE,
  SHARD_SPEED,
  crackShake,
  crackStage,
  pickBy,
  surfaceMatrix,
} from './clean-fx-math';
import type { SheetStrip } from './peel-sheet';
import { floorCellGrid, wallTileGrid, type TileCell } from './tile-grid';

/** Numbers read each frame, so the sliders of the dev panel act at once (rule 13). */
export interface TileFeel {
  /** Share of the zone's tiles after which the rest fall by themselves. */
  readonly threshold: number;
  /** Shards a broken tile throws (1 to 4). */
  readonly shards: number;
  /** "Juice": the shake of the zone, px, and the pulse of its scale, per break. */
  readonly shakePx: number;
  readonly pulse: number;
  readonly pulseMs: number;
  /** Share of broken tiles that also give a puff of dust. */
  readonly puffShare: number;
}

export interface TileEvents {
  /** The share of the zone's tiles that are broken, 0..1. */
  readonly onShare: (share: number) => void;
  /** The zone reached the threshold: what is left of it falls apart by itself. */
  readonly onDone: () => void;
  /** The last tile has fallen: nothing of the zone is seen any more. */
  readonly onGone: () => void;
  /** A tile broke at this point (stage coordinates): for the sound the caller adds. */
  readonly onBreak?: (x: number, y: number) => void;
}

interface Tile {
  readonly cell: TileCell;
  /** The tile's middle in stage coordinates, and how near a finger must be to touch it, px. */
  readonly x: number;
  readonly y: number;
  readonly reach: number;
  state: 'whole' | 'cracked' | 'gone';
  crackedAt: number;
  crack: Stamp | null;
}

/** A zone at the threshold lets the rest go over this long, ms (each at a beat of its own). */
const CASCADE_MS = 260;
const CRACK_MS = CRACK_S * 1000;
/** The sprites of a tile are drawn 14 px square; a floor piece is a 52 x 26 diamond, so they are made bigger. */
const FLOOR_STAMP = 2.3;
const SHARD_VARIANTS = ['a', 'b', 'c', 'd', 'e', 'f'] as const;
const GLINT_VARIANTS = ['a', 'b', 'c'] as const;

/**
 * One zone of tile (a panel of the wall or a row of the floor, Ф10.6.4): the player breaks it with
 * the finger, in any direction. A tile under the finger shows three drawn stages of cracks, then
 * goes off with a "pop", throws up to four shards, leaves a pit of cement and sometimes a puff and
 * a glint (all of them pictures of the atlas, `CleanFx`); a zone with `threshold` of its tiles
 * broken lets the rest go by itself. The picture is the strip's render texture cut into one quad
 * per tile (a mesh), laid on the grid of the art; cracks and pits are drawn flat onto the plane of
 * the surface (STYLE §16.2). `root` is built into the room in place of the strip's texture.
 */
/** What the controller needs of a zone that is broken piece by piece: tile (`TileZone`) or boards (`BoardZone`). */
export interface BreakZone {
  readonly root: Phaser.GameObjects.Container;
  readonly texture: Phaser.GameObjects.RenderTexture;
  readonly done: boolean;
  touch(x: number, y: number, radius: number): boolean;
  near(x: number, y: number, radius: number): boolean;
  destroy(): void;
}

export class TileZone implements BreakZone {
  readonly root: Phaser.GameObjects.Container;
  private readonly tiles: Tile[] = [];
  private readonly verts: number[] = [];
  private readonly mesh: Phaser.GameObjects.Mesh2D;
  private readonly stamps: PlaneStamps;
  private readonly total: number;
  private readonly centre: Point;
  private readonly stamp: number;
  private broken = 0;
  private finishing = false;
  private finished = false;
  private gone = false;
  private touchedAt: Point;
  private rang = false;
  /** How much the zone is still shaken by its last breaks, 0..1. */
  private jolt = 0;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly strip: SheetStrip,
    private readonly feel: () => TileFeel,
    private readonly events: TileEvents,
    private readonly fx: CleanFx,
  ) {
    const { anchorAt, rect, hit, surface } = strip;
    const cells = surface === 'floor' ? floorCellGrid(strip.index) : wallTileGrid(surface, hit);
    const left = anchorAt.x + rect.left;
    const top = anchorAt.y + rect.top;
    const width = rect.right - rect.left;
    const height = rect.bottom - rect.top;
    this.stamps = fx.stamps(surfaceMatrix(surface));
    this.stamp = surface === 'floor' ? FLOOR_STAMP : 1;
    const indices: number[] = [];
    for (const cell of cells) {
      const abs = cell.corners.map((p): Point => [anchorAt.x + p[0], anchorAt.y + p[1]]);
      const [tl, tr, br, bl] = abs as [Point, Point, Point, Point];
      const at = this.verts.length / 4;
      for (const p of [tl, tr, bl, br]) {
        this.verts.push(p[0], p[1], (p[0] - left) / width, (p[1] - top) / height);
      }
      indices.push(at, at + 1, at + 2, 0, at + 1, at + 3, at + 2, 0);
      const x = anchorAt.x + cell.centre[0];
      const y = anchorAt.y + cell.centre[1];
      const spread = abs.reduce((sum, p) => sum + Math.hypot(p[0] - x, p[1] - y), 0) / abs.length;
      this.tiles.push({
        cell,
        x,
        y,
        reach: spread * 0.6,
        state: 'whole',
        crackedAt: 0,
        crack: null,
      });
    }
    this.total = this.tiles.length;
    this.centre = [
      anchorAt.x + hit.reduce((sum, p) => sum + p[0], 0) / hit.length,
      anchorAt.y + hit.reduce((sum, p) => sum + p[1], 0) / hit.length,
    ];
    this.touchedAt = this.centre;
    this.mesh = new Phaser.GameObjects.Mesh2D(
      scene,
      0,
      0,
      strip.rt.texture,
      this.verts,
      indices,
      true,
    );
    this.mesh.renderAsTriangles = true;
    this.root = scene.add.container(0, 0);
    this.root.add([this.mesh, this.stamps.root]);
    scene.events.on(Phaser.Scenes.Events.UPDATE, this.onUpdate, this);
  }

  get share(): number {
    return this.total === 0 ? 1 : this.broken / this.total;
  }

  /** True once the zone has reached the threshold (the rest is falling). */
  get done(): boolean {
    return this.finishing;
  }

  /** The finger is at (x, y), stage coordinates: tiles within `radius` crack. */
  touch(x: number, y: number, radius: number): boolean {
    if (this.finishing) return false;
    let touched = false;
    for (const tile of this.tiles) {
      if (tile.state !== 'whole') continue;
      if (Math.hypot(x - tile.x, y - tile.y) > radius + tile.reach) continue;
      tile.state = 'cracked';
      tile.crackedAt = this.scene.time.now;
      touched = true;
    }
    if (touched) this.touchedAt = [x, y];
    return touched;
  }

  /** Whether any tile of the zone lies within `radius` of the point (to tell which zone a finger is on). */
  near(x: number, y: number, radius: number): boolean {
    return this.tiles.some(
      (t) => t.state === 'whole' && Math.hypot(x - t.x, y - t.y) <= radius + t.reach,
    );
  }

  /** The strip's render texture, which the zone was made from: the caller destroys it with the zone. */
  get texture(): Phaser.GameObjects.RenderTexture {
    return this.strip.rt;
  }

  destroy(): void {
    this.scene.events.off(Phaser.Scenes.Events.UPDATE, this.onUpdate, this);
    this.gone = true;
    this.stamps.destroy();
    this.root.destroy();
  }

  // --- motion ---

  private onUpdate(time: number, delta: number): void {
    if (this.gone) return;
    const dt = Math.min(0.05, delta / 1000);
    this.tiles.forEach((tile, index) => {
      if (tile.state !== 'cracked') return;
      const age = (time - tile.crackedAt) / 1000;
      if (age > CRACK_S) return this.shatter(index, time);
      if (age < 0) return;
      this.showCrack(tile, age);
    });
    this.mesh.vertices = this.verts;
    this.shake(time, dt);
    if (this.finishing && !this.finished && this.tiles.every((t) => t.state === 'gone')) {
      this.finished = true;
      this.gone = true;
      this.events.onGone();
    }
  }

  /** The tile at its stage of cracks, trembling and swelling a little as the break nears. */
  private showCrack(tile: Tile, age: number): void {
    const pose = {
      x: tile.x,
      y: tile.y,
      px: crackShake(age),
      sx: this.stamp,
      sy: this.stamp * 0.9,
      scale: 1 + (CRACK_GROW - 1) * (age / CRACK_S),
    };
    const id = `tile-crack-${crackStage(age)}`;
    if (tile.crack) tile.crack.set(id, pose);
    else tile.crack = this.stamps.add(id, pose);
  }

  private shatter(index: number, time: number): void {
    const tile = this.tiles[index] as Tile;
    tile.state = 'gone';
    this.broken++;
    const o = index * 16;
    for (let k = 0; k < 16; k += 4) {
      this.verts[o + k] = 0;
      this.verts[o + k + 1] = 0;
    }
    tile.crack?.setVisible(false);
    this.leavePit(tile, index);
    this.burst(tile, index);
    this.jolt = Math.min(1, this.jolt + 0.5);
    if (!this.rang) {
      this.rang = true;
      if (this.strip.surface !== 'floor') this.fx.ring(this.strip.surface, tile.x, tile.y);
    }
    this.events.onBreak?.(tile.x, tile.y);
    this.events.onShare(this.share);
    if (!this.finishing && this.broken >= this.total * this.feel().threshold) this.finish(time);
  }

  /** The cement showing where the tile was, drawn on the plane a touch squashed to cover the seams. */
  private leavePit(tile: Tile, index: number): void {
    this.stamps.add(`tile-pit-${pickBy(index * 3 + 1, 0.5) ? 'a' : 'b'}`, {
      x: tile.x,
      y: tile.y,
      sx: this.stamp * PIT_SCALE[0],
      sy: this.stamp * PIT_SCALE[1],
    });
  }

  /** The pop, the shards, the puff and the glint of a tile going off (the budget of a frame limits them). */
  private burst(tile: Tile, index: number): void {
    const { shards, puffShare } = this.feel();
    this.fx.pop(tile.x, tile.y);
    const away = Math.atan2(tile.y - this.touchedAt[1], tile.x - this.touchedAt[0]);
    for (let k = 0; k < Math.min(4, Math.max(1, shards)); k++) {
      const angle = away + (Math.random() - 0.5) * 2.2;
      const speed = Phaser.Math.FloatBetween(SHARD_SPEED[0], SHARD_SPEED[1]);
      this.fx.shard(
        tile.x + (Math.random() - 0.5) * 7,
        tile.y + (Math.random() - 0.5) * 7,
        {
          vx: Math.cos(angle) * speed + (Math.random() - 0.5) * 20,
          vy: -(28 + Math.random() * 55),
          spin: (Math.random() - 0.5) * 900,
          angle: Math.random() * 360,
        },
        SHARD_VARIANTS[(k * 2 + Math.floor(Math.random() * 2)) % SHARD_VARIANTS.length] ?? 'a',
      );
    }
    if (pickBy(index, puffShare)) {
      this.fx.puff(tile.x + (Math.random() - 0.5) * 6, tile.y - 3, {
        scale: 0.85 + Math.random() * 0.4,
        delayS: 0.05,
      });
    }
    if (pickBy(index * 7 + 3, 0.65)) {
      this.fx.glint(
        tile.x + (Math.random() - 0.5) * 9,
        tile.y - 3 + (Math.random() - 0.5) * 9,
        GLINT_VARIANTS[index % GLINT_VARIANTS.length] ?? 'a',
        0.9,
        0.02,
      );
    }
  }

  /** The zone is at the threshold: what is left falls apart, each tile a beat after the one before. */
  private finish(time: number): void {
    this.finishing = true;
    for (const tile of this.tiles) {
      if (tile.state !== 'whole') continue;
      tile.state = 'cracked';
      tile.crackedAt = time - CRACK_MS + Phaser.Math.Between(0, CASCADE_MS);
    }
    this.events.onDone();
  }

  /** "Juice": the zone shakes a little and swells for a moment with every break, then settles. */
  private shake(time: number, dt: number): void {
    const { shakePx, pulse, pulseMs } = this.feel();
    this.jolt = Math.max(0, this.jolt - dt / ((pulseMs * 2) / 1000));
    const s = 1 + pulse * this.jolt;
    const sway = Math.sin(time * 0.09) * shakePx * this.jolt;
    this.root.setScale(s);
    this.root.setPosition(this.centre[0] * (1 - s) + sway, this.centre[1] * (1 - s));
  }
}
