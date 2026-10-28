import Phaser from 'phaser';
import type { Point } from '../domain/erase-grid';
import type { TaskView } from '../application/room-view';
import { StripPeel } from '../domain/strip-peel';
import { atlasTextureKey, type ArtManifest } from '../presentation/art-manifest';
import { queueAtlas } from '../presentation/asset-loader';
import { buildItem } from '../presentation/assemble';
import { planBare, planDirt, type DirtItem } from '../presentation/dirt-plan';
import { EraseStrip } from '../presentation/erase-strip';
import { BASE_HEIGHT, BASE_WIDTH } from '../presentation/layout';
import type { CurlSpec, Vec } from '../presentation/peel-curl';
import { FeelSettings } from '../application/feel';
import { loadFeelDefaults } from '../content';
import { CleanFx } from '../presentation/clean-fx';
import { PeelSheet } from '../presentation/peel-sheet';

/**
 * Spike Ф10.6.4: how heavy is it to deform a strip of wallpaper under the finger (a Mesh2D grid
 * over the strip's render texture), to lift boards one after another, and to break tiles into
 * shards, in Phaser 4.2.1 on a phone. Throwaway: nothing here ships.
 */
export type PeelMode = 'wall-R' | 'wall-L' | 'floor' | 'tiles' | 'tiles-floor';

export interface PeelSpikeParams {
  manifest: ArtManifest;
  root: URL;
  room: string;
  zoom: 1 | 2;
}

export interface PeelTuning {
  radius: number;
  threshold: number;
  cols: number;
  rows: number;
  triangles: boolean;
  /** Side of one tile, base px (the art's wall tiles are 13 px). */
  tileSize: number;
  shardsPerTile: number;
}

const TASKS: Record<PeelMode, string> = {
  'wall-R': 'wallpaper:R',
  'wall-L': 'wallpaper:L',
  floor: 'floor:main',
  tiles: 'wallpaper:L',
  'tiles-floor': 'floor:main',
};

const task = (id: string): TaskView => ({
  id,
  kind: id.startsWith('floor') ? 'floor' : 'wallpaper',
  u: 0,
  v: 0,
  done: false,
  progress: 0,
  completeAt: 1,
});

interface Shard {
  x: number;
  y: number;
  vx: number;
  vy: number;
  spin: number;
  angle: number;
  born: number;
  /** Where on the zone's texture the tile it came from was centred, base px (scene coordinates). */
  from: [number, number];
  /** Corners against the shard's centre. */
  local: [number, number, number, number, number, number];
}

interface TileZone {
  item: DirtItem;
  strip: EraseStrip;
  tiles: Tile[];
  verts: number[];
  mesh: Phaser.GameObjects.Mesh2D;
  shardMesh: Phaser.GameObjects.Mesh2D;
  shards: Shard[];
  broken: number;
  /** Tiles that can break; the zone is done when `threshold` of them have. */
  total: number;
  origin: Vec;
  size: { w: number; h: number };
  done: boolean;
}

interface Tile {
  x: number;
  y: number;
  w: number;
  h: number;
  /** `inert`: only the transparent corner of the box, nothing to break. */
  state: 'whole' | 'cracked' | 'gone' | 'inert';
  crackedAt: number;
}

export class PeelSpikeScene extends Phaser.Scene {
  mode: PeelMode = 'wall-R';
  tuning: PeelTuning = {
    radius: 16,
    threshold: 0.85,
    cols: 28,
    rows: 4,
    triangles: true,
    tileSize: 13,
    shardsPerTile: 8,
  };

  private strips: { item: DirtItem; strip: EraseStrip }[] = [];
  private peel = new StripPeel(4, 0.85);
  private underlay: Phaser.GameObjects.Container | null = null;
  private marker: Phaser.GameObjects.Graphics | null = null;
  private dust: Phaser.GameObjects.Graphics | null = null;
  private puffs: { x: number; y: number; r: number; born: number; vx: number; vy: number }[] = [];
  private pulling = false;
  private tileZones: TileZone[] = [];
  private cracks: Phaser.GameObjects.Graphics | null = null;
  private status = '';

