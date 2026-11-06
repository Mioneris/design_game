import { beforeAll, describe, expect, it } from 'vitest';
import { describeRoom, type RoomView } from '../src/application/room-view';
import { loadGameContent } from '../src/content';
import { Catalog } from '../src/domain/catalog';
import { clientId, orderId, roomTypeId, slotId } from '../src/domain/ids';
import { OrderSession } from '../src/domain/order-session';
import type { TaskView } from '../src/application/room-view';
import { compareDrawOrder, type ArtManifest } from '../src/presentation/art-manifest';
import { dirtPlace, pickAssets, planDirt } from '../src/presentation/dirt-plan';
import { project } from '../src/presentation/iso';
import { atlasKeysOf, planBefore, planRoom } from '../src/presentation/room-plan';
import { buildArt } from '../tools/build-art/index.mjs';

const content = loadGameContent();
const slot = slotId('house_01/living');
let manifest: ArtManifest;

beforeAll(async () => {
  manifest = ((await buildArt()) as unknown as { manifest: ArtManifest }).manifest;
}, 120_000);

const task = (id: string, kind: TaskView['kind'], done = false, u = 2, v = 2): TaskView => ({
  id,
  kind,
  u,
  v,
  done,
  progress: done ? 1 : 0,
  completeAt: 1,
});

/** A dirty living room with exactly these tasks, whatever the seed would have laid out. */
const viewWith = (tasks: TaskView[]): RoomView => ({ ...dirtyView(), tasks });

const spotTasks = (view: RoomView): TaskView[] =>
  view.tasks.filter((t) => t.kind === 'trash' || t.kind === 'stain');

function dirtyView(seed = 1, clean = 0): RoomView {
  const session = OrderSession.start(
    {
      id: orderId('o'),
      clientId: clientId('anna'),
      guestSeed: null,
      rooms: [
        {
          id: slot,
          roomTypeId: roomTypeId('living'),
          wishStyleId: content.styles.get('scandi' as never)!.id,
        },
      ],
      basePayout: 100,
      trialStyleId: null,
      seed,
    },
    content,
  );
  session
    .room(slot)
    .tasks.slice(0, clean)
    .forEach((t) => session.reportCleaning(slot, t.id, 1));
  return describeRoom(session, slot, Catalog.initial(content), content);
}

describe('pickAssets', () => {
  const tasks = [
    { id: 't1', u: 1.8, v: 2.3 },
    { id: 't2', u: 3.2, v: 2 },
    { id: 't3', u: 4.7, v: 2.1 },
  ];

  it('is the same every time and uses a different asset for each task', () => {
    const pool = ['a', 'b', 'c', 'd', 'e'];
    const first = pickAssets(pool, tasks);
    expect([...pickAssets(pool, tasks)]).toEqual([...first]);
    expect(new Set(first.values()).size).toBe(3);
  });

  it('repeats assets only when the pool is smaller than the tasks', () => {
    const picked = pickAssets(['a', 'b'], tasks);
    expect(picked.size).toBe(3);
    expect(new Set(picked.values())).toEqual(new Set(['a', 'b']));
  });

  it('picks nothing from an empty pool', () => {
    expect(pickAssets([], tasks).size).toBe(0);
  });
});

describe('planDirt', () => {
  it('stands every task at its cell with a drag asset (trash) or a floor stain', () => {
    const view = dirtyView();
    const items = planDirt(manifest, view.roomTypeId, spotTasks(view));
    expect(items).toHaveLength(spotTasks(view).length);
    for (const item of items) {
      const task = view.tasks.find((t) => t.id === item.taskId)!;
      const asset = manifest.rooms.living!.assets[item.assetId]!;
      // A stain is moved in off the edge of the floor, everything else stands on its cell.
      const cell = task.kind === 'stain' ? dirtPlace(task, asset) : task;
      expect(item.plan.place).toEqual({ u: cell.u, v: cell.v, z: 0 });
      if (task.kind === 'trash') {
        expect(asset.interaction?.type).toBe('drag');
        expect(item.plan.sortKey).toBeCloseTo(
          task.u + task.v + asset.footprint.du + asset.footprint.dv,
        );
        expect(item.hit).toBeNull();
      } else {
        expect(asset.interaction?.type).toBe('erase');
        expect(asset.plane).toBeNull();
        expect(item.hit?.length).toBeGreaterThan(2);
      }
    }
  });

  it('is decided by the seed of the order and by nothing else', () => {
    const a = planDirt(manifest, 'living', dirtyView(5).tasks).map((i) => i.assetId);
    const b = planDirt(manifest, 'living', dirtyView(5).tasks).map((i) => i.assetId);
    expect(a).toEqual(b);
  });

  it('leaves out the tasks that are done, unless pristine', () => {
    const tasks = [
      task('trash_1', 'trash', true),
      task('trash_2', 'trash'),
      task('stain_1', 'stain'),
    ];
    expect(planDirt(manifest, 'living', tasks)).toHaveLength(2);
    expect(planDirt(manifest, 'living', tasks, true)).toHaveLength(3);
  });

  it('never stands two pieces on one cell', () => {
    const cells = planDirt(manifest, 'living', spotTasks(dirtyView())).map((i) =>
      JSON.stringify(project(i.plan.place.u, i.plan.place.v)),
    );
    expect(new Set(cells).size).toBe(cells.length);
  });
});

