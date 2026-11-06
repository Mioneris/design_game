import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import type { ArtManifest } from '../src/presentation/art-manifest';
import { Cache } from '../tools/build-art/cache.mjs';
import { buildArt, frameName, planAtlases } from '../tools/build-art/index.mjs';
import { applyPalette } from '../tools/build-art/palette.mjs';
import {
  lintSvg,
  loadPalettes,
  loadRoom,
  loadRoomPalettes,
  loadTokens,
  parseViewBox,
  usedTokens,
} from '../tools/build-art/source.mjs';

interface BuildResult {
  files: { path: string; data: Buffer }[];
  manifest: ArtManifest;
  warnings: string[];
}

const tokens = loadTokens();
const palette = { id: 'x', materials: { wall: { base: '#112233', top: '#445566' } } };
const wallBase = tokens.registry.materials.wall.placeholders.base as string;

describe('build-art: sources', () => {
  it('substitutes placeholders in one pass and keeps literals', () => {
    const svg = `<path fill="${wallBase}"/><path fill="#ffffff"/><path fill="${wallBase.toUpperCase()}"/>`;
    expect(applyPalette(svg, tokens, palette)).toBe(
      '<path fill="#112233"/><path fill="#ffffff"/><path fill="#112233"/>',
    );
  });

  it('reads size and anchor from the viewBox', () => {
    expect(parseViewBox('<svg viewBox="-37 -51 124 115">')).toEqual({
      size: [124, 115],
      anchor: [37, 51],
    });
  });

  it('flags what STYLE forbids', () => {
    const problems = lintSvg('<svg><g transform="x"><path style="a"/></g><text/></svg>');
    expect(problems).toEqual(
      expect.arrayContaining([
        'tag <g> is not allowed',
        'tag <text> is not allowed',
        'attribute transform is not allowed',
        'attribute style is not allowed',
      ]),
    );
  });

  it('separates tokens from unknown colours', () => {
    const result = usedTokens(
      `<path fill="${wallBase}"/><path fill="#abcdef"/><path fill="#fff"/>`,
      tokens,
    );
    expect(result).toEqual({ used: ['wall.base'], unknown: ['#abcdef'] });
  });

  it('rejects a file whose size or colours do not fit the meta', () => {
    const root = mkdtempSync(join(tmpdir(), 'art-'));
    mkdirSync(join(root, 'r'));
    writeFileSync(
      join(root, 'r', 'a.svg'),
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1 -2 10 10"><path d="M0 0" fill="#abcdef"/></svg>',
    );
    writeFileSync(
      join(root, 'r', 'a.meta.json'),
      JSON.stringify({
        id: 'a',
        file: 'a.svg',
        room: 'r',
        size: [9, 10],
        anchor: [1, 2],
        tokens: [],
      }),
    );
    const { errors, assets } = loadRoom('r', tokens, root);
    expect(assets).toHaveLength(0);
    expect(errors.join('\n')).toContain('viewBox size');
    expect(errors.join('\n')).toContain('#abcdef');
  });
});

