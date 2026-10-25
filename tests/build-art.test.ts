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

describe('build-art: atlas plan', () => {
  const palettes = [
    { id: 'scandi', ad: false },
    { id: 'loft', ad: false },
    { id: 'premium', ad: true },
  ];
  const asset = (id: string, zone: string | null, state: string) => ({
    id,
    room: 'living',
    svg: '',
    meta: { id, zone, state },
  });
  const assets = [
    asset('sofa', 'sofa', 'after'),
    asset('cat', null, 'after'),
    asset('old', 'sofa', 'before'),
  ];
  type Pair = { asset: { id: string }; palette: string };
  const names = (plan: { frames: Pair[] }) =>
    plan.frames.map((f) => frameName('living', f.asset.id, f.palette)).sort();

  it('splits zone palettes, fixed items and the lazy premium atlas', () => {
    const [main, premium] = planAtlases('living', assets, palettes, 'scandi');
    expect(main?.lazy).toBe(false);
    expect(names(main!)).toEqual([
      'living/cat@scandi',
      'living/old@scandi',
      'living/sofa@loft',
      'living/sofa@scandi',
    ]);
    expect(premium?.key).toBe('living-premium');
    expect(premium?.lazy).toBe(true);
    expect(names(premium!)).toEqual(['living/sofa@premium']);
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
      'living/cat@premium',
      'living/cat@scandi',
      'living/old@scandi',
      'living/sofa@loft',
      'living/sofa@premium',
      'living/sofa@scandi',
    ]);
  });
});

describe('build-art: living room', () => {
  it('builds every asset into the atlases, and a rebuild comes from the cache', async () => {
    const result = (await buildArt({ gallery: true })) as unknown as BuildResult;
    expect(result.warnings).toEqual([]);

    const framesByAtlas = new Map<string, Set<string>>();
    for (const atlas of [...result.manifest.atlases, ...(result.manifest.gallery ?? [])]) {
      const file = result.files.find((f) => f.path === atlas.json)!;
      const json = JSON.parse(file.data.toString('utf8')) as {
        textures: {
          image: string;
          size: { w: number; h: number };
          frames: { filename: string }[];
        }[];
      };
      const names = new Set<string>();
      for (const [index, texture] of json.textures.entries()) {
        const page = result.files.find((f) => f.path.endsWith(texture.image))!;
        const meta = await sharp(page.data).metadata();
        expect([meta.width, meta.height]).toEqual([texture.size.w, texture.size.h]);
        expect(atlas.pages[index]?.width).toBe(texture.size.w);
        for (const frame of texture.frames) names.add(frame.filename);
      }
      framesByAtlas.set(atlas.key, names);
    }

    const palettes = loadPalettes();
    for (const [id, asset] of Object.entries(result.manifest.rooms.living!.assets)) {
      const zoned = asset.zone !== null && asset.state !== 'before';
      const wanted = zoned ? palettes.map((p) => p.id) : [result.manifest.defaultPalette];
      for (const paletteId of wanted) {
        const name = frameName('living', id, paletteId);
        const atlas = result.manifest.atlases.find((a) => a.palettes.includes(paletteId));
        expect(framesByAtlas.get(atlas!.key)?.has(name), name).toBe(true);
      }
    }

    const again = await buildArt({ gallery: true, cache: new Cache() });
    expect(again.stats.cacheMisses).toBe(0);
  }, 120_000);
});