describe('planDirt: old furniture, wallpaper and the floor', () => {
  const sofa = task('furniture:old-sofa', 'furniture', false, 1.3, 0.12);
  const wallL = task('wallpaper:L', 'wallpaper');
  const wallR = task('wallpaper:R', 'wallpaper');
  const floor = task('floor:main', 'floor');

  it('stands a piece of old furniture where its art stands, with the art to drag', () => {
    const [item, ...rest] = planDirt(manifest, 'living', [sofa]);
    expect(rest).toEqual([]);
    expect(item).toMatchObject({
      taskId: 'furniture:old-sofa',
      assetId: 'old-sofa',
      hit: null,
      peel: null,
    });
    expect(item!.plan.place).toEqual({ u: 1.3, v: 0.12, z: 0 });
    expect(item!.box.right - item!.box.left).toBeGreaterThan(100);
  });

  it('cuts a wall into vertical panels from the outer edge, every strip holding the whole wall', () => {
    const items = planDirt(manifest, 'living', [wallL]);
    expect(items.map((i) => i.peel!.index)).toEqual([0, 1, 2, 3]);
    expect(items.every((i) => i.peel!.count === 4 && i.hit === null)).toBe(true);
    const rects = items.map((i) => i.peel!.rect);
    for (let k = 1; k < rects.length; k++) expect(rects[k]!.left).toBe(rects[k - 1]!.right);
    const frame = manifest.rooms.living!.assets['wall-left-old']!;
    expect(rects[0]!.left).toBeLessThanOrEqual(-frame.anchor[0]);
    expect(rects[3]!.right).toBeGreaterThanOrEqual(0);
    for (const item of items) {
      expect(item.peel!.hit.length).toBeGreaterThan(2);
      expect(item.peel!.dir).toEqual([0, 1]);
    }
    // A right wall starts at its outer (right) edge.
    const right = planDirt(manifest, 'living', [wallR]);
    expect(right[0]!.peel!.rect.left).toBeGreaterThan(right[3]!.peel!.rect.left);
  });

  it('draws the old wall first, then what lies on that wall and no other', () => {
    const [first] = planDirt(manifest, 'living', [wallL]);
    const frames = first!.peel!.layers.map((l) => l.frame);
    expect(frames[0]).toBe('living/wall-left-old@' + manifest.defaultPalette);
    expect(frames.some((f) => f.includes('/torn-l1@'))).toBe(true);
    expect(frames.some((f) => f.includes('/stain-wall-c@'))).toBe(true);
    expect(frames.some((f) => f.includes('/torn-r'))).toBe(false);
    expect(frames.some((f) => f.includes('/stain-wall-a@'))).toBe(false);
    expect(frames.some((f) => f.includes('/window@'))).toBe(false);
    const [right] = planDirt(manifest, 'living', [wallR]);
    expect(right!.peel!.layers[0]!.frame).toContain('/wall-right-old@');
  });

  it('cuts the floor into rows of boards, from the far edge to the near one', () => {
    const items = planDirt(manifest, 'living', [floor]);
    expect(items).toHaveLength(6);
    expect(items[0]!.peel!.layers.map((l) => l.frame)).toEqual([
      'living/floor-old@' + manifest.defaultPalette,
    ]);
    expect(items[0]!.peel!.rect.top).toBeLessThan(items[5]!.peel!.rect.top);
    expect(items[0]!.peel!.dir[0]).toBeGreaterThan(0);
  });

  it('lets a finished task go, and draws neither furniture nor surfaces in the pristine picture', () => {
    expect(planDirt(manifest, 'living', [{ ...wallL, done: true }, floor], false)).toHaveLength(6);
    expect(planDirt(manifest, 'living', [sofa, wallL, floor], true)).toEqual([]);
  });
});

