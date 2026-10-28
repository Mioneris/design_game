import { beforeAll, describe, expect, it } from 'vitest';
import { loadGameContent } from '../src/content';
import type { Order } from '../src/domain/order';
import { orderId, roomTypeId, slotId, styleId, recipeId, type Emotion } from '../src/domain/ids';
import { generateGuest } from '../src/domain/guest';
import type { Recipe, Zone } from '../src/domain/content';
import { compareDrawOrder, type ArtManifest } from '../src/presentation/art-manifest';
import { ArtPlanError, planCompanions, planItem } from '../src/presentation/item-plan';
import { planPortrait } from '../src/presentation/portrait-plan';
import { buildArt } from '../tools/build-art/index.mjs';

const content = loadGameContent();
const EMOTIONS: Emotion[] = ['neutral', 'happy', 'doubtful', 'delighted', 'unhappy'];

let manifest: ArtManifest;
/** Frame names the game atlases really contain (read from the packed atlas JSON). */
let frames: Set<string>;

beforeAll(async () => {
  const result = (await buildArt()) as unknown as {
    manifest: ArtManifest;
    files: { path: string; data: Buffer }[];
  };
  manifest = result.manifest;
  frames = new Set();
  for (const atlas of manifest.atlases) {
    const json = JSON.parse(result.files.find((f) => f.path === atlas.json)!.data.toString());
    for (const texture of json.textures) {
      for (const frame of texture.frames) frames.add(frame.filename as string);
    }
  }
}, 120_000);

const zoneOf = (recipe: Recipe): Zone =>
  content.roomTypes.get(recipe.roomTypeId)!.zones.find((z) => z.id === recipe.zoneId)!;
const recipeOf = (id: string): Recipe => content.recipes.get(recipeId(id))!;
const item = (id: string) => {
  const variant = content.variants.get(id as never)!;
  return planItem(manifest, zoneOf(recipeOf(id)), recipeOf(id), variant.palette);
};
const assetIds = (id: string) => item(id).sprites.map((s) => s.assetId);