  constructor(private readonly params: PeelSpikeParams) {
    super('peel-spike');
  }

  preload(): void {
    const { manifest, root, room } = this.params;
    for (const atlas of manifest.atlases.filter((a) => a.room === room && a.zones.length === 0)) {
      queueAtlas(this.load, atlas, root);
    }
  }

  create(): void {
    const cam = this.cameras.main;
    cam.setZoom(this.params.zoom);
    cam.centerOn(BASE_WIDTH / 2, BASE_HEIGHT / 2 - 40);
    cam.setBackgroundColor(0x6fa86a);
    this.dust = this.add.graphics().setDepth(50);
    this.marker = this.add.graphics().setDepth(40);
    this.cracks = this.add.graphics().setDepth(30);
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => this.down(p));
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => this.move(p));
    this.input.on('pointerup', () => this.up());
    this.reset();
  }

  /** Builds the room's bare walls and floor and the strips of the current mode again. */
  reset(): void {
    this.clear();
    const { manifest, room } = this.params;
    const taskId = TASKS[this.mode];
    const tasks = [task(taskId)];
    const bare = planBare(manifest, room, [
      task('wallpaper:L'),
      task('wallpaper:R'),
      task('floor:main'),
    ]);
    this.underlay = this.add.container(0, 0).setDepth(0);
    for (const plan of bare) this.underlay.add(buildItem(this, plan).container);
    const items = planDirt(manifest, room, tasks, false);
    this.peel = new StripPeel(items.length, this.tuning.threshold);
    for (const item of items) {
      if (!item.peel) continue;
      const peel = item.peel;
      const strip = new EraseStrip(this, {
        id: `${item.taskId}#${peel.index}`,
        anchorAt: peel.anchorAt,
        rect: peel.rect,
        hit: peel.hit,
        layers: peel.layers.map((l) => ({
          atlasKey: atlasTextureKey(l.atlas),
          frame: l.frame,
          left: l.left,
          top: l.top,
        })),
        textureScale: peel.layers[0]?.textureScale ?? 1,
      });
      strip.rt.setDepth(10 + (this.mode === 'floor' ? 0 : 1));
      this.strips.push({ item, strip });
    }
    if (this.mode === 'tiles' || this.mode === 'tiles-floor') this.beginTiles();
    this.drawMarker();
  }

  private clear(): void {
    for (const s of this.strips) s.strip.rt.destroy();
    this.strips = [];
    this.sheet?.destroy();
    this.sheet = null;
    for (const zone of this.tileZones) {
      zone.mesh.destroy();
      zone.shardMesh.destroy();
    }
    this.tileZones = [];
    this.underlay?.destroy();
    this.underlay = null;
    this.puffs = [];
    this.pulling = false;
    this.cracks?.clear();
    this.marker?.clear();
  }

  setMode(mode: PeelMode): void {
    this.mode = mode;
    this.reset();
  }

  // --- the folded corner of the current strip ---

  private current(): { item: DirtItem; strip: EraseStrip } | null {
    const index = this.peel.current;
    return index === null ? null : (this.strips.find((s) => s.item.peel?.index === index) ?? null);
  }

  private geometry(entry: { item: DirtItem; strip: EraseStrip }): {
    spec: CurlSpec;
    length: number;
  } {
    const peel = entry.item.peel!;
    const origin: Vec = {
      x: peel.corner[0] + peel.anchorAt.x,
      y: peel.corner[1] + peel.anchorAt.y,
    };
    const dir: Vec = { x: peel.dir[0], y: peel.dir[1] };
    return { spec: { dir, origin, radius: this.curlRadius() }, length: peel.length };
  }

  private curlRadius(): number {
    return 9;
  }

  /**
   * What tells the player what to do: the current strip is lit and breathes, chevrons run along it
   * the way the finger goes, and a wallpaper strip has its corner folded back, to take hold of.
   */
  private drawMarker(time = this.time.now): void {
    const g = this.marker;
    if (!g) return;
    g.clear();
    if (this.mode === 'tiles' || this.mode === 'tiles-floor') {
      // Free breaking: every zone that is left is lit, none has an order or a direction.
      const pulse = 0.4 + 0.3 * Math.sin(time / 260);
      for (const zone of this.tileZones) {
        const peel = zone.item.peel;
        if (zone.done || !peel) continue;
        g.lineStyle(2, 0xffe27a, pulse);
        g.fillStyle(0xffe27a, 0.05 + 0.04 * Math.sin(time / 260));
        g.beginPath();
        peel.hit.forEach((q, i) => {
          const x = q[0] + peel.anchorAt.x;
          const y = q[1] + peel.anchorAt.y;
          if (i === 0) g.moveTo(x, y);
          else g.lineTo(x, y);
        });
        g.closePath();
        g.fillPath();
        g.strokePath();
      }
      return;
    }
    const entry = this.current();
    const peel = entry?.item.peel;
    if (!entry || !peel || this.pulling) return;
    const { spec, length } = this.geometry(entry);
    const { origin, dir } = spec;
    const across = { x: -dir.y, y: dir.x };
    const pulse = 0.55 + 0.35 * Math.sin(time / 260);
    g.fillStyle(0xffe27a, 0.1 + 0.08 * Math.sin(time / 260));
    g.lineStyle(2, 0xffe27a, pulse);
    g.beginPath();
    peel.hit.forEach((p, i) => {
      const x = p[0] + peel.anchorAt.x;
      const y = p[1] + peel.anchorAt.y;
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    });
    g.closePath();
    g.fillPath();
    g.strokePath();
    // Chevrons run from the corner along the strip: three of them, fading out towards the end.
    const middle = {
      x: peel.hit.reduce((sum, p) => sum + p[0], 0) / peel.hit.length + peel.anchorAt.x,
      y: peel.hit.reduce((sum, p) => sum + p[1], 0) / peel.hit.length + peel.anchorAt.y,
    };
    const lane = (middle.x - origin.x) * across.x + (middle.y - origin.y) * across.y;
    const travel = Math.min(length * 0.7, 90);
    for (let k = 0; k < 3; k++) {
      const t = ((time / 900 + k / 3) % 1) * travel;
      const cx = origin.x + across.x * lane + dir.x * (t + 8);
      const cy = origin.y + across.y * lane + dir.y * (t + 8);
      g.lineStyle(3, 0xffffff, 0.9 * (1 - t / travel));
      g.beginPath();
      g.moveTo(cx - across.x * 7 - dir.x * 5, cy - across.y * 7 - dir.y * 5);
      g.lineTo(cx, cy);
      g.lineTo(cx + across.x * 7 - dir.x * 5, cy + across.y * 7 - dir.y * 5);
      g.strokePath();
    }
    // The folded corner: a small triangle turned back over the strip.
    g.fillStyle(0xf3ecdc, 1);
    g.lineStyle(1, 0x7a6a50, 1);
    const toward = lane >= 0 ? 1 : -1;
    g.fillTriangle(
      origin.x,
      origin.y,
      origin.x + dir.x * 14,
      origin.y + dir.y * 14,
      origin.x + across.x * 14 * toward + dir.x * 4,
      origin.y + across.y * 14 * toward + dir.y * 4,
    );
    g.fillStyle(0x000000, 0.18);
    g.fillCircle(origin.x + dir.x * 5, origin.y + dir.y * 5 + 2, 3);
  }

  // --- input ---

  private down(p: Phaser.Input.Pointer): void {
    if (this.mode === 'tiles' || this.mode === 'tiles-floor') {
      this.breakAt(p.worldX, p.worldY);
      this.pulling = true;
      return;
    }
    const entry = this.current();
    const peel = entry?.item.peel;
    if (!entry || !peel || this.sheet) return;
    const { spec } = this.geometry(entry);
    if (Math.hypot(p.worldX - spec.origin.x, p.worldY - spec.origin.y) > 34) return;
    this.pulling = true;
    const index = peel.index;
    const sheet = new PeelSheet(
      this,
      {
        index: peel.index,
        rt: entry.strip.rt,
        anchorAt: peel.anchorAt,
        rect: peel.rect,
        hit: peel.hit,
        dir: peel.dir,
        corner: peel.corner,
        length: peel.length,
        surface: peel.surface,
        shear: peel.shear,
      },
      () => ({ ...this.sheetFeel, threshold: this.tuning.threshold }),
      {
        onShare: (share) => {
          this.status = `оторвано ${(share * 100).toFixed(0)}%`;
        },
        onDetach: () => {
          this.peel.report(index, 1);
          this.pulling = false;
          this.burst(sheet.cornerAt, peel.dir, peel.length);
        },
        onGone: () => {
          entry.strip.rt.destroy();
          this.strips = this.strips.filter((s) => s !== entry);
          sheet.destroy();
          this.sheet = null;
          this.drawMarker();
        },
        onBack: () => {
          entry.strip.rt.setVisible(true);
          sheet.destroy();
          this.sheet = null;
          this.drawMarker();
        },
      },
      this.fx(),
    );
    this.sheet = sheet;
    entry.strip.rt.setVisible(false);
    this.sheetFrom = { x: spec.origin.x, y: spec.origin.y, dir: peel.dir };
    this.marker?.clear();
  }

  private move(p: Phaser.Input.Pointer): void {
    if (!this.pulling) return;
    if (this.mode === 'tiles' || this.mode === 'tiles-floor')
      return this.breakAt(p.worldX, p.worldY);
    const from = this.sheetFrom;
    if (!this.sheet || !from) return;
    this.sheet.pullTo((p.worldX - from.x) * from.dir[0] + (p.worldY - from.y) * from.dir[1]);
  }

  private up(): void {
    this.pulling = false;
    this.sheet?.letGo();
  }

  /** The sheet's tuning: the sliders of the spike. */
  sheetFeel = { followHz: 7, curlRadius: 9, lift: 0.7, fallMs: 850, fallGravity: 2300 };
  private sheet: PeelSheet | null = null;
  private effects: CleanFx | null = null;

  /** The drawn effects, made once; the spike loads only its room's atlas, so they draw nothing here. */
  private fx(): CleanFx {
    this.effects ??= new CleanFx(this, this.params.manifest, new FeelSettings(loadFeelDefaults()));
    return this.effects;
  }
  private sheetFrom: { x: number; y: number; dir: Point } | null = null;

  // --- tiles: free breaking under the finger, in zones that finish by themselves ---

  /** Every strip is a zone of tiles; the finger may go anywhere, a zone at the threshold falls apart whole. */
  private beginTiles(): void {
    for (const { item, strip } of this.strips) this.tileZones.push(this.makeZone(item, strip));
  }

  private makeZone(item: DirtItem, strip: EraseStrip): TileZone {
    const peel = item.peel!;
    const { rect, anchorAt } = peel;
    const cols = Math.max(1, Math.round((rect.right - rect.left) / this.tuning.tileSize));
    const rows = Math.max(1, Math.round((rect.bottom - rect.top) / this.tuning.tileSize));
    const w = (rect.right - rect.left) / cols;
    const h = (rect.bottom - rect.top) / rows;
    const verts: number[] = [];
    const indices: number[] = [];
    const tiles: Tile[] = [];
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const x = anchorAt.x + rect.left + i * w;
        const y = anchorAt.y + rect.top + j * h;
        // Every cell is drawn (the picture must stay whole); only those that touch the zone can break.
        const touches = [0.15, 0.5, 0.85].some((fx) =>
          [0.15, 0.5, 0.85].some((fy) =>
            inside(peel.hit, [x + w * fx - anchorAt.x, y + h * fy - anchorAt.y]),
          ),
        );
        const at = verts.length / 4;
        const u0 = i / cols;
        const u1 = (i + 1) / cols;
        const v0 = j / rows;
        const v1 = (j + 1) / rows;
        verts.push(x, y, u0, v0, x + w, y, u1, v0, x, y + h, u0, v1, x + w, y + h, u1, v1);
        indices.push(at, at + 1, at + 2, 0, at + 1, at + 3, at + 2, 0);
        tiles.push({ x, y, w, h, state: touches ? 'whole' : 'inert', crackedAt: 0 });
      }
    }
    const mesh = this.add.mesh2d(0, 0, strip.rt.texture, verts, indices, true);
    mesh.renderAsTriangles = this.tuning.triangles;
    mesh.setDepth(12);
    strip.rt.setVisible(false);
    // Shards: a triangle soup, the most the zone can ever hold.
    const per = Math.min(this.tuning.shardsPerTile, 8);
    const shardIndices = Array.from({ length: tiles.length * per }, (_, k) => [
      k * 3,
      k * 3 + 1,
      k * 3 + 2,
      0,
    ]).flat();
    const shardMesh = this.add.mesh2d(
      0,
      0,
      strip.rt.texture,
      new Array<number>(tiles.length * per * 3 * 4).fill(0),
      shardIndices,
      true,
    );
    shardMesh.renderAsTriangles = true;
    shardMesh.setDepth(14);
    return {
      item,
      strip,
      tiles,
      verts,
      mesh,
      shardMesh,
      shards: [],
      broken: 0,
      total: tiles.filter((t) => t.state === 'whole').length,
      origin: { x: anchorAt.x + rect.left, y: anchorAt.y + rect.top },
      size: { w: rect.right - rect.left, h: rect.bottom - rect.top },
      done: false,
    };
  }

  private breakAt(x: number, y: number): void {
    for (const zone of this.tileZones) {
      if (zone.done) continue;
      for (const tile of zone.tiles) {
        if (tile.state !== 'whole') continue;
        if (
          Math.hypot(x - (tile.x + tile.w / 2), y - (tile.y + tile.h / 2)) <=
          this.tuning.radius + tile.w / 2
        ) {
          tile.state = 'cracked';
          tile.crackedAt = this.time.now;
        }
      }
    }
  }

  private shatter(zone: TileZone, index: number): void {
    const tile = zone.tiles[index] as Tile;
    tile.state = 'gone';
    zone.broken++;
    const o = index * 16;
    for (let k = 0; k < 16; k += 4) {
      zone.verts[o + k] = 0;
      zone.verts[o + k + 1] = 0;
    }
    const cx = tile.x + tile.w / 2;
    const cy = tile.y + tile.h / 2;
    const ring: [number, number][] = [
      [-1, -1],
      [0, -1],
      [1, -1],
      [1, 0],
      [1, 1],
      [0, 1],
      [-1, 1],
      [-1, 0],
    ];
    const per = Math.min(this.tuning.shardsPerTile, 8);
    for (let k = 0; k < per; k++) {
      const a = ring[k] as [number, number];
      const b = ring[(k + 1) % 8] as [number, number];
      zone.shards.push({
        x: cx,
        y: cy,
        vx: ((a[0] + b[0]) / 2) * 60 + Phaser.Math.Between(-20, 20),
        vy: ((a[1] + b[1]) / 2) * 40 - 60 - Phaser.Math.Between(0, 40),
        spin: Phaser.Math.FloatBetween(-6, 6),
        angle: 0,
        born: this.time.now,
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
    for (let d = 0; d < 6; d++) {
      this.puffs.push({
        x: cx,
        y: cy,
        r: Phaser.Math.Between(2, 4),
        born: this.time.now,
        vx: Phaser.Math.Between(-25, 25),
        vy: Phaser.Math.Between(-30, -5),
      });
    }
    if (!zone.done && zone.broken >= zone.total * this.tuning.threshold) {
      this.finishZone(zone);
    }
  }

  /** The zone reached the threshold: what is left of it goes at once, a beat after one another. */
  private finishZone(zone: TileZone): void {
    zone.done = true;
    for (const tile of zone.tiles) {
      if (tile.state !== 'whole') continue;
      tile.state = 'cracked';
      tile.crackedAt = this.time.now - 170 + Phaser.Math.Between(0, 260);
    }
    this.time.delayedCall(1200, () => {
      zone.strip.rt.destroy();
      this.strips = this.strips.filter((s) => s.strip !== zone.strip);
      zone.mesh.destroy();
      zone.shardMesh.destroy();
      this.tileZones = this.tileZones.filter((z) => z !== zone);
    });
  }

  // --- effects ---

  private burst(at: Vec, dir: Point, length: number): void {
    for (let i = 0; i < 14; i++) {
      const t = Math.random() * length;
      this.puffs.push({
        x: at.x + dir[0] * t,
        y: at.y + dir[1] * t,
        r: Phaser.Math.Between(2, 5),
        born: this.time.now,
        vx: Phaser.Math.Between(-30, 30),
        vy: Phaser.Math.Between(-35, 5),
      });
    }
  }

  override update(time: number, delta: number): void {
    const dt = delta / 1000;
    this.drawMarker(time);
    // Tiles: cracked ones fall apart after a beat; the cracks are lines across the tile.
    const g = this.cracks;
    g?.clear();
    g?.lineStyle(1, 0x2f2a3a, 0.9);
    for (const zone of this.tileZones) {
      zone.tiles.forEach((tile, index) => {
        if (tile.state !== 'cracked') return;
        const age = time - tile.crackedAt;
        if (age > 170) return this.shatter(zone, index);
        if (age < 0) return;
        const cx = tile.x + tile.w / 2;
        const cy = tile.y + tile.h / 2;
        g?.lineBetween(cx - tile.w * 0.4, cy - tile.h * 0.3, cx, cy);
        g?.lineBetween(cx, cy, cx + tile.w * 0.35, cy + tile.h * 0.4);
        g?.lineBetween(cx, cy, cx + tile.w * 0.1, cy - tile.h * 0.45);
      });
      zone.mesh.vertices = zone.verts;
      this.stepShards(zone, time, dt);
    }
    const left = this.tileZones.filter((z) => !z.done).length;
    if (this.tileZones.length) this.status = `зон осталось: ${left}/${this.tileZones.length}`;
    this.stepPuffs(time, dt);
  }

  private stepShards(zone: TileZone, time: number, dt: number): void {
    const verts = zone.shardMesh.vertices;
    verts.fill(0);
    zone.shards.forEach((s, n) => {
      const age = (time - s.born) / 1000;
      s.vy += 380 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.angle += s.spin * dt;
      const k = Math.max(0, 1 - age / 0.75);
      const cos = Math.cos(s.angle) * k;
      const sin = Math.sin(s.angle) * k;
      const base = n * 12;
      for (let c = 0; c < 3; c++) {
        const lx = s.local[c * 2] as number;
        const ly = s.local[c * 2 + 1] as number;
        verts[base + c * 4] = s.x + lx * cos - ly * sin;
        verts[base + c * 4 + 1] = s.y + lx * sin + ly * cos;
        // The texture coordinates of the point of the tile this corner was cut from.
        verts[base + c * 4 + 2] = (s.from[0] + lx - zone.origin.x) / zone.size.w;
        verts[base + c * 4 + 3] = (s.from[1] + ly - zone.origin.y) / zone.size.h;
      }
    });
    zone.shardMesh.vertices = verts;
    if (zone.shards.length && time - (zone.shards[0] as Shard).born > 1500) {
      const live = zone.shards.findIndex((s) => time - s.born < 1500);
      zone.shards.splice(0, live === -1 ? zone.shards.length : live);
    }
  }

  private stepPuffs(time: number, dt: number): void {
    const g = this.dust;
    if (!g) return;
    g.clear();
    this.puffs = this.puffs.filter((p) => time - p.born < 650);
    for (const p of this.puffs) {
      const age = (time - p.born) / 650;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      g.fillStyle(0xe8dfcf, 0.4 * (1 - age));
      g.fillCircle(p.x, p.y, p.r * (1 + age));
    }
  }

  stats(): { fps: number; status: string; shards: number; mode: PeelMode } {
    return {
      fps: this.game.loop.actualFps,
      status: this.status,
      shards: this.tileZones.reduce((sum, z) => sum + z.shards.length, 0),
      mode: this.mode,
    };
  }
}

function inside(polygon: readonly Point[], p: Point): boolean {
  let result = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i] as Point;
    const b = polygon[j] as Point;
    if (
      a[1] > p[1] !== b[1] > p[1] &&
      p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]
    ) {
      result = !result;
    }
  }
  return result;
}