describe('build-art: palettes of a room', () => {
  const write = (root: string, path: string, data: unknown) => {
    mkdirSync(join(root, path, '..'), { recursive: true });
    writeFileSync(join(root, path), JSON.stringify(data));
  };

  it('reads the tokens and palettes of a room that has its own, null for the others', () => {
    const root = mkdtempSync(join(tmpdir(), 'art-'));
    write(root, 'h/palettes/tokens.json', {
      defaultPalette: 'b',
      materials: { wall: { placeholders: { base: '#101010' } } },
    });
    write(root, 'h/palettes/a.json', { id: 'a', materials: { wall: { base: '#aaaaaa' } } });
    write(root, 'h/palettes/b.json', { id: 'b', materials: { wall: { base: '#bbbbbb' } } });
    mkdirSync(join(root, 'plain'));

    const own = loadRoomPalettes('h', root)!;
    expect(own.palettes.map((p: { id: string }) => p.id)).toEqual(['a', 'b']);
    expect(own.defaultPalette).toBe('b');
    expect(own.tokens.byHex.get('#101010')).toBe('wall.base');
    expect(loadRoomPalettes('plain', root)).toBeNull();
  });

  it('reads the world themes of a room in facade order and skips meta files', () => {
    const root = mkdtempSync(join(tmpdir(), 'art-'));
    write(root, 'h/palettes/tokens.json', {
      defaultPalette: 'a',
      order: ['a', 'b'],
      materials: { wall: { placeholders: { base: '#101010' } } },
    });
    write(root, 'h/palettes/a.json', { id: 'a', materials: { wall: { base: '#aaaaaa' } } });
    write(root, 'h/themes/dusk/b.json', { id: 'dusk-b', materials: { wall: { base: '#222222' } } });
    write(root, 'h/themes/dusk/a.json', { id: 'dusk-a', materials: { wall: { base: '#111111' } } });
    write(root, 'h/themes/dusk/decor-dusk-moon.meta.json', { id: 'decor-dusk-moon' });

    const own = loadRoomPalettes('h', root)!;
    expect(own.themes).toHaveLength(1);
    expect(own.themes[0]!.theme).toBe('dusk');
    expect(own.themes[0]!.palettes.map((p: { id: string }) => p.id)).toEqual(['dusk-a', 'dusk-b']);
  });
});