describe('item plan: recipes assemble into items', () => {
  it('every recipe and every form of a slot makes a plan whose frames exist in the game atlases', () => {
    let plans = 0;
    for (const variant of content.variants.values()) {
      const ids = variant.tier === 'standard' ? variant.recipeIds : [variant.recipeId];
      for (const id of ids) {
        const recipe = recipeOf(id);
        const forms = [
          recipe,
          ...Object.entries(recipe.altForms).flatMap(([slot, list]) =>
            list.map((form) => ({ ...recipe, parts: { ...recipe.parts, [slot]: form } })),
          ),
        ];
        for (const form of forms) {
          const plan = planItem(manifest, zoneOf(form), form, variant.palette);
          plans++;
          expect(plan.sprites.length, id).toBeGreaterThan(0);
          for (const sprite of plan.sprites) {
            expect(frames.has(sprite.frame), `${id}: ${sprite.frame}`).toBe(true);
            expect(manifest.atlases.find((a) => a.key === sprite.atlas)?.palettes).toContain(
              variant.palette,
            );
          }
        }
      }
    }
    expect(plans).toBeGreaterThan(content.recipes.size);
  });

  it('draws the sofa legs, frame, far arm, cushions, near arm', () => {
    expect(assetIds('living/sofa_loft')).toEqual([
      'sofa-legs-loft',
      'sofa-frame-loft',
      'sofa-arms-loft-back',
      'sofa-cushions-loft',
      'sofa-arms-loft-front',
    ]);
  });

  it('draws the curtain panel under the rod, as the art says (slotOrder), not as the slots list', () => {
    expect(assetIds('living/curtains_boho')).toEqual(['curtains-panel-boho', 'curtains-rod-boho']);
  });

  it('leaves out the optional stand where the recipe has none', () => {
    expect(assetIds('living/plants_scandi')).toEqual([
      'plants-stand-scandi',
      'plants-pot-scandi',
      'plants-foliage-scandi',
    ]);
    expect(assetIds('living/plants_boho')).toEqual(['plants-pot-boho', 'plants-foliage-boho']);
  });

  it('sorts the item as one: layer, order and sortKey come from the art', () => {
    const sofa = item('living/sofa_scandi');
    expect(sofa).toMatchObject({ layer: 'object', sortKey: 5.72, place: { u: 1.3, v: 0.12 } });
    const rug = item('living/rug_scandi');
    expect(rug).toMatchObject({ layer: 'floor-decal', order: 1 });
    const floor = item('living/floor_scandi');
    expect(compareDrawOrder(sofa, floor)).toBeGreaterThan(0);
  });

  it('the premium recipe is built in the premium palette', () => {
    const look = content.variants.get('living/sofa_premium_boho_pa_midnight' as never)!;
    const recipe = recipeOf(look.tier === 'premium' ? look.recipeId : '');
    for (const sprite of planItem(manifest, zoneOf(recipe), recipe, look.palette).sprites) {
      expect(sprite.frame.endsWith('@premium-midnight')).toBe(true);
      expect(sprite.atlas).toBe('living-premium-midnight-sofa');
    }
  });

  it('puts the origin on the manifest anchor', () => {
    const [legs] = item('living/sofa_scandi').sprites;
    const asset = manifest.rooms.living!.assets['sofa-legs-scandi']!;
    expect(legs!.origin).toEqual({
      x: asset.anchor[0] / asset.size[0],
      y: asset.anchor[1] / asset.size[1],
    });
  });

  it('lights only the light zone, from the stem and shade attachment points', () => {
    expect(item('living/sofa_loft').glow).toBeNull();
    const scandi = item('living/light_scandi').glow!;
    expect([scandi.dx, scandi.dy]).toEqual([0, -104 - 8]);
    const loft = item('living/light_loft').glow!;
    expect([loft.dx, loft.dy]).toEqual([40, -112 + 6]);
    expect(loft.rings.map((r) => r.radius)).toEqual([38, 26, 15]);
    expect(loft.color).toBe(manifest.palettes.find((p) => p.id === 'loft')!.glow);
  });

  it('throws a clear error when the art lacks a part', () => {
    const recipe = { ...recipeOf('living/floor_scandi'), parts: { pattern: 'floor-pattern-nope' } };
    expect(() => planItem(manifest, zoneOf(recipe), recipe, 'scandi')).toThrow(ArtPlanError);
    expect(() => planItem(manifest, zoneOf(recipe), recipe, 'scandi')).toThrow(
      /floor-pattern-nope/,
    );
  });
});

describe('zone companions (STYLE §13.6)', () => {
  const ids = (zone: string, palette: string) =>
    planCompanions(manifest, 'living', zone, palette).map((p) => p.id);

  it('come with any variant of the zone, in the palette of that variant', () => {
    expect(ids('sofa', 'boho')).toEqual(['pouf']);
    expect(ids('plants', 'loft').sort()).toEqual(['plant-small', 'plant-small-leaves']);
    for (const plan of planCompanions(manifest, 'living', 'sofa', 'boho')) {
      expect(plan.sprites.every((s) => s.frame.endsWith('@boho'))).toBe(true);
      expect(frames.has(plan.sprites[0]!.frame)).toBe(true);
    }
  });

  it('are not parts, and the lamp glow (fx) is not among them', () => {
    expect(ids('light', 'scandi')).toEqual(['sunbeam']);
    expect(ids('floor', 'scandi').sort()).toEqual(['floor', 'slab']);
    expect(ids('sofa', 'scandi')).not.toContain('sofa-frame-scandi');
  });

  it('never include the before layer', () => {
    expect(ids('walls', 'scandi').sort()).toEqual(['wall-left', 'wall-right']);
  });
});

