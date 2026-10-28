import { beforeAll, describe, expect, it } from 'vitest';
import { loadGameContent } from '../src/content';
import type { ArtManifest } from '../src/presentation/art-manifest';
import { planCompanions, planScenery, planShell } from '../src/presentation/item-plan';
import { COMPANION_ZONES } from '../tools/build-art/config.mjs';
import { buildArt } from '../tools/build-art/index.mjs';

const content = loadGameContent();
let manifest: ArtManifest;

beforeAll(async () => {
  manifest = ((await buildArt()) as unknown as { manifest: ArtManifest }).manifest;
}, 120_000);

const idsOf = (plans: { id: string }[]): string[] => plans.map((p) => p.id);

describe('companions of a zone (STYLE §15.1, Ф10.6)', () => {
  const table = Object.entries(COMPANION_ZONES).flatMap(([room, ids]) =>
    Object.entries(ids).map(([id, zone]) => [room, id, zone] as const),
  );

  it.each(table)('%s/%s belongs to the zone %s', (room, id, zone) => {
    expect(manifest.rooms[room]?.assets[id]?.zone).toBe(zone);
    expect(content.roomTypes.get(room as never)?.zones.map((z) => z.id)).toContain(zone);
  });

  it.each(table)('%s/%s is not scenery and not in the bare shell', (room, id, zone) => {
    expect(idsOf(planScenery(manifest, room))).not.toContain(id);
    expect(idsOf(planShell(manifest, room, zone))).not.toContain(id);
  });

  it.each(table)('%s/%s is drawn with a variant of %s, in its palette', (room, id, zone) => {
    const plans = planCompanions(manifest, room, zone, 'loft');
    const plan = plans.find((p) => p.id === id);
    expect(plan?.sprites[0]?.frame).toBe(`${room}/${id}@loft`);
  });

  it('leaves no zone item of a room for a zone the room does not have', () => {
    for (const [room, art] of Object.entries(manifest.rooms)) {
      const roomType = content.roomTypes.get(room as never);
      if (!roomType) continue;
      const zones = new Set(roomType.zones.map((z) => z.id as string));
      for (const [id, asset] of Object.entries(art.assets)) {
        if (asset.state === 'before' || asset.zone === null || asset.kind) continue;
        expect(zones.has(asset.zone), `${room}/${id} -> ${asset.zone}`).toBe(true);
      }
    }
  });

  it('keeps nothing of the zones as scenery: the window and the free frame stay', () => {
    expect(idsOf(planScenery(manifest, 'kitchen')).sort()).toEqual(['frame-left', 'window']);
    expect(idsOf(planScenery(manifest, 'bedroom')).sort()).toEqual(['window']);
    expect(idsOf(planScenery(manifest, 'bathroom')).sort()).toEqual(['window']);
  });
});