describe('build-art: atlas plan', () => {
  const palettes = [
    { id: 'scandi', ad: false },
    { id: 'loft', ad: false },
  ];
  const asset = (id: string, zone: string | null, state: string, extra: object = {}) => ({
    id,
    room: 'living',
    svg: '',
    meta: { id, zone, state, ...extra },
  });
  const assets = [
    asset('sofa', 'sofa', 'after'),
    asset('cat', null, 'after'),
    asset('old', 'sofa', 'before'),
  ];
  type Pair = { asset: { id: string }; palette: string };
  const names = (plan: { frames: Pair[] }) =>
    plan.frames.map((f) => frameName('living', f.asset.id, f.palette)).sort();

  it('plans one lazy atlas per theme palette: the whole scene and the theme decor, not the icons', () => {
    const hub = (id: string, zone: string | null, extra: object = {}) => ({
      id,
      room: 'hub',
      svg: '',
      meta: { id, zone, state: 'both', ...extra },
    });
    const scene = [hub('sky', null), hub('house-roof', 'facade'), hub('icon-house', null)];
    const decor = [
      hub('decor-dusk-moon', null, { theme: 'dusk' }),
      hub('decor-other-sun', null, { theme: 'other' }),
    ];
    const plan = planAtlases('hub', scene, [{ id: 'brick', ad: false }], 'brick', {
      themes: [{ theme: 'dusk', palettes: [{ id: 'dusk-brick' }], decor }],
    });
    const atlas = plan.find((a: { key: string }) => a.key === 'hub-dusk-brick');
    expect(atlas).toMatchObject({ lazy: true, kind: 'game' });
    expect(atlas!.frames.map((f: Pair) => frameName('hub', f.asset.id, f.palette)).sort()).toEqual([
      'hub/decor-dusk-moon@dusk-brick',
      'hub/house-roof@dusk-brick',
      'hub/sky@dusk-brick',
    ]);
  });

  it('splits zone palettes and fixed items', () => {
    const plan = planAtlases('living', assets, palettes, 'scandi');
    const [main, loft] = plan;
    // Р7: a room of the house keeps its default palette; each other style is a lazy atlas of its own.
    expect(plan.map((p) => p.key)).toEqual(['living', 'living-loft']);
    // Р7: no room of the house is a startup atlas; the preload takes the one the game opens into.
    expect(main?.lazy).toBe(true);
    expect(loft?.lazy).toBe(true);
    expect(planAtlases('ui', [], palettes, 'scandi').every((a: { lazy: boolean }) => !a.lazy)).toBe(
      true,
    );
    expect(names(main!)).toEqual(['living/cat@scandi', 'living/old@scandi', 'living/sofa@scandi']);
    expect(names(loft!)).toEqual(['living/sofa@loft']);
  });

  it('builds a part in the palette of its own style only, a companion in every palette', () => {
    const parts = [
      asset('legs-loft', 'sofa', 'after', { kind: 'part', style: 'loft' }),
      asset('pouf', 'sofa', 'after'),
    ];
    const plan = planAtlases('living', parts, palettes, 'scandi');
    const [main, loft] = plan;
    expect(names(main!)).toEqual(['living/pouf@scandi']);
    expect(names(loft!)).toEqual(['living/legs-loft@loft', 'living/pouf@loft']);
    expect(plan).toHaveLength(2);
  });

  describe('premium recipe parts (STYLE §13.8)', () => {
    const withRecipes = [
      ...palettes,
      { id: 'premium-gold', ad: true, recipe: true },
      { id: 'premium-rose', ad: true, recipe: true },
    ];
    const parts = [
      asset('frame-loft-pa', 'sofa', 'after', {
        kind: 'part',
        style: 'loft',
        premium: true,
        recipe: 'pa',
      }),
      asset('shade-loft-pa', 'light', 'after', {
        kind: 'part',
        style: 'loft',
        premium: true,
        recipe: 'pa',
      }),
      asset('pouf', 'sofa', 'after'),
    ];

    it('builds a premium part in an atlas of its own palette and zone, never in the room atlas', () => {
      const plan = planAtlases('kitchen', parts, withRecipes, 'scandi');
      expect(plan.map((p) => p.key)).toEqual([
        'kitchen',
        'kitchen-loft',
        'kitchen-premium-gold-light',
        'kitchen-premium-gold-sofa',
        'kitchen-premium-rose-light',
        'kitchen-premium-rose-sofa',
      ]);
      const of = (key: string) => plan.find((p) => p.key === key)!;
      expect(names(plan[0]!).some((n) => n.includes('-loft-pa'))).toBe(false);
      expect(names(of('kitchen-premium-gold-sofa')).filter((n) => n.includes('-pa'))).toEqual([
        'living/frame-loft-pa@premium-gold',
      ]);
      expect(names(of('kitchen-premium-gold-light'))).toEqual([
        'living/shade-loft-pa@premium-gold',
      ]);
      expect(of('kitchen-premium-rose-sofa').zone).toBe('sofa');
      expect(of('kitchen-premium-rose-sofa').lazy).toBe(true);
    });

    it('gives a companion every palette it can be drawn in, in the atlas of its zone', () => {
      const plan = planAtlases('kitchen', parts, withRecipes, 'scandi');
      const has = (key: string) =>
        names(plan.find((p) => p.key === key)!).filter((n) => n.includes('pouf'));
      expect(has('kitchen-premium-gold-sofa')).toEqual(['living/pouf@premium-gold']);
      expect(has('kitchen-premium-rose-sofa')).toEqual(['living/pouf@premium-rose']);
      expect(has('kitchen-premium-gold-light')).toEqual([]);
    });

    it('gives a room without recipes its room atlas only', () => {
      const plain = parts.filter((p) => !(p.meta as { premium?: boolean }).premium);
      const plan = planAtlases('kitchen', plain, withRecipes, 'scandi');
      expect(plan.map((p) => p.key)).toEqual(['kitchen', 'kitchen-loft']);
    });

    it('keeps premium parts out of the gallery atlas', () => {
      const gallery = planAtlases('kitchen', parts, withRecipes, 'scandi', {
        gallery: true,
      }).find((a) => a.kind === 'gallery');
      expect(names(gallery!).some((n) => n.includes('-loft-pa'))).toBe(false);
      expect(names(gallery!).some((n) => n.includes('pouf@premium-'))).toBe(false);
    });
  });

  it('builds a part that uses the hair material in each hair colour, not in a palette', () => {
    const hair = asset('hair-5', null, 'both', { tokens: ['hairc.base', 'hairc.line'] });
    const plain = asset('outfit-1', null, 'both', { tokens: ['outfit1.base'] });
    const [main] = planAtlases('portraits', [hair, plain], palettes, 'scandi');
    expect(names(main!).map((n) => n.replace('living/', ''))).toEqual([
      'hair-5@hair1',
      'hair-5@hair2',
      'hair-5@hair3',
      'hair-5@hair4',
      'hair-5@hair5',
      'hair-5@hair6',
      'outfit-1@scandi',
    ]);
    expect(main?.lazy).toBe(false);
  });

  it('makes every room but the startup ones lazy', () => {
    const [main] = planAtlases('kitchen', assets, palettes, 'scandi');
    expect(main?.lazy).toBe(true);
  });

  it('gives the gallery every asset in every palette, the before layer once', () => {
    const gallery = planAtlases('living', assets, palettes, 'scandi', { gallery: true }).find(
      (a) => a.kind === 'gallery',
    );
    expect(names(gallery!)).toEqual([
      'living/cat@loft',
      'living/cat@scandi',
      'living/old@scandi',
      'living/sofa@loft',
      'living/sofa@scandi',
    ]);
  });
});