describe('planBefore', () => {
  const names = (view: RoomView, pristine = false) =>
    planBefore(manifest, view, pristine).map((i) => i.plan.id);

  it('is the old room: old shell and furniture, damage and the dirt, but nothing of the new room', () => {
    const all = names(viewWith([]));
    expect(all).toEqual(
      expect.arrayContaining(['slab', 'floor-old', 'wall-left-old', 'wall-right-old', 'window']),
    );
    expect(all).toEqual(expect.arrayContaining(['old-sofa', 'old-cabinet', 'crack-1', 'web-1']));
    expect(all).toEqual(expect.arrayContaining(['torn-r1', 'debris-a']));
    for (const absent of ['floor', 'wall-left', 'wall-right', 'coffee-table', 'cat', 'picture']) {
      expect(all).not.toContain(absent);
    }
  });

  it('leaves the wall stains out: the dirt layout is a layout of floor cells', () => {
    expect(
      names(viewWith([task('trash_1', 'trash')])).some((n) => n.startsWith('stain-wall')),
    ).toBe(false);
  });

  it('is sorted like the room: layers bottom to top', () => {
    const plans = planBefore(manifest, dirtyView()).map((i) => i.plan);
    const slab = plans.findIndex((p) => p.layer === 'slab');
    const floor = plans.findIndex((p) => p.layer === 'floor');
    const objects = plans.findIndex((p) => p.layer === 'object');
    expect(slab).toBeLessThan(floor);
    expect(floor).toBeLessThan(objects);
  });

  it('marks the dirt, drops finished tasks, and draws from the startup atlas only', () => {
    const view = viewWith([
      task('trash_1', 'trash', true),
      task('trash_2', 'trash'),
      task('stain_1', 'stain'),
    ]);
    const dirt = planBefore(manifest, view).filter((i) => i.dirt);
    expect(dirt).toHaveLength(2);
    expect(planBefore(manifest, view, true).filter((i) => i.dirt)).toHaveLength(3);
    const keys = atlasKeysOf(planBefore(manifest, view).map((i) => i.plan));
    expect([...keys]).toEqual(['living']);
  });

  it('shares nothing with the "after" room except the slab and the window', () => {
    const view = viewWith([]);
    const after = new Set(planRoom(manifest, content, view).map((i) => i.plan.id));
    const shared = names(view).filter((n) => after.has(n));
    expect(shared.sort()).toEqual(['slab', 'window']);
  });
});

describe('planBefore: what a task draws itself', () => {
  const tasks = [
    task('furniture:old-sofa', 'furniture', false, 1.3, 0.12),
    task('wallpaper:L', 'wallpaper'),
    task('floor:main', 'floor'),
  ];
  const view = viewWith(tasks);
  const staticNames = () =>
    planBefore(manifest, view)
      .filter((i) => !i.dirt)
      .map((i) => i.plan.id);

  it('leaves the old sofa, the left wall with what lies on it, and the floor to their tasks', () => {
    const all = staticNames();
    for (const gone of [
      'old-sofa',
      'wall-left-old',
      'torn-l1',
      'torn-l2',
      'crack-2',
      'floor-old',
    ]) {
      expect(all, gone).not.toContain(gone);
    }
    for (const stays of ['old-cabinet', 'wall-right-old', 'torn-r1', 'crack-1', 'window', 'slab']) {
      expect(all, stays).toContain(stays);
    }
  });

  it('puts the clean wall and floor under the old ones, so peeling shows them', () => {
    const plans = planBefore(manifest, view)
      .filter((i) => !i.dirt)
      .map((i) => i.plan);
    const bareWall = plans.find((p) => p.id === 'bare:wall-left')!;
    const bareFloor = plans.find((p) => p.id === 'bare:floor')!;
    expect(bareWall).toBeDefined();
    expect(bareFloor).toBeDefined();
    expect(plans.some((p) => p.id === 'bare:wall-right')).toBe(false);
    const strip = planBefore(manifest, view).find((i) => i.dirt?.kind === 'wallpaper')!;
    expect(compareDrawOrder(bareWall, strip.plan)).toBeLessThan(0);
    expect(
      compareDrawOrder(
        bareFloor,
        planBefore(manifest, view).find((i) => i.dirt?.kind === 'floor')!.plan,
      ),
    ).toBeLessThan(0);
  });

  it('keeps the claimed pieces out of the statics even when the task is done, and keeps the bare surface', () => {
    const done = viewWith(tasks.map((t) => ({ ...t, done: true })));
    const items = planBefore(manifest, done);
    expect(items.filter((i) => i.dirt)).toEqual([]);
    const ids = items.map((i) => i.plan.id);
    expect(ids).not.toContain('wall-left-old');
    expect(ids).toContain('bare:wall-left');
    expect(ids).toContain('bare:floor');
  });

  it('is the whole old room in the pristine picture: nothing is claimed, nothing is bare', () => {
    const ids = planBefore(manifest, view, true).map((i) => i.plan.id);
    expect(ids).toEqual(
      expect.arrayContaining(['old-sofa', 'wall-left-old', 'floor-old', 'torn-l1']),
    );
    expect(ids.some((id) => id.startsWith('bare:'))).toBe(false);
  });

  it('draws the strips from the startup atlas only', () => {
    const keys = atlasKeysOf(planBefore(manifest, view).map((i) => i.plan));
    expect([...keys]).toEqual(['living']);
  });
});
