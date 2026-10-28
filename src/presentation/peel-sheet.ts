import Phaser from 'phaser';
import type { Point } from '../domain/erase-grid';
import { mulberry32 } from '../domain/rng';
import type { CleanFx } from './clean-fx';
import type { PlaneStamps, Stamp } from './plane-stamps';
import { applyMatrix, lumpSpots, surfaceMatrix, type Surface } from './clean-fx-math';
import type { ScreenPoint } from './iso';
import { alongOf, curlPoint, tornShare, type CurlSpec } from './peel-curl';
import type { Box } from './peel-geometry';
import { fallAt, rollRadius, stepSpring, type FallSpec, type Spring } from './peel-motion';

/** What a strip of wallpaper or floor gives the sheet: its picture and where it lies, from `PeelStripPlan`. */
export interface SheetStrip {
  /** Which strip of its surface this is: it decides where the plaster lumps lie. */
  readonly index: number;
  /** The strip's render texture: the sheet is this picture on a grid of vertices. */
  readonly rt: Phaser.GameObjects.RenderTexture;
  readonly anchorAt: ScreenPoint;
  readonly rect: Box;
  readonly hit: readonly Point[];
  readonly dir: Point;
  readonly corner: Point;
  readonly length: number;
  /** The surface the strip lies on, and the slope of the fold lines on it (see `PeelCut`). */
  readonly surface: Surface;
  readonly shear: number;
}

/** Numbers read each frame, so the sliders of the dev panel act at once (rule 13). */
export interface SheetFeel {
  /** How tightly the sheet follows the finger, Hz. */
  readonly followHz: number;
  /** Radius of the roll at the start, base px. */
  readonly curlRadius: number;
  /** How high a torn part rises off the wall, screen px per unit of lift: the depth of the sheet. */
  readonly lift: number;
  /** Share of the strip that has to be torn off for the rest to go by itself. */
  readonly threshold: number;
  readonly fallMs: number;
  readonly fallGravity: number;
}

export interface SheetEvents {
  /** The torn share changed, 0..1 (the smoothed one, not the finger's). */
  readonly onShare: (share: number) => void;
  /** Torn far enough: the sheet lets go of the wall and flies off; the strip is done. */
  readonly onDetach: () => void;
  /** The flight is over: nothing of the sheet is seen any more. */
  readonly onGone: () => void;
  /** The finger let go early and the sheet is back on the wall. */
  readonly onBack: () => void;
}

type Phase = 'held' | 'back' | 'flying' | 'dead';

/** Across the strip the grid has a vertex about this often, along it much more often: that is where it bends. */
const ALONG_STEP = 4;
const ACROSS_STEP = 14;
const MAX_ALONG = 64;
/** The sheet is wider the higher it is: it is nearer to the eye. */
const PERSPECTIVE = 0.012;
/** How far the fold travels between the scraps, puffs and glints it sheds, px (STYLE §16.4). */
const SCRAP_EVERY = 16;
const PLASTER_EVERY = 22;
const PUFF_EVERY = 36;
const GLINT_EVERY = 42;
/** The most pieces the fold sheds in one frame, so that a fast finger does not make a cloud. */
const SHED_PER_FRAME = 3;
/** The pieces of backing are 40 x 46 px (STYLE §16.3); lumps of plaster lie on it. */
const BACKING_H = 46;
const LUMPS = 3;
/** The white edges of the sheets next to the strip, every so often down its side. */
const EDGES = 4;
const BACK_TINT = 0xd8cdb6;
const SHADE_KEY = 'peel-shade';
const SHADE_PX = 64;

/**
 * Light and shade across the roll, as a 1 x 64 picture the shade mesh is mapped over by how far
 * round the roll a point has turned: a dark crease where the sheet leaves the wall, a bright ridge
 * at the top of the roll, a soft darkening on the way back down.
 */
