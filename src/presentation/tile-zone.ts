import Phaser from 'phaser';
import { insidePolygon, type Point } from '../domain/erase-grid';
import type { SheetStrip } from './peel-sheet';

/** Numbers read each frame, so the sliders of the dev panel act at once (rule 13). */
export interface TileFeel {
  /** Side of one tile, base px (the art's wall tiles are 13). */
  readonly tileSize: number;
  /** Share of the zone's tiles after which the rest fall by themselves. */
  readonly threshold: number;
  /** Pieces a tile falls into (3 to 8). */
  readonly shards: number;
}

export interface TileEvents {
  /** The share of the zone's tiles that are broken, 0..1. */
  readonly onShare: (share: number) => void;
  /** The zone reached the threshold: what is left of it falls apart by itself. */
  readonly onDone: () => void;
  /** The last piece has fallen: nothing of the zone is seen any more. */
  readonly onGone: () => void;
  /** A tile broke at this point (stage coordinates): for sound and dust the caller adds. */
  readonly onBreak?: (x: number, y: number) => void;
}

interface Tile {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  /** `inert`: only the transparent corner of the zone's box, nothing to break. */
  state: 'whole' | 'cracked' | 'gone' | 'inert';
  crackedAt: number;
}

interface Shard {
  x: number;
  y: number;
  vx: number;
  vy: number;
  spin: number;
  angle: number;
  born: number;
  /** Where on the zone's picture the tile it came from was centred (stage coordinates). */
  readonly from: Point;
  /** Corners against the shard's centre. */
  readonly local: readonly [number, number, number, number, number, number];
}

interface Puff {
  x: number;
  y: number;
  r: number;
  born: number;
  vx: number;
  vy: number;
}

/** A tile shows its cracks this long before it falls apart, ms. */
const CRACK_MS = 170;
/** A zone at the threshold lets the rest go over this long, ms (each at a beat of its own). */
const CASCADE_MS = 260;
const SHARD_LIFE_MS = 750;
const SHARD_GRAVITY = 380;
const PUFF_MS = 650;
const RING: readonly (readonly [number, number])[] = [
  [-1, -1],
  [0, -1],
  [1, -1],
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
];

/**
 * One zone of tile (a panel of the wall or a row of the floor, Ф10.6.4): the player breaks it with
 * the finger, in any direction. Tiles under the finger crack, a beat later they fall apart into
 * shards with a puff of dust; a zone with `threshold` of its tiles broken lets the rest go by
 * itself. The picture is the strip's render texture cut into one quad per tile (a mesh), the
 * shards are one more mesh of triangles of the same picture. `root` is built into the room in place
 * of the strip's texture.
 */
