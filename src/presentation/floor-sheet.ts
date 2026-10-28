import Phaser from 'phaser';
import type { Point } from '../domain/erase-grid';
import type { CleanFx } from './clean-fx';
import type { PlaneStamps } from './plane-stamps';
import {
  FLOOR_END_FAR,
  FLOOR_END_NEAR,
  FLOOR_SECTIONS,
  FLOOR_TREMBLE_S,
  sectionBreakAt,
  sectionDoneAfterS,
  sectionPose,
  sectionQuad,
  sectionsBroken,
} from './clean-fx-math';
import type { ScreenPoint } from './iso';
import { stepSpring, type Spring } from './peel-motion';
import type { SheetEvents, SheetFeel, SheetStrip } from './peel-sheet';

/** What the floor's sheet tells besides the wall's: a section broke off. */
export interface FloorEvents extends SheetEvents {
  /** Section `i` (0 = the one at the near end) broke off. */
  readonly onBreak: (i: number) => void;
  /** The finger let go with some sections gone and some not: the strip stays as it is until it is taken again. */
  readonly onIdle: () => void;
}

type Phase = 'held' | 'idle' | 'done' | 'dead';

interface Section {
  readonly container: Phaser.GameObjects.Container;
  readonly quad: readonly Point[];
  /** The planes of the torn ends, made when the end is torn. */
  near: PlaneStamps | null;
  far: PlaneStamps | null;
  brokenAt: number | null;
  /** The pieces of the break (splinters, puff, glint) have been thrown. */
  thrown: boolean;
}

/** Seconds a section about to break trembles before it does, and how hard (px). */
const WARN_SHAKE_PX = 0.7;

const mid = (a: Point, b: Point): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

/**
 * A row of boards in the hands of the player (Ф10.7b, variant A of the reference): it breaks into
 * three sections from the near end as the finger drags along the row; a section trembles, shows
 * the torn ends of its boards (`floor-edge`), slides one cell along the row without turning
 * (lifting a little and fading), and throws splinters and a puff. A section that has gone stays
 * gone if the finger lets go; the strip is done with its last section. It stands in the place of
 * `PeelSheet` for floors and speaks to the controller the same way.
 */