describe('portrait plan', () => {
  const anna = content.clients.get('anna' as never)!;

  it('every named client has a complete portrait for every emotion', () => {
    for (const client of content.clients.values()) {
      for (const emotion of EMOTIONS) {
        for (const sprite of planPortrait(manifest, client.portrait, emotion).sprites) {
          expect(frames.has(sprite.frame), `${client.id}/${emotion}: ${sprite.frame}`).toBe(true);
        }
      }
    }
  });

  it('stacks the back frame, hair back, skin, outfit, face, hair and the ring on top', () => {
    const ids = planPortrait(manifest, anna.portrait, 'neutral').sprites.map((s) => s.assetId);
    expect(ids).toEqual([
      'portrait-back',
      'hair-2-back',
      'skin-1',
      'outfit-1',
      'eyes-neutral',
      'mouth-neutral',
      'brows-neutral',
      'hair-2',
      'portrait-ring',
    ]);
  });

  it('shows the blush on happy faces only, and the face of the emotion', () => {
    const has = (e: Emotion, id: string) =>
      planPortrait(manifest, anna.portrait, e).sprites.some((s) => s.assetId === id);
    expect(has('happy', 'blush')).toBe(true);
    expect(has('delighted', 'blush')).toBe(true);
    for (const e of ['neutral', 'doubtful', 'unhappy'] as const)
      expect(has(e, 'blush')).toBe(false);
    expect(has('doubtful', 'mouth-doubtful')).toBe(true);
    expect(has('doubtful', 'eyes-happy')).toBe(false);
  });

  it('colours the hair with the hair colour of the client, other parts stay as drawn', () => {
    const look = { ...anna.portrait, hairColor: 'hair6' };
    const sprites = planPortrait(manifest, look, 'neutral').sprites;
    expect(sprites.find((s) => s.assetId === 'hair-2')!.frame).toBe('portraits/hair-2@hair6');
    expect(sprites.find((s) => s.assetId === 'hair-2-back')!.frame).toBe(
      'portraits/hair-2-back@hair6',
    );
    expect(sprites.find((s) => s.assetId === 'skin-1')!.frame).toBe('portraits/skin-1@scandi');
  });

  it('puts accessories in their layer: beard under the outfit, glasses over the brows, hat last', () => {
    const look = {
      ...anna.portrait,
      accessories: ['headwear_cap', 'glasses_round', 'facial_beard'],
    };
    const ids = planPortrait(manifest, look, 'neutral').sprites.map((s) => s.assetId);
    expect(ids.indexOf('facial-beard')).toBeLessThan(ids.indexOf('outfit-1'));
    expect(ids.indexOf('glasses-round')).toBeGreaterThan(ids.indexOf('brows-neutral'));
    expect(ids.indexOf('headwear-cap')).toBeGreaterThan(ids.indexOf('hair-2'));
    expect(ids.at(-1)).toBe('portrait-ring');
  });

  it('can leave the frame out', () => {
    const ids = planPortrait(manifest, anna.portrait, 'neutral', { frame: false }).sprites;
    expect(ids.map((s) => s.assetId)).not.toContain('portrait-back');
  });

  it('assembles 200 generated guests of every style without a missing frame', () => {
    const order: Order = {
      id: orderId('x'),
      clientId: 'x' as never,
      guestSeed: 0,
      rooms: [{ id: slotId('s'), roomTypeId: roomTypeId('living') }],
      wishStyleId: styleId('loft'),
      basePayout: 1,
      trialStyleId: null,
      seed: 1,
    };
    for (const style of content.styles.keys()) {
      for (let seed = 1; seed <= 70; seed++) {
        const guest = generateGuest(order.clientId, seed, style, content);
        for (const sprite of planPortrait(manifest, guest.portrait, 'happy').sprites) {
          expect(frames.has(sprite.frame), sprite.frame).toBe(true);
        }
      }
    }
  });
});