export class TileZone {
  readonly root: Phaser.GameObjects.Container;
  private readonly tiles: Tile[] = [];
  private readonly verts: number[] = [];
  private readonly mesh: Phaser.GameObjects.Mesh2D;
  private readonly shardMesh: Phaser.GameObjects.Mesh2D;
  private readonly cracks: Phaser.GameObjects.Graphics;
  private readonly dust: Phaser.GameObjects.Graphics;
  private shards: Shard[] = [];
  private puffs: Puff[] = [];
  private readonly total: number;
  private broken = 0;
  private finishing = false;
  private finished = false;
  private gone = false;
  private readonly origin: Point;
  private readonly size: Point;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly strip: SheetStrip,
    private readonly feel: () => TileFeel,
    private readonly events: TileEvents,
  ) {
    const { anchorAt, rect, hit } = strip;
    const { tileSize, shards } = feel();
    const cols = Math.max(1, Math.round((rect.right - rect.left) / tileSize));
    const rows = Math.max(1, Math.round((rect.bottom - rect.top) / tileSize));
    const w = (rect.right - rect.left) / cols;
    const h = (rect.bottom - rect.top) / rows;
    this.origin = [anchorAt.x + rect.left, anchorAt.y + rect.top];
    this.size = [rect.right - rect.left, rect.bottom - rect.top];
    const indices: number[] = [];
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const x = this.origin[0] + i * w;
        const y = this.origin[1] + j * h;
        // Every cell is drawn (the picture stays whole); only those that touch the zone can break.
        const touches = [0.15, 0.5, 0.85].some((fx) =>
          [0.15, 0.5, 0.85].some((fy) =>
            insidePolygon(
              hit as [number, number][],
              x + w * fx - anchorAt.x,
              y + h * fy - anchorAt.y,
            ),
          ),
        );
        const at = this.verts.length / 4;
        const u0 = i / cols;
        const u1 = (i + 1) / cols;
        const v0 = j / rows;
        const v1 = (j + 1) / rows;
        this.verts.push(x, y, u0, v0, x + w, y, u1, v0, x, y + h, u0, v1, x + w, y + h, u1, v1);
        indices.push(at, at + 1, at + 2, 0, at + 1, at + 3, at + 2, 0);
        this.tiles.push({ x, y, w, h, state: touches ? 'whole' : 'inert', crackedAt: 0 });
      }
    }
    this.total = this.tiles.filter((t) => t.state === 'whole').length;
    const texture = strip.rt.texture;
    this.mesh = new Phaser.GameObjects.Mesh2D(scene, 0, 0, texture, this.verts, indices, true);
    this.mesh.renderAsTriangles = true;
    // The most the zone can ever throw: every tile in pieces.
    const per = Math.min(8, Math.max(3, shards));
    const soup = Array.from({ length: this.total * per }, (_, k) => [
      k * 3,
      k * 3 + 1,
      k * 3 + 2,
      0,
    ]);
    this.shardMesh = new Phaser.GameObjects.Mesh2D(
      scene,
      0,
      0,
      texture,
      new Array<number>(this.total * per * 3 * 4).fill(0),
      soup.flat(),
      true,
    );
    this.shardMesh.renderAsTriangles = true;
    this.cracks = new Phaser.GameObjects.Graphics(scene);
    this.dust = new Phaser.GameObjects.Graphics(scene);
    this.root = scene.add.container(0, 0);
    this.root.add([this.mesh, this.cracks, this.shardMesh, this.dust]);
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
      if (Math.hypot(x - (tile.x + tile.w / 2), y - (tile.y + tile.h / 2)) > radius + tile.w / 2)
        continue;
      tile.state = 'cracked';
      tile.crackedAt = this.scene.time.now;
      touched = true;
    }
    return touched;
  }

  /** Whether any tile of the zone lies within `radius` of the point (to tell which zone a finger is on). */
  near(x: number, y: number, radius: number): boolean {
    return this.tiles.some(
      (t) =>
        t.state === 'whole' &&
        Math.hypot(x - (t.x + t.w / 2), y - (t.y + t.h / 2)) <= radius + t.w / 2,
    );
  }

  /** The strip's render texture, which the zone was made from: the caller destroys it with the zone. */
  get texture(): Phaser.GameObjects.RenderTexture {
    return this.strip.rt;
  }

  destroy(): void {
    this.scene.events.off(Phaser.Scenes.Events.UPDATE, this.onUpdate, this);
    this.gone = true;
    this.root.destroy();
  }

  // --- motion ---

  private onUpdate(time: number, delta: number): void {
    if (this.gone) return;
    const dt = Math.min(0.05, delta / 1000);
    this.cracks.clear();
    this.cracks.lineStyle(1, 0x2f2a3a, 0.9);
    this.tiles.forEach((tile, index) => {
      if (tile.state !== 'cracked') return;
      const age = time - tile.crackedAt;
      if (age > CRACK_MS) return this.shatter(index, time);
      if (age < 0) return;
      const cx = tile.x + tile.w / 2;
      const cy = tile.y + tile.h / 2;
      this.cracks.lineBetween(cx - tile.w * 0.4, cy - tile.h * 0.3, cx, cy);
      this.cracks.lineBetween(cx, cy, cx + tile.w * 0.35, cy + tile.h * 0.4);
      this.cracks.lineBetween(cx, cy, cx + tile.w * 0.1, cy - tile.h * 0.45);
    });
    this.mesh.vertices = this.verts;
    this.stepShards(time, dt);
    this.stepDust(time, dt);
    if (this.finishing && !this.finished && this.settled(time)) {
      this.finished = true;
      this.gone = true;
      this.events.onGone();
    }
  }

  /** Everything has broken and the last shard and puff have gone. */
  private settled(time: number): boolean {
    return (
      this.tiles.every((t) => t.state === 'gone' || t.state === 'inert') &&
      this.shards.every((s) => time - s.born > SHARD_LIFE_MS) &&
      this.puffs.length === 0
    );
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
    const cx = tile.x + tile.w / 2;
    const cy = tile.y + tile.h / 2;
    const per = Math.min(8, Math.max(3, this.feel().shards));
    for (let k = 0; k < per; k++) {
      const a = RING[k % 8] as readonly [number, number];
      const b = RING[(k + 1) % 8] as readonly [number, number];
      this.shards.push({
        x: cx,
        y: cy,
        vx: ((a[0] + b[0]) / 2) * 60 + Phaser.Math.Between(-20, 20),
        vy: ((a[1] + b[1]) / 2) * 40 - 60 - Phaser.Math.Between(0, 40),
        spin: Phaser.Math.FloatBetween(-6, 6),
        angle: 0,
        born: time,
        from: [cx, cy],
        local: [
          0,
          0,
          a[0] * tile.w * 0.5,
          a[1] * tile.h * 0.5,
          b[0] * tile.w * 0.5,
          b[1] * tile.h * 0.5,
        ],
      });
    }
    for (let d = 0; d < 5; d++) {
      this.puffs.push({
        x: cx,
        y: cy,
        r: Phaser.Math.Between(2, 4),
        born: time,
        vx: Phaser.Math.Between(-25, 25),
        vy: Phaser.Math.Between(-30, -5),
      });
    }
    this.events.onBreak?.(cx, cy);
    this.events.onShare(this.share);
    if (!this.finishing && this.broken >= this.total * this.feel().threshold) this.finish(time);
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

  private stepShards(time: number, dt: number): void {
    const verts = this.shardMesh.vertices;
    verts.fill(0);
    this.shards.forEach((s, n) => {
      const age = (time - s.born) / SHARD_LIFE_MS;
      s.vy += SHARD_GRAVITY * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.angle += s.spin * dt;
      const k = Math.max(0, 1 - age);
      const cos = Math.cos(s.angle) * k;
      const sin = Math.sin(s.angle) * k;
      const base = n * 12;
      for (let c = 0; c < 3; c++) {
        const lx = s.local[c * 2] as number;
        const ly = s.local[c * 2 + 1] as number;
        verts[base + c * 4] = s.x + lx * cos - ly * sin;
        verts[base + c * 4 + 1] = s.y + lx * sin + ly * cos;
        // The point of the picture this corner was cut from.
        verts[base + c * 4 + 2] = (s.from[0] + lx - this.origin[0]) / this.size[0];
        verts[base + c * 4 + 3] = (s.from[1] + ly - this.origin[1]) / this.size[1];
      }
    });
    this.shardMesh.vertices = verts;
    this.shards = this.shards.filter((s) => time - s.born < SHARD_LIFE_MS);
  }

  private stepDust(time: number, dt: number): void {
    this.dust.clear();
    this.puffs = this.puffs.filter((p) => time - p.born < PUFF_MS);
    for (const p of this.puffs) {
      const age = (time - p.born) / PUFF_MS;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      this.dust.fillStyle(0xe8dfcf, 0.4 * (1 - age));
      this.dust.fillCircle(p.x, p.y, p.r * (1 + age));
    }
  }
}
