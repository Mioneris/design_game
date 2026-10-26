import { beforeAll, describe, expect, it } from 'vitest';
import { describeRoom, type RoomView } from '../src/application/room-view';
import { loadGameContent } from '../src/content';
import { Catalog } from '../src/domain/catalog';
import { clientId, orderId, roomTypeId, slotId } from '../src/domain/ids';
import { OrderSession } from '../src/domain/order-session';
import type { ArtManifest } from '../src/presentation/art-manifest';
import { pickAssets, planDirt } from '../src/presentation/dirt-plan';
import { project } from '../src/presentation/iso';
import { atlasKeysOf, planBefore, planRoom } from '../src/presentation/room-plan';
import { buildArt } from '../tools/build-art/index.mjs';

const content = loadGameContent();
const slot = slotId('house_01/living');
let manifest: ArtManifest;

beforeAll(async () => {
  manifest = ((await buildArt()) as unknown as { manifest: ArtManifest }).manifest;
}, 120_000);

function dirtyView(seed = 1, clean = 0): RoomView {
  const session = OrderSession.start(
    {
      id: orderId('o'),
      clientId: clientId('anna'),
      guestSeed: null,
      rooms: [{ id: slot, roomTypeId: roomTypeId('living') }],
      wishStyleId: content.styles.get('scandi' as never)!.id,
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
    const items = planDirt(manifest, view.roomTypeId, view.tasks);
    expect(items).toHaveLength(view.tasks.length);
    for (const item of items) {
      const task = view.tasks.find((t) => t.id === item.taskId)!;
      const asset = manifest.rooms.living!.assets[item.assetId]!;
      expect(item.plan.place).toEqual({ u: task.u, v: task.v, z: 0 });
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
    const view = dirtyView(1, 2);
    const done = view.tasks.filter((t) => t.done).length;
    expect(done).toBe(2);
    expect(planDirt(manifest, 'living', view.tasks)).toHaveLength(view.tasks.length - done);
    expect(planDirt(manifest, 'living', view.tasks, true)).toHaveLength(view.tasks.length);
  });

  it('never stands two pieces on one cell', () => {
    const cells = planDirt(manifest, 'living', dirtyView().tasks).map((i) =>
      JSON.stringify(project(i.plan.place.u, i.plan.place.v)),
    );
    expect(new Set(cells).size).toBe(cells.length);
  });
});

describe('planBefore', () => {
  const names = (view: RoomView, pristine = false) =>
    planBefore(manifest, view, pristine).map((i) => i.plan.id);

  it('is the old room: old shell and furniture, damage and the dirt, but nothing of the new room', () => {
    const all = names(dirtyView());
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
    expect(names(dirtyView()).some((n) => n.startsWith('stain-wall'))).toBe(false);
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
    const view = dirtyView(1, 1);
    const dirt = planBefore(manifest, view).filter((i) => i.dirt);
    expect(dirt).toHaveLength(view.tasks.length - 1);
    expect(planBefore(manifest, view, true).filter((i) => i.dirt)).toHaveLength(view.tasks.length);
    const keys = atlasKeysOf(planBefore(manifest, view).map((i) => i.plan));
    expect([...keys]).toEqual(['living']);
  });

  it('shares nothing with the "after" room except the slab and the window', () => {
    const view = dirtyView();
    const after = new Set(planRoom(manifest, content, view).map((i) => i.plan.id));
    const shared = names(view).filter((n) => after.has(n));
    expect(shared.sort()).toEqual(['slab', 'window']);
  });
});