export class FloorSheet {
  readonly root: Phaser.GameObjects.Container;
  private phase: Phase = 'held';
  private readonly spring: Spring = { position: 0, velocity: 0 };
  private target = 0;
  private readonly sections: Section[] = [];
  private broken = 0;
  private clock = 0;
  private readonly origin: ScreenPoint;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly strip: SheetStrip,
    private readonly feel: () => SheetFeel,
    private readonly events: FloorEvents,
    private readonly fx: CleanFx,
  ) {
    const { anchorAt, corner, rect, hit, rt } = strip;
    this.origin = { x: anchorAt.x + corner[0], y: anchorAt.y + corner[1] };
    const left = anchorAt.x + rect.left;
    const top = anchorAt.y + rect.top;
    const width = rect.right - rect.left;
    const height = rect.bottom - rect.top;
    this.root = scene.add.container(0, 0);
    for (let i = 0; i < FLOOR_SECTIONS; i++) {
      const quad = sectionQuad(hit, i).map((p): Point => [anchorAt.x + p[0], anchorAt.y + p[1]]);
      const verts: number[] = [];
      for (const p of quad) verts.push(p[0], p[1], (p[0] - left) / width, (p[1] - top) / height);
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
      this.sections.push({ container, quad, near: null, far: null, brokenAt: null, thrown: false });
    }
    // The section that goes first lies on top of the ones behind it: it slides over them.
    for (let i = FLOOR_SECTIONS - 1; i >= 0; i--) {
      this.root.add((this.sections[i] as Section).container);
    }
    scene.events.on(Phaser.Scenes.Events.UPDATE, this.onUpdate, this);
  }

  /** Where the corner lies on the floor. */
  get cornerAt(): ScreenPoint {
    return this.origin;
  }

  /** The share of the row that has gone, in sections. */
  get share(): number {
    return this.broken / FLOOR_SECTIONS;
  }

  get alive(): boolean {
    return this.phase === 'held' || this.phase === 'idle';
  }

  /** The finger is `pull` px along the strip from its corner. */
  pullTo(pull: number): void {
    if (this.phase !== 'held') return;
    this.target = Math.max(0, pull);
  }

  /** The finger took the strip again after letting go with some sections gone. */
  regrab(): void {
    if (this.phase !== 'idle') return;
    this.phase = 'held';
    this.spring.position = 0;
    this.spring.velocity = 0;
    this.target = 0;
  }

  /** The finger let go: with nothing broken the row is as it was, otherwise what has gone stays gone. */
  letGo(): void {
    if (this.phase !== 'held') return;
    if (this.broken === 0) {
      this.phase = 'dead';
      this.events.onBack();
      return;
    }
    this.phase = 'idle';
    this.events.onIdle();
  }

  destroy(): void {
    this.scene.events.off(Phaser.Scenes.Events.UPDATE, this.onUpdate, this);
    this.phase = 'dead';
    this.root.destroy();
  }

  // --- motion ---

  private onUpdate(_time: number, delta: number): void {
    if (this.phase === 'dead') return;
    const dt = Math.min(0.05, delta / 1000);
    this.clock += delta;
    if (this.phase === 'held') this.follow(dt);
    this.moveSections();
  }

  private follow(dt: number): void {
    const { followHz, threshold } = this.feel();
    stepSpring(this.spring, this.target, followHz, 1, dt);
    const gone = sectionsBroken(this.spring.position, this.strip.length, threshold);
    while (this.broken < gone) this.breakSection(this.broken);
    this.events.onShare(this.share);
    if (this.broken >= FLOOR_SECTIONS && this.phase === 'held') {
      this.phase = 'done';
      this.events.onDetach();
    }
  }

  /** The tremble of the section next in line, growing as the finger nears the place where it lets go. */
  private warning(i: number): number {
    if (this.phase !== 'held' || i !== this.broken || i >= FLOOR_SECTIONS) return 0;
    const { threshold } = this.feel();
    const from = i === 0 ? 0 : sectionBreakAt(i - 1, this.strip.length, threshold);
    const to = sectionBreakAt(i, this.strip.length, threshold);
    const frac = Math.min(1, Math.max(0, (this.spring.position - from) / (to - from)));
    return Math.sin(this.clock * 0.09) * WARN_SHAKE_PX * frac * frac;
  }

  private moveSections(): void {
    const [dx, dy] = this.strip.dir;
    const now = this.scene.time.now;
    let allGone = this.broken >= FLOOR_SECTIONS;
    this.sections.forEach((section, i) => {
      if (section.brokenAt === null) {
        const shake = this.warning(i);
        section.container.setPosition(dx * shake, dy * shake);
        return;
      }
      const age = (now - section.brokenAt) / 1000;
      const pose = sectionPose(age);
      const along = pose.along + pose.shake;
      section.container.setPosition(dx * along, dy * along - pose.lift).setAlpha(pose.alpha);
      if (!section.thrown && age >= FLOOR_TREMBLE_S) this.release(i, section);
      if (age < sectionDoneAfterS()) allGone = false;
    });
    if (allGone && this.phase === 'done') {
      this.phase = 'dead';
      this.events.onGone();
    }
  }

  private breakSection(i: number): void {
    const section = this.sections[i] as Section;
    section.brokenAt = this.scene.time.now;
    this.broken++;
    // The far end of the section is torn off, and so is the near end of the board that stays.
    if (i < FLOOR_SECTIONS - 1) {
      section.far = this.tearEnd(section, 'far', i);
      const next = this.sections[i + 1] as Section;
      next.near = this.tearEnd(next, 'near', i);
    }
    this.events.onBreak(i);
  }

  /** A torn end of boards laid on the plane of the floor at the end of a section. */
  private tearEnd(section: Section, end: 'near' | 'far', i: number): PlaneStamps | null {
    const quad = section.quad;
    const at =
      end === 'near'
        ? mid(quad[0] as Point, quad[3] as Point)
        : mid(quad[1] as Point, quad[2] as Point);
    // Teeth towards the near end on the board that stays, towards the far end on the section that goes.
    const stamps = this.fx.stamps(end === 'far' ? FLOOR_END_FAR : FLOOR_END_NEAR);
    const stamp = stamps.add(`floor-edge-${i % 2 ? 'b' : 'a'}`, {
      x: at[0],
      y: at[1],
      px: -4,
      py: 0,
    });
    if (!stamp) {
      stamps.destroy();
      return null;
    }
    section.container.add(stamps.root);
    return stamps;
  }

  /** The section lets go: splinters fly from its torn end, a puff and a glint flash there. */
  private release(i: number, section: Section): void {
    section.thrown = true;
    const quad = section.quad;
    const far = mid(quad[1] as Point, quad[2] as Point);
    const near = mid(quad[0] as Point, quad[3] as Point);
    for (let k = 0; k < 5; k++) {
      const end = k % 2 === 0 || i === 0 ? far : near;
      this.fx.bit(`splinter-${'abcd'[k % 4]}`, end[0] + (Math.random() - 0.5) * 12, end[1], {
        flight: {
          vx: (Math.random() - 0.5) * 40,
          vy: -25 - Math.random() * 40,
          spin: (Math.random() - 0.5) * 700,
          angle: Math.random() * 360,
        },
        life: 1,
        tail: 0.25,
      });
    }
    if (i < FLOOR_SECTIONS - 1) {
      this.fx.puff(far[0], far[1] - 2, { scale: 0.95 });
      this.fx.glint(far[0] + 8, far[1] - 6, 'abc'[i % 3] as 'a' | 'b' | 'c', 1);
    }
  }
}