function ensureShadeTexture(scene: Phaser.Scene): void {
  if (scene.textures.exists(SHADE_KEY)) return;
  const texture = scene.textures.createCanvas(SHADE_KEY, 4, SHADE_PX);
  if (!texture) return;
  const ctx = texture.getContext();
  const gradient = ctx.createLinearGradient(0, 0, 0, SHADE_PX);
  gradient.addColorStop(0, 'rgba(0,0,0,0)');
  gradient.addColorStop(0.1, 'rgba(0,0,0,0.32)');
  gradient.addColorStop(0.35, 'rgba(255,255,255,0.4)');
  gradient.addColorStop(0.6, 'rgba(255,255,255,0)');
  gradient.addColorStop(0.82, 'rgba(0,0,0,0.2)');
  gradient.addColorStop(1, 'rgba(0,0,0,0.34)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 4, SHADE_PX);
  texture.refresh();
}

/**
 * A strip of wallpaper (or a row of boards) in the hands of the player (Ф10.6.4). The strip's
 * picture is laid over a grid of vertices and bent with `curlPoint`: the finger takes the corner and
 * pulls along the strip, the sheet rolls off the wall behind it. It has depth: the torn part rises
 * and widens, shows its back and has light on the roll. Below it lies the backing of the wall
 * (glue, plaster, the white edges of the neighbouring sheets: pictures laid on the plane of the
 * wall) and the fold sheds scraps, plaster, puffs and glints. Torn far enough it lets go by itself
 * and flies away down the room, fading as it falls. All of this is three meshes and a plane in
 * one container; the scene builds the container into the room in place of the strip's render
 * texture (`root`).
 */
export class PeelSheet {
  readonly root: Phaser.GameObjects.Container;
  private phase: Phase = 'held';
  private readonly spring: Spring = { position: 0, velocity: 0 };
  private target = 0;
  private line = 0;
  private flat: number[] = [];
  /** The vertices as the curl left them, for the flight to move as one piece. */
  private curled: number[] = [];
  private shadeVerts: number[] = [];
  private verts: number[] = [];
  private readonly cells: number[] = [];
  private readonly origin: ScreenPoint;
  private readonly across: Point;
  private readonly sMin: number;
  private readonly tMin: number;
  /** Across the strip, where its middle is: the sheet widens about it. */
  private readonly middle: number;
  private readonly front: Phaser.GameObjects.Mesh2D;
  private readonly back: Phaser.GameObjects.Mesh2D;
  private readonly shade: Phaser.GameObjects.Mesh2D;
  /** The wall under the sheet: backing, lumps of plaster and edges, laid on the plane of the wall. */
  private readonly backing: PlaneStamps;
  private readonly edges: { readonly stamp: Stamp; readonly at: number }[] = [];
  /** Where the fold was when each kind of shed piece was last made, px. */
  private shed = { scrap: 0, plaster: 0, puff: 0, glint: 0 };
  private fall: { spec: FallSpec; started: number; centre: Point } | null = null;
  private clock = 0;
  private lastShare = 0;
  private pullSpeed = 0;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly strip: SheetStrip,
    private readonly feel: () => SheetFeel,
    private readonly events: SheetEvents,
    private readonly fx: CleanFx,
  ) {
    const { anchorAt, corner, dir, hit, rect } = strip;
    this.origin = { x: anchorAt.x + corner[0], y: anchorAt.y + corner[1] };
    this.across = [-dir[1], dir[0]];
    const along = hit.map((p) => (p[0] - corner[0]) * dir[0] + (p[1] - corner[1]) * dir[1]);
    const side = hit.map(
      (p) => (p[0] - corner[0]) * this.across[0] + (p[1] - corner[1]) * this.across[1],
    );
    this.sMin = Math.min(...along) - 1;
    this.tMin = Math.min(...side) - 1;
    const sMax = Math.max(...along) + 1;
    const tMax = Math.max(...side) + 1;
    this.middle = (this.tMin + tMax) / 2;
    const nS = Math.min(MAX_ALONG, Math.max(2, Math.ceil((sMax - this.sMin) / ALONG_STEP)));
    const nT = Math.max(1, Math.ceil((tMax - this.tMin) / ACROSS_STEP));
    const left = anchorAt.x + rect.left;
    const top = anchorAt.y + rect.top;
    const w = rect.right - rect.left;
    const h = rect.bottom - rect.top;
    for (let j = 0; j <= nS; j++) {
      for (let i = 0; i <= nT; i++) {
        const s = this.sMin + ((sMax - this.sMin) * j) / nS;
        const t = this.tMin + ((tMax - this.tMin) * i) / nT;
        const x = this.origin.x + dir[0] * s + this.across[0] * t;
        const y = this.origin.y + dir[1] * s + this.across[1] * t;
        const u = Phaser.Math.Clamp((x - left) / w, 0, 1);
        const v = Phaser.Math.Clamp((y - top) / h, 0, 1);
        this.flat.push(x, y, u, v);
        this.shadeVerts.push(x, y, 0.5, 0);
      }
    }
    for (let j = 0; j < nS; j++) {
      for (let i = 0; i < nT; i++) {
        const a = j * (nT + 1) + i;
        const b = a + 1;
        const c = a + nT + 1;
        this.cells.push(a, b, c, b, c + 1, c);
      }
    }
    this.verts = this.flat.slice();
    this.curled = this.flat.slice();
    ensureShadeTexture(scene);
    const texture = strip.rt.texture;
    const make = (
      key: string | Phaser.Textures.Texture,
      verts: number[],
    ): Phaser.GameObjects.Mesh2D => {
      const mesh = new Phaser.GameObjects.Mesh2D(scene, 0, 0, key, verts, [], true);
      mesh.renderAsTriangles = true;
      return mesh;
    };
    this.front = make(texture, this.verts);
    this.back = make(texture, this.verts);
    (this.back as unknown as { tint: number }).tint = BACK_TINT;
    this.shade = make(SHADE_KEY, this.shadeVerts);
    this.backing = fx.stamps(surfaceMatrix(strip.surface));
    this.layBacking();
    this.root = scene.add.container(0, 0);
    this.root.add([this.backing.root, this.front, this.back, this.shade]);
    this.apply(0);
    scene.events.on(Phaser.Scenes.Events.UPDATE, this.onUpdate, this);
  }

  /** Where the corner lies on the wall, in the coordinates the vertices are in. */
  get cornerAt(): ScreenPoint {
    return this.origin;
  }

  /** The finger is `pull` px along the strip from its corner. */
  pullTo(pull: number): void {
    if (this.phase !== 'held') return;
    this.target = Math.max(0, pull);
  }

  /** The finger let go: the sheet falls back on the wall (the threshold was not reached, or it would have gone). */
  letGo(): void {
    if (this.phase === 'held') this.phase = 'back';
  }

  get share(): number {
    return this.lastShare;
  }

  get alive(): boolean {
    return this.phase === 'held' || this.phase === 'back';
  }

  destroy(): void {
    this.scene.events.off(Phaser.Scenes.Events.UPDATE, this.onUpdate, this);
    this.phase = 'dead';
    this.root.destroy();
  }

  // --- motion ---

  private onUpdate(_time: number, delta: number): void {
    const dt = Math.min(0.05, delta / 1000);
    this.clock += delta;
    if (this.phase === 'held') this.follow(dt);
    else if (this.phase === 'back') this.fallBack(dt);
    else if (this.phase === 'flying') this.fly();
  }

  private follow(dt: number): void {
    const { followHz, threshold } = this.feel();
    const before = this.spring.position;
    stepSpring(this.spring, this.target, followHz, 1, dt);
    this.pullSpeed = dt > 0 ? (this.spring.position - before) / dt : 0;
    this.apply(this.spring.position);
    this.events.onShare(this.lastShare);
    if (this.lastShare >= threshold && this.phase === 'held') this.detach();
  }

  private fallBack(dt: number): void {
    const { followHz } = this.feel();
    // Under-damped: it springs back past the wall a little before it lies flat.
    stepSpring(this.spring, 0, followHz * 0.8, 0.65, dt);
    this.apply(Math.max(0, this.spring.position));
    this.events.onShare(this.lastShare);
    if (Math.abs(this.spring.position) < 0.4 && Math.abs(this.spring.velocity) < 6) {
      this.phase = 'dead';
      this.events.onBack();
    }
  }

  /** Torn far enough: it lets go of the wall, and the rest comes off with it. */
  private detach(): void {
    const { fallMs, fallGravity } = this.feel();
    this.phase = 'flying';
    const centre = this.centroid();
    const dir = this.strip.dir;
    this.fall = {
      spec: {
        dir: { x: dir[0], y: dir[1] },
        speed: Math.max(140, this.pullSpeed * 0.5),
        gravity: fallGravity,
        spin: (this.strip.corner[0] >= 0 ? -1 : 1) * 1.1,
        ms: fallMs,
      },
      started: this.clock,
      centre,
    };
    this.curled = this.verts.slice();
    this.shedAll();
    this.events.onDetach();
  }

  private fly(): void {
    const fall = this.fall;
    if (!fall) return;
    const moved = fallAt(fall.spec, this.clock - fall.started);
    const cos = Math.cos(moved.angle);
    const sin = Math.sin(moved.angle);
    const { x: cx, y: cy } = { x: fall.centre[0], y: fall.centre[1] };
    for (const out of [this.verts, this.shadeVerts]) {
      for (let k = 0; k < this.curled.length; k += 4) {
        const dx = (this.curled[k] as number) - cx;
        const dy = (this.curled[k + 1] as number) - cy;
        out[k] = cx + moved.dx + dx * cos - dy * sin;
        out[k + 1] = cy + moved.dy + dx * sin + dy * cos;
      }
    }
    this.front.vertices = this.verts;
    this.back.vertices = this.verts;
    this.shade.vertices = this.shadeVerts;
    for (const mesh of [this.front, this.back, this.shade]) mesh.setAlpha(moved.alpha);
    // The wall under the sheet stays where it is and fades with it, showing the clean wall below.
    this.backing.root.setAlpha(moved.alpha);
    if (moved.done) {
      this.phase = 'dead';
      this.events.onGone();
    }
  }

  private centroid(): Point {
    let x = 0;
    let y = 0;
    const count = this.verts.length / 4;
    for (let k = 0; k < this.verts.length; k += 4) {
      x += this.verts[k] as number;
      y += this.verts[k + 1] as number;
    }
    return [x / count, y / count];
  }

  // --- the bend ---

  /** Puts every vertex where a pull of `pull` px puts it. */
  private apply(pull: number): void {
    const { curlRadius, lift } = this.feel();
    const spec: CurlSpec = {
      dir: { x: this.strip.dir[0], y: this.strip.dir[1] },
      origin: this.origin,
      radius: rollRadius(curlRadius, pull),
      shear: this.strip.shear,
    };
    // The roll sits under the finger: the share torn off is how far the finger has gone.
    this.line = pull;
    this.lastShare = tornShare(this.line, this.strip.length);
    const { flat, verts, shadeVerts } = this;
    const [ax, ay] = this.across;
    for (let k = 0; k < flat.length; k += 4) {
      const px = flat[k] as number;
      const py = flat[k + 1] as number;
      const c = curlPoint({ x: px, y: py }, spec, this.line);
      // Across the strip the lifted part widens: it is nearer to the eye than the wall.
      const side = (px - this.origin.x) * ax + (py - this.origin.y) * ay - this.middle;
      const widen = side * c.lift * PERSPECTIVE;
      const x = c.x + ax * widen;
      const y = c.y + ay * widen - c.lift * lift;
      verts[k] = x;
      verts[k + 1] = y;
      shadeVerts[k] = x;
      shadeVerts[k + 1] = y;
      shadeVerts[k + 3] = (c.turned / (2 * Math.PI)) % 1;
    }
    this.split(spec);
    this.front.vertices = verts;
    this.back.vertices = verts;
    this.shade.vertices = shadeVerts;
    this.showEdges();
    if (this.phase === 'held') this.shedAlong();
  }

  /** Triangles on the wall go to the front mesh, torn ones to the back (their centre is behind the roll). */
  private split(spec: CurlSpec): void {
    const stuck: number[] = [];
    const torn: number[] = [];
    const { flat, cells } = this;
    for (let k = 0; k < cells.length; k += 3) {
      const a = cells[k] as number;
      const b = cells[k + 1] as number;
      const c = cells[k + 2] as number;
      const x = ((flat[a * 4] as number) + (flat[b * 4] as number) + (flat[c * 4] as number)) / 3;
      const y =
        ((flat[a * 4 + 1] as number) + (flat[b * 4 + 1] as number) + (flat[c * 4 + 1] as number)) /
        3;
      const s = alongOf({ x, y }, spec);
      (s < this.line ? torn : stuck).push(a, b, c, 0);
    }
    this.front.indices = stuck;
    this.back.indices = torn;
    this.shade.indices = torn;
  }

  // --- the wall under the sheet ---

  /** The strip's box on the plane of the wall: where its top and bottom lie, and its middle. */
  private planeBox(): { top: number; bottom: number; x: number; width: number } {
    const { anchorAt, hit, shear } = this.strip;
    const planeY = hit.map((p) => anchorAt.y + p[1] + shear * (anchorAt.x + p[0]));
    const xs = hit.map((p) => anchorAt.x + p[0]);
    return {
      top: Math.min(...planeY),
      bottom: Math.max(...planeY),
      x: (Math.min(...xs) + Math.max(...xs)) / 2,
      width: Math.max(...xs) - Math.min(...xs),
    };
  }

  /**
   * Backing in a stack down the strip, lumps of plaster on it and the white edges of the neighbours
   * down both sides (STYLE §16.4). They lie under the sheet, so only the torn part shows them.
   */
  private layBacking(): void {
    const { top, bottom, x, width } = this.planeBox();
    const matrix = this.backing.matrix;
    const rng = mulberry32(this.strip.index * 977 + 13);
    // A point of the plane (x, y on the wall's own flat sheet) is where the matrix puts it on the screen.
    const put = (id: string, px: number, py: number, scale = 1, mirror = false): Stamp | null => {
      const [sx, sy] = applyMatrix(matrix, [px, py]);
      return this.backing.add(id, { x: sx, y: sy, scale, mirror });
    };
    const pieces = Math.max(1, Math.ceil((bottom - top) / BACKING_H));
    for (let j = 0; j < pieces; j++) {
      const y = Math.min(top + BACKING_H / 2 + j * BACKING_H, bottom - BACKING_H / 2);
      put(`peel-backing-${'abc'[(this.strip.index + j) % 3]}`, x, y);
    }
    lumpSpots(LUMPS, width, bottom - top, rng).forEach(([dx, dy], k) => {
      put(
        `plaster-${'abcd'[(this.strip.index + k) % 4]}`,
        x + (dx as number),
        top + (dy as number),
        0.9,
      );
    });
    // The edges of the sheets on both sides; the one on the right is the mirror of the left one.
    for (const side of [-1, 1]) {
      for (let i = 0; i < EDGES; i++) {
        const at = 22 + 40 * i;
        const stamp = put(
          `peel-edge-${'abc'[(i + (side > 0 ? 1 : 0)) % 3]}`,
          x + side * (width / 2 + 3.5),
          top + at,
          1,
          side > 0,
        );
        if (stamp) {
          stamp.setVisible(false);
          this.edges.push({ stamp, at });
        }
      }
    }
  }

  /** An edge shows once the fold has passed it. */
  private showEdges(): void {
    for (const { stamp, at } of this.edges) stamp.setVisible(this.line > at);
  }

  // --- what the fold sheds ---

  /** A point on the fold, across the strip at `t` (0..1), in stage coordinates. */
  private foldAt(t: number): Point {
    const { anchorAt, hit, corner, shear } = this.strip;
    const xs = hit.map((p) => anchorAt.x + p[0]);
    const x = Math.min(...xs) + (Math.max(...xs) - Math.min(...xs)) * t;
    const cornerX = anchorAt.x + corner[0];
    return [x, anchorAt.y + corner[1] + this.line - shear * (x - cornerX)];
  }

  /** The fold has moved: scraps and plaster fall from it, puffs and glints flash on it. */
  private shedAlong(): void {
    for (let n = 0; n < SHED_PER_FRAME; n++) {
      if (this.line - this.shed.scrap >= SCRAP_EVERY) {
        this.shed.scrap += SCRAP_EVERY;
        this.dropScrap();
      } else if (this.line - this.shed.plaster >= PLASTER_EVERY) {
        this.shed.plaster += PLASTER_EVERY;
        this.dropPlaster();
      } else break;
    }
    if (this.line - this.shed.puff >= PUFF_EVERY) {
      this.shed.puff = this.line;
      const [x, y] = this.foldAt(Math.random());
      this.fx.puff(x, y - 4, { scale: 0.85 * (0.8 + Math.random() * 0.5) });
    }
    if (this.line - this.shed.glint >= GLINT_EVERY) {
      this.shed.glint = this.line;
      const [x, y] = this.foldAt(Math.random());
      this.fx.glint(x, y - 3, 'abc'[Math.floor(Math.random() * 3)] as 'a' | 'b' | 'c');
    }
  }

  private dropScrap(): void {
    const [x, y] = this.foldAt(0.08 + Math.random() * 0.84);
    this.fx.bit(`scrap-${'abcdef'[Math.floor(Math.random() * 6)]}`, x, y, {
      flight: {
        vx: (Math.random() - 0.5) * 38 - 12,
        vy: -14 - Math.random() * 22,
        spin: (Math.random() - 0.5) * 520,
        angle: Math.random() * 90,
      },
      gravity: 300,
      life: 1.5,
      tail: 0.4,
      land: 20 + Math.random() * 26,
    });
  }

  private dropPlaster(): void {
    const [x, y] = this.foldAt(0.1 + Math.random() * 0.8);
    this.fx.bit(`plaster-${'abcd'[Math.floor(Math.random() * 4)]}`, x, y, {
      flight: {
        vx: (Math.random() - 0.5) * 22,
        vy: -6 - Math.random() * 18,
        spin: (Math.random() - 0.5) * 400,
        angle: Math.random() * 360,
      },
      gravity: 300,
      life: 1.5,
      tail: 0.4,
      scale: 0.9,
      land: 14 + Math.random() * 30,
    });
  }

  /** The sheet lets go: a last flurry of scraps and puffs along the whole fold. */
  private shedAll(): void {
    for (let k = 0; k < 4; k++) this.dropScrap();
    for (let k = 0; k < 2; k++) this.dropPlaster();
    for (let k = 0; k < 2; k++) {
      const [x, y] = this.foldAt((k + 0.5) / 2);
      this.fx.puff(x, y - 4);
      this.fx.glint(x, y - 3, 'abc'[k % 3] as 'a' | 'b' | 'c');
    }
  }
}
