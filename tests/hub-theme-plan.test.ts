import { beforeAll, describe, expect, it } from 'vitest';
import { loadGameContent, loadHubLayout } from '../src/content';
import type { HubView } from '../src/application/hub-view';
import type { ArtManifest } from '../src/presentation/art-manifest';
import {
  giftPoint,
  hubDisplayOf,
  planHub,
  scenePaletteOf,
  themeColors,
  themePaletteOf,
  type HubDisplay,
} from '../src/presentation/hub-plan';
import { buildArt } from '../tools/build-art/index.mjs';

const layout = loadHubLayout();
const content = loadGameContent();
let manifest: ArtManifest;

beforeAll(async () => {
  manifest = (await buildArt()).manifest as unknown as ArtManifest;
}, 600_000);

const house = content.houses[0]!;
const display = (theme?: string): HubDisplay => ({
  facadePalette: 'sand',
  shape: house.shape,
  windows: [
    { state: 'done', look: 'scandi' },
    { state: 'open', look: null },
    { state: 'closed', look: null },
    { state: 'closed', look: null },
  ],
  flowers: true,
  markSlot: 1,
  queuedSlots: [],
  ...(theme ? { theme } : {}),
});

describe('the hub in a world theme (STYLE §17)', () => {
  it('draws the day as before: the house palette for the facade, the default one for the rest', () => {
    const plan = planHub(manifest, layout, display());
    expect(plan.world.some((s) => s.frame.endsWith('@sand'))).toBe(true);
    expect(plan.world.every((s) => !s.frame.includes('night'))).toBe(true);
    expect(plan.front).toEqual([]);
    expect(plan.behind.every((s) => !s.decor)).toBe(true);
  });

  it('draws the whole scene in the theme palette of the facade', () => {
    const plan = planHub(manifest, layout, display('night'));
    const frames = [...plan.behind, ...plan.world].map((s) => s.frame);
    expect(frames.every((f) => f.endsWith('@night-sand'))).toBe(true);
    expect(plan.world.every((s) => s.atlas === 'hub-night-sand')).toBe(true);
    expect(themePaletteOf(manifest, 'night', 'sand')).toBe('night-sand');
    expect(scenePaletteOf(manifest, layout, 'night', 'sand')).toBe('night-sand');
    expect(scenePaletteOf(manifest, layout, 'day', 'sand')).toBe('sand');
  });

  it('a facade the hub does not have falls back to the default one', () => {
    expect(themePaletteOf(manifest, 'winter', 'nope')).toBe('winter-brick');
  });

  it('puts the decor in its layers: far under the hills, sky over the clouds, lot with the scenery', () => {
    const plan = planHub(manifest, layout, display('night'));
    const ids = plan.behind.map((s) => s.assetId);
    const hills = ids.indexOf('hills');
    expect(ids.indexOf('decor-night-moon')).toBeLessThan(hills);
    expect(ids.indexOf('decor-night-moon')).toBeGreaterThan(ids.indexOf('sky'));
    expect(ids.indexOf('decor-night-meteor')).toBeGreaterThan(ids.indexOf('cloud-b'));
    // Five meteors, each moving; the stars twinkle.
    const meteors = plan.behind.filter((s) => s.assetId === 'decor-night-meteor');
    expect(meteors).toHaveLength(5);
    expect(new Set(meteors.map((m) => m.decor?.k)).size).toBe(5);
    expect(plan.behind.filter((s) => s.decor?.move === 'twinkle').length).toBe(7);
  });

  it('draws the lot decor of the front corner over the fence', () => {
    const plan = planHub(manifest, layout, display('halloween'));
    const order = plan.world.map((s) => s.assetId);
    expect(order).toContain('decor-halloween-pumpkin');
    // The big pumpkin stands at (5.5, 5.0): in the front corner, after the fence and the trees.
    expect(order.indexOf('decor-halloween-pumpkin')).toBeGreaterThan(order.indexOf('house-fence'));
    expect(order.indexOf('decor-halloween-tomb')).toBeGreaterThan(-1);
  });

  it('hides the ordinary clouds where the theme has its own (kawaii)', () => {
    const plan = planHub(manifest, layout, display('kawaii'));
    expect(plan.behind.some((s) => s.assetId === 'cloud-a')).toBe(false);
    expect(plan.behind.some((s) => s.assetId === 'decor-kawaii-cloud-a')).toBe(true);
  });

  it('lets snow and petals fall: copies in their own places of the cycle, the same on every build', () => {
    const winter = planHub(manifest, layout, display('winter')).front;
    expect(winter).toHaveLength(36);
    expect(new Set(winter.map((s) => s.decor?.phase)).size).toBeGreaterThan(30);
    expect(planHub(manifest, layout, display('winter')).front.map((s) => s.x)).toEqual(
      winter.map((s) => s.x),
    );
    expect(planHub(manifest, layout, display('kawaii')).front).toHaveLength(16);
    expect(planHub(manifest, layout, display('night')).front).toEqual([]);
  });

  it('the ground and the veil come from the theme, the day from hub.json', () => {
    expect(themeColors(manifest, layout, 'day')).toEqual({
      field: layout.fieldColor,
      veil: layout.veilColor,
    });
    expect(themeColors(manifest, layout, undefined).field).toBe(layout.fieldColor);
    const night = themeColors(manifest, layout, 'night');
    expect(night.field).toBe('#2e6a5c');
    expect(night.veil).toBe('#ffd86a');
  });

  it('the hub view carries the theme', () => {
    expect(hubDisplayOf({ theme: 'night' } as unknown as HubView).theme).toBe('night');
  });

  it('the gift stands on the lot at its cell, where the ring of light starts', () => {
    const at = giftPoint(layout);
    expect(at.x).toBeCloseTo(layout.origin.x + (5.0 - 3.3) * 26);
    expect(at.y).toBeCloseTo(layout.origin.y + (5.0 + 3.3) * 13);
  });
});
