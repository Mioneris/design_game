import { beforeAll, describe, expect, it } from 'vitest';
import type { TaskView } from '../src/application/room-view';
import { loadGameContent } from '../src/content';
import { layoutDirt } from '../src/domain/cleaning';
import { insidePolygon, type Point } from '../src/domain/erase-grid';
import type { Seed } from '../src/domain/ids';
import type { FixedCleaning } from '../src/domain/content';
import type { ArtManifest } from '../src/presentation/art-manifest';
import { STAIN_EDGE_MARGIN_PX, planDirt } from '../src/presentation/dirt-plan';
import { GRID_N, project, WALL_HEIGHT } from '../src/presentation/iso';
import { buildArt } from '../tools/build-art/index.mjs';

/** The fixed set of the first order (Р7): two pieces of trash and one stain. */
const FIRST_ORDER: FixedCleaning = {
  furniture: 'none',
  wallpaper: ['L', 'R'],
  floor: true,
  trash: 2,
  stain: 1,
};

const content = loadGameContent();
let manifest: ArtManifest;

beforeAll(async () => {
  manifest = ((await buildArt()) as unknown as { manifest: ArtManifest }).manifest;
}, 120_000);

const floor = [project(0, 0), project(GRID_N, 0), project(GRID_N, GRID_N), project(0, GRID_N)].map(
  (p): Point => [p.x, p.y],
);

/** Distance from a point to the segment a-b. */
function distToSegment(p: Point, a: Point, b: Point): number {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const t = Math.max(
    0,
    Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)),
  );
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/** Screen px from a point inside the floor to the nearest floor edge. */
const edgeDistance = (p: Point): number =>
  Math.min(...floor.map((a, i) => distToSegment(p, a, floor[(i + 1) % 4] as Point)));

const toView = (t: ReturnType<typeof layoutDirt>[number]): TaskView => ({ ...t.toSnapshot() });

describe('stains stay inside the floor of the room', () => {
  const seeds = Array.from({ length: 200 }, (_, i) => i + 1);
  for (const [id, room] of [...content.roomTypes]) {
    for (const fixed of [undefined, FIRST_ORDER]) {
      it(`${id}${fixed ? ' (first order)' : ''}: 200 seeds, mask and hit area within the floor`, () => {
        let stains = 0;
        for (const seed of seeds) {
          const tasks = layoutDirt(
            room,
            seed as Seed,
            content.economy.cleaning,
            fixed ? { fixed } : {},
          ).map(toView);
          for (const item of planDirt(manifest, id, tasks)) {
            if (item.kind !== 'stain' || !item.hit) continue;
            stains++;
            const at = project(item.plan.place.u, item.plan.place.v);
            for (const [x, y] of item.hit) {
              const p: Point = [at.x + x, at.y + y];
              expect(insidePolygon(floor, p[0], p[1]), `seed ${seed} ${item.assetId}`).toBe(true);
              expect(edgeDistance(p), `seed ${seed} ${item.assetId}`).toBeGreaterThanOrEqual(
                STAIN_EDGE_MARGIN_PX - 1e-6,
              );
            }
          }
        }
        expect(stains).toBeGreaterThan(0);
      });
    }
  }

  it('wall stains lie inside their wall', () => {
    for (const [id, room] of Object.entries(manifest.rooms)) {
      for (const [name, a] of Object.entries(room.assets)) {
        if (a.state !== 'before' || a.layer !== 'wall-decor' || a.kind !== null) continue;
        if (a.interaction?.type !== 'erase') continue;
        const at = project(a.place.u, a.place.v, a.place.z);
        const wall: Point[] = (
          a.plane === 'L'
            ? [
                project(0, 0, 0),
                project(0, GRID_N, 0),
                project(0, GRID_N, WALL_HEIGHT),
                project(0, 0, WALL_HEIGHT),
              ]
            : [
                project(0, 0, 0),
                project(GRID_N, 0, 0),
                project(GRID_N, 0, WALL_HEIGHT),
                project(0, 0, WALL_HEIGHT),
              ]
        ).map((p): Point => [p.x, p.y]);
        for (const [x, y] of a.interaction.hit) {
          expect(insidePolygon(wall, at.x + x, at.y + y), `${id}/${name}`).toBe(true);
        }
      }
    }
  });
});