describe('build-art: living room', () => {
  it('builds every asset into the atlases, and a rebuild comes from the cache', async () => {
    const result = (await buildArt({ gallery: true })) as unknown as BuildResult;
    expect(result.warnings).toEqual([]);
    const { rooms } = result.manifest;
    expect(rooms.living!.textureScale).toBe(4);
    expect(rooms.ui!.textureScale).toBe(2);
    expect(rooms.portraits!.textureScale).toBe(2);

    const framesByAtlas = new Map<string, Set<string>>();
    for (const atlas of [...result.manifest.atlases, ...(result.manifest.gallery ?? [])]) {
      const file = result.files.find((f) => f.path === atlas.json)!;
      const json = JSON.parse(file.data.toString('utf8')) as {
        textures: {
          image: string;
          size: { w: number; h: number };
          frames: { filename: string; sourceSize: { w: number; h: number } }[];
        }[];
      };
      const names = new Set<string>();
      for (const [index, texture] of json.textures.entries()) {
        const page = result.files.find((f) => f.path.endsWith(texture.image))!;
        const meta = await sharp(page.data).metadata();
        expect([meta.width, meta.height]).toEqual([texture.size.w, texture.size.h]);
        expect(atlas.pages[index]?.width).toBe(texture.size.w);
        for (const frame of texture.frames) {
          names.add(frame.filename);
          // Every frame is rasterised at its room's scale: finer for the rooms the camera zooms.
          const [room = '', rest = ''] = frame.filename.split('/');
          const art = result.manifest.rooms[room]!;
          const asset = art.assets[rest.split('@')[0]!]!;
          expect(frame.sourceSize.w, frame.filename).toBe(asset.size[0] * art.textureScale);
          expect(frame.sourceSize.h, frame.filename).toBe(asset.size[1] * art.textureScale);
        }
      }
      framesByAtlas.set(atlas.key, names);
    }

    const palettes = loadPalettes();
    const recipePalettes = result.manifest.palettes.filter((p) => p.recipe).map((p) => p.id);
    expect(recipePalettes.length).toBeGreaterThan(0);
    for (const [id, asset] of Object.entries(result.manifest.rooms.living!.assets)) {
      const zoned = asset.zone !== null && asset.state !== 'before';
      // A part is built in its style's palette only (STYLE §13.7); a premium recipe part in the
      // recipe palettes only, each in the atlas of its palette and zone (STYLE §13.8).
      const wanted = !zoned
        ? [result.manifest.defaultPalette]
        : asset.premium
          ? recipePalettes
          : asset.kind === 'part'
            ? [asset.style!]
            : palettes.map((p) => p.id);
      for (const paletteId of wanted) {
        const name = frameName('living', id, paletteId);
        const atlas = result.manifest.atlases.find(
          (a) =>
            a.room === 'living' &&
            a.palettes.includes(paletteId) &&
            (a.zones.length === 0 || a.zones.includes(asset.zone!)),
        );
        expect(framesByAtlas.get(atlas!.key)?.has(name), name).toBe(true);
        if (asset.premium)
          expect(atlas!.key).toBe(
            `living-premium-${paletteId.replace(/^premium-/, '')}-${asset.zone}`,
          );
      }
    }

    // The manifest carries what the assemblers read (STYLE §12, §13).
    const living = result.manifest.rooms.living!.assets;
    expect(living['sofa-arms-loft-back']).toMatchObject({
      kind: 'part',
      part: 'arms',
      style: 'loft',
      pass: 'back',
      slotOrder: 2,
    });
    expect(living['light-stem-loft']?.provides).toEqual({ shadeDX: 40, shadeDZ: 112 });
    expect(result.manifest.palettes.every((p) => /^#[0-9a-f]{6}$/i.test(p.glow))).toBe(true);
    const portraits = result.manifest.rooms.portraits!;
    expect(portraits.startup).toBe(true);
    expect(portraits.assets['eyes-happy']).toMatchObject({
      kind: 'portrait-part',
      emotion: 'happy',
    });
    expect(portraits.assets['hair-1']?.colorways).toEqual([
      'hair1',
      'hair2',
      'hair3',
      'hair4',
      'hair5',
      'hair6',
    ]);
    expect(portraits.assets['skin-1']?.colorways).toBeNull();
    const button = result.manifest.rooms.ui!.assets['btn-primary']!;
    expect(button.nineSlice).toEqual([23, 0, 23, 0]);
    const hairFrames = framesByAtlas.get('portraits')!;
    expect(hairFrames.has('portraits/hair-1@hair6')).toBe(true);
    expect(hairFrames.has('portraits/hair-1@scandi')).toBe(false);

    // The hub is built with palettes of its own (STYLE §14): house palettes, not room styles.
    const hub = result.manifest.rooms.hub!;
    expect(hub.startup).toBe(true);
    expect(hub.textureScale).toBe(2);
    expect(hub.palettes).toEqual(['brick', 'sand', 'mint', 'sky', 'lemon', 'graphite']);
    expect(hub.defaultPalette).toBe('brick');
    expect(hub.assets['house-facade']?.points?.['window.0']).toHaveLength(2);
    const hubFrames = framesByAtlas.get('hub')!;
    // A part of the house exists in every house palette, a fixed asset in the default one only.
    // The room atlas holds the first house's palette; every other palette is a lazy atlas of its own.
    expect(hubFrames.has('hub/house-roof@brick')).toBe(true);
    expect(hubFrames.has('hub/house-roof@sand')).toBe(false);
    for (const palette of hub.palettes!.filter((p) => p !== 'brick')) {
      const atlas = result.manifest.atlases.find((a) => a.key === `hub-${palette}`);
      expect(atlas, palette).toMatchObject({ room: 'hub', lazy: true, palettes: [palette] });
      expect(framesByAtlas.get(`hub-${palette}`)?.has(`hub/house-roof@${palette}`)).toBe(true);
      expect(framesByAtlas.get(`hub-${palette}`)?.has('hub/lot@brick')).toBe(false);
    }
    expect(hubFrames.has('hub/lot@brick')).toBe(true);
    expect(hubFrames.has('hub/lot@sky')).toBe(false);
    expect(framesByAtlas.has('gallery-hub')).toBe(true);

    // World themes (STYLE §17): 5 themes x 6 facades, each an atlas with the whole scene and the decor.
    expect(Object.keys(hub.themes!).sort()).toEqual([
      'halloween',
      'kawaii',
      'night',
      'sunset',
      'winter',
    ]);
    for (const [theme, { palettes: ids, decor }] of Object.entries(hub.themes!)) {
      expect(ids).toEqual(hub.palettes!.map((facade) => `${theme}-${facade}`));
      expect(decor.length).toBeGreaterThan(0);
      for (const id of ids) {
        const frames = framesByAtlas.get(`hub-${id}`)!;
        expect(frames.has(`hub/sky@${id}`), id).toBe(true);
        expect(frames.has(`hub/house-roof@${id}`), id).toBe(true);
        expect(frames.has(`hub/gift-box-closed@${id}`), id).toBe(true);
        expect(frames.has(`hub/${decor[0]}@${id}`), id).toBe(true);
        expect(frames.has(`hub/icon-house@${id}`), id).toBe(false);
      }
    }
    expect(hub.assets['sky']?.themed).toBe(true);
    expect(hub.assets['icon-house']?.themed).toBe(false);
    expect(hub.assets['decor-night-moon']).toMatchObject({ themed: true, theme: 'night' });

    const again = await buildArt({ gallery: true, cache: new Cache() });
    expect(again.stats.cacheMisses).toBe(0);
  }, 600_000);
});
