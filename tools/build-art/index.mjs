// 3.2: art/src + art/palettes -> atlases + manifest. Pure function of the sources: returns the files to
// emit, never writes outside the cache. The Vite plugin and the CLI decide where the files go.
import {
  DEFAULT_PALETTE,
  HAIR_COLORS,
  HAIR_MATERIAL,
  PALETTE_ATLAS_ROOMS,
  PALETTE_ORDER,
  packOptionsFor,
  PIPELINE_VERSION,
  PREMIUM_PALETTES_DIR,
  STARTUP_ROOMS,
  textureScaleOf,
  THEME_UNTHEMED,
  THEMES_DIR,
  WEBP_OPTIONS,
} from './config.mjs';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { ATLAS_FORMAT, packAtlas } from './atlas.mjs';

/** Materials whose base colours stand for a style in the catalog: its floor, walls and main fabric. */
const SWATCH_MATERIALS = ['floor', 'wall', 'sofa'];
import { Cache, sha1 } from './cache.mjs';
import { applyPalette } from './palette.mjs';
import { rasterize } from './raster.mjs';
import {
  checkPalette,
  listRooms,
  loadPalettes,
  loadRoom,
  loadRoomPalettes,
  loadTokens,
} from './source.mjs';

export class ArtBuildError extends Error {
  constructor(errors) {
    super(`art build failed:\n${errors.map((e) => `  - ${e}`).join('\n')}`);
    this.errors = errors;
  }
}

/** Frame name in the atlas, e.g. "living/sofa@loft" (PLAN Ф3.2). */
export const frameName = (room, assetId, paletteId) => `${room}/${assetId}@${paletteId}`;

/** Only zone items of the "after" state change with the player's choice; the rest uses the default palette. */
export const variesByPalette = (meta) => meta.zone != null && meta.state !== 'before';

/** Hair colours a part is built in, or null: parts that use the `hairc` material (STYLE §12). */
export const colorwaysOf = (meta) =>
  (meta.tokens ?? []).some((token) => token.startsWith(`${HAIR_MATERIAL}.`)) ? HAIR_COLORS : null;

/**
 * Palettes a zone asset is built in. A part belongs to one style (STYLE §13.1) and only a recipe
 * of that style uses it, so it is built in that style's palette alone (STYLE §13.7); everything
 * else that varies, companions included, is built in all of them.
 */
const palettesOf = (meta, ids) =>
  meta.kind === 'part' && meta.style ? ids.filter((id) => id === meta.style) : ids;

/** A premium recipe part (STYLE §13.8): it belongs to a client style but is built in the recipe palettes only. */
const isPremiumPart = (meta) => meta.premium === true;

/** The default palette with `hairc` set to the colour `id` (hair1…hair6) of that same palette. */
const hairPalette = (palette, id) => ({
  ...palette,
  id: `${palette.id}+${id}`,
  materials: { ...palette.materials, [HAIR_MATERIAL]: palette.materials[id] },
});

const short = (data) => sha1(data).slice(0, 8);

/**
 * Which frames go to which atlas. Pure: no I/O, covered by tests.
 *
 * Palettes with `ad` are the premium ones. `recipe` marks the four of the premium recipes (STYLE
 * §13.8). A room gets them only when it has premium recipe parts, so the other rooms keep the
 * atlases they had. A premium recipe part is built in the recipe palettes alone, and each recipe
 * palette and zone is an atlas of its own (`<room>-premium-<name>-<zone>`): the game draws a
 * premium item in one palette and one zone, so it loads that zone's frames, not the room's four
 * palettes. A companion of a zone (hob, sink) is built in every palette it can be drawn in and
 * goes with its zone.
 *
 * @param {{ gallery?: boolean, themes?: { theme: string, palettes: { id: string }[], decor: any[] }[] }} [options]
 */
export function planAtlases(
  room,
  assets,
  palettes,
  defaultPalette,
  { gallery = false, themes = /** @type {any[]} */ ([]) } = {},
) {
  const game = palettes.filter((p) => !p.ad).map((p) => p.id);
  const hasRecipes = assets.some((a) => isPremiumPart(a.meta));
  const recipePalettes = palettes.filter((p) => p.ad && p.recipe).map((p) => p.id);
  const startup = STARTUP_ROOMS.includes(room);
  const atlas = (key, lazy, kind, pairs, zone = null) => ({
    key,
    room,
    lazy,
    kind,
    frames: pairs,
    zone,
  });
  const pairsFor = (ids) =>
    assets.flatMap((a) => {
      if (!variesByPalette(a.meta)) return [];
      // A premium recipe part has the client's style but is built in the recipe palettes only.
      if (isPremiumPart(a.meta))
        return ids
          .filter((id) => recipePalettes.includes(id))
          .map((palette) => ({ asset: a, palette }));
      return palettesOf(a.meta, ids).map((palette) => ({ asset: a, palette }));
    });

  // Hair-coloured parts exist in their colours only; the plain default-palette frame is not built.
  const fixed = assets
    .filter((a) => !variesByPalette(a.meta))
    .flatMap((asset) =>
      (colorwaysOf(asset.meta) ?? [defaultPalette]).map((palette) => ({ asset, palette })),
    );
  // A room in PALETTE_ATLAS_ROOMS keeps only the default palette in its atlas; each other palette
  // is a lazy atlas of the frames that change with it.
  const split = PALETTE_ATLAS_ROOMS.includes(room);
  const inRoomAtlas = split ? game.filter((id) => id === defaultPalette) : game;
  const plan = [atlas(room, !startup, 'game', [...fixed, ...pairsFor(inRoomAtlas)])];
  if (split) {
    for (const id of game.filter((p) => p !== defaultPalette)) {
      plan.push(atlas(`${room}-${id}`, true, 'game', pairsFor([id])));
    }
  }
  if (hasRecipes) {
    for (const id of recipePalettes) {
      const name = id.replace(/^premium-/, '');
      const pairs = pairsFor([id]);
      for (const zone of [...new Set(pairs.map((p) => p.asset.meta.zone))].sort()) {
        const own = pairs.filter((p) => p.asset.meta.zone === zone);
        plan.push(atlas(`${room}-premium-${name}-${zone}`, true, 'game', own, zone));
      }
    }
  }

  // A world theme (STYLE §17): per facade palette one lazy atlas of the whole scene in that palette,
  // the decor of the theme with it. Interface icons stay where they are.
  for (const { theme, palettes: own, decor } of themes) {
    const scene = assets.filter((a) => !THEME_UNTHEMED.includes(a.id));
    for (const palette of own) {
      const pairs = [...scene, ...decor.filter((a) => a.meta.theme === theme)].map((asset) => ({
        asset,
        palette: palette.id,
      }));
      plan.push(atlas(`${room}-${palette.id}`, true, 'game', pairs));
    }
  }

  if (gallery) {
    // The art check needs every item in every palette, including items the game never recolours.
    // Premium recipe parts stay out: they have an atlas per palette in the game (~85 MB of textures
    // each) and the gallery reads those on demand instead of four copies at once.
    const plain = palettes.filter((p) => !p.recipe);
    const everything = assets
      .filter((a) => !isPremiumPart(a.meta))
      .flatMap((a) =>
        a.meta.state === 'before'
          ? [{ asset: a, palette: defaultPalette }]
          : plain.map((p) => ({ asset: a, palette: p.id })),
      );
    plan.push(atlas(`gallery-${room}`, false, 'gallery', everything));
  }
  return plan.filter((a) => a.frames.length);
}

/**
 * @param {object} [options]
 * @param {boolean} [options.gallery] also build the all-assets x all-palettes atlas (dev and preview only)
 * @param {Cache} [options.cache]
 */
export async function buildArt({ gallery = false, cache = new Cache() } = {}) {
  const started = Date.now();
  const tokens = loadTokens();
  // Order from STYLE §5; palettes that are not listed there follow alphabetically.
  const rank = (id) =>
    PALETTE_ORDER.includes(id) ? PALETTE_ORDER.indexOf(id) : PALETTE_ORDER.length;
  const recipePalettes = existsSync(PREMIUM_PALETTES_DIR)
    ? loadPalettes(PREMIUM_PALETTES_DIR).map((p) => ({ ...p, recipe: true }))
    : [];
  const palettes = [...loadPalettes(), ...recipePalettes].sort(
    (a, b) => rank(a.id) - rank(b.id) || a.id.localeCompare(b.id),
  );
  const errors = [...tokens.errors];
  for (const palette of palettes) errors.push(...checkPalette(palette, tokens));
  if (!palettes.some((p) => p.id === DEFAULT_PALETTE)) {
    errors.push(`default palette "${DEFAULT_PALETTE}" is not in art/palettes`);
  }

  const defaultPalette = palettes.find((p) => p.id === DEFAULT_PALETTE);
  // The shared tokens and palettes, or the room's own (`art/src/<room>/palettes/`).
  const shared = { tokens, palettes, defaultPalette, local: false };
  const setOf = new Map();

  const warnings = [];
  const rooms = new Map();
  for (const room of listRooms()) {
    const own = loadRoomPalettes(room);
    let set = shared;
    if (own) {
      errors.push(...own.tokens.errors.map((e) => `${room}/${e}`));
      for (const palette of own.palettes) {
        errors.push(...checkPalette(palette, own.tokens).map((e) => `${room}/${e}`));
      }
      const chosen = own.palettes.find((p) => p.id === own.defaultPalette);
      if (!chosen)
        errors.push(`${room}: default palette "${own.defaultPalette}" is not in its palettes/`);
      set = {
        tokens: own.tokens,
        palettes: own.palettes,
        defaultPalette: chosen,
        local: true,
        themes: [],
      };
      // World themes (STYLE §17): their palettes and decor are checked like the room's own.
      for (const { theme, palettes: themed } of own.themes) {
        for (const palette of themed) {
          errors.push(...checkPalette(palette, own.tokens).map((e) => `${room}/${theme}/${e}`));
        }
        const decor = loadRoom(room, own.tokens, undefined, join(THEMES_DIR, theme));
        errors.push(...decor.errors.map((e) => `${theme}: ${e}`));
        warnings.push(...decor.warnings);
        set.themes.push({ theme, palettes: themed, decor: decor.assets });
      }
    }
    setOf.set(room, set);
    const loaded = loadRoom(room, set.tokens);
    errors.push(...loaded.errors);
    warnings.push(...loaded.warnings);
    rooms.set(room, loaded.assets);
  }
  if (errors.length) throw new ArtBuildError(errors);

  // STYLE §9: the "before" layer does not depend on the palette; it is drawn once, in the default one.
  for (const [room, assets] of rooms) {
    const set = setOf.get(room);
    for (const { id, svg } of assets.filter((a) => a.meta.state === 'before')) {
      const variants = new Set(set.palettes.map((p) => applyPalette(svg, set.tokens, p)));
      if (variants.size > 1)
        warnings.push(`${room}/${id}: "before" asset differs between palettes`);
    }
  }

  // A frame's palette id is a palette, or a hair colour (hair1…hair6) on top of the default one.
  const paletteById = (set, id) =>
    HAIR_COLORS.includes(id)
      ? hairPalette(set.defaultPalette, id)
      : (set.palettes.find((p) => p.id === id) ??
        set.themes?.flatMap((t) => t.palettes).find((p) => p.id === id));
  const rasterKeys = new Map();
  const getRaster = async ({ asset, palette }) => {
    const set = setOf.get(asset.room);
    const svg = applyPalette(asset.svg, set.tokens, paletteById(set, palette));
    const scale = textureScaleOf(asset.room);
    const key = sha1(`${PIPELINE_VERSION}|${scale}|${svg}`);
    const png = await cache.getOrCreate('raster', key, 'png', () => {
      const out = rasterize(svg, scale);
      const [w, h] = asset.meta.size;
      if (out.width !== w * scale || out.height !== h * scale) {
        throw new ArtBuildError([
          `${asset.room}/${asset.id}: raster ${out.width}x${out.height}, expected ${w * scale}x${h * scale}`,
        ]);
      }
      return out.png;
    });
    rasterKeys.set(frameName(asset.room, asset.id, palette), key);
    return png;
  };

  const files = [];
  const atlases = [];
  for (const [room, assets] of rooms) {
    const set = setOf.get(room);
    for (const plan of planAtlases(room, assets, set.palettes, set.defaultPalette.id, {
      gallery,
      themes: set.themes ?? [],
    })) {
      const frames = [];
      for (const pair of plan.frames) {
        frames.push({
          name: frameName(room, pair.asset.id, pair.palette),
          png: await getRaster(pair),
        });
      }
      const atlasKey = sha1(
        JSON.stringify([
          PIPELINE_VERSION,
          ATLAS_FORMAT,
          packOptionsFor(plan.key),
          WEBP_OPTIONS,
          frames.map((f) => [f.name, rasterKeys.get(f.name)]),
        ]),
      );
      const packed = JSON.parse(
        (
          await cache.getOrCreate('atlas', atlasKey, 'json', async () => {
            const out = await packAtlas(plan.key, frames);
            return Buffer.from(
              JSON.stringify({
                json: out.json,
                pages: out.pages.map((p) => ({ name: p.name, webp: p.webp.toString('base64') })),
              }),
            );
          })
        ).toString('utf8'),
      );

      const dir = plan.lazy ? 'lazy/art' : 'art';
      const pages = packed.pages.map((page, index) => {
        const data = Buffer.from(page.webp, 'base64');
        const file = `${plan.key}-${index}.${short(data)}.webp`;
        files.push({ path: `${dir}/${file}`, data });
        packed.json.textures[index].image = file;
        return { file: `${dir}/${file}`, bytes: data.length };
      });
      const jsonData = Buffer.from(JSON.stringify(packed.json));
      const jsonPath = `${dir}/${plan.key}.${short(jsonData)}.json`;
      files.push({ path: jsonPath, data: jsonData });

      const bytes = pages.reduce((sum, p) => sum + p.bytes, 0) + jsonData.length;
      atlases.push({
        key: plan.key,
        room,
        kind: plan.kind,
        lazy: plan.lazy,
        json: jsonPath,
        pages: packed.json.textures.map((t, i) => ({
          ...pages[i],
          width: t.size.w,
          height: t.size.h,
        })),
        frames: plan.frames.length,
        palettes: [...new Set(plan.frames.map((f) => f.palette))],
        // Zones of a premium recipe atlas (one each); a room atlas serves every zone, so it lists none.
        zones: plan.zone ? [plan.zone] : [],
        bytes,
      });
    }
  }

  const manifest = {
    version: 1,
    palettes: palettes.map(({ id, name, ad, recipe, materials }) => ({
      id,
      name,
      ad,
      recipe: recipe === true,
      glow: materials.glow.base,
      // Р8d: the colour samples of the style on the landscape catalog's rows (STYLE §21.8).
      swatches: SWATCH_MATERIALS.flatMap((m) => (materials[m] ? [materials[m].base] : [])),
    })),
    defaultPalette: defaultPalette.id,
    rooms: Object.fromEntries(
      [...rooms].map(([room, assets]) => [
        room,
        {
          startup: STARTUP_ROOMS.includes(room),
          textureScale: textureScaleOf(room),
          // Rooms with palettes of their own (the hub) say which, the others use the manifest's.
          ...(setOf.get(room).local
            ? {
                palettes: setOf.get(room).palettes.map((p) => p.id),
                defaultPalette: setOf.get(room).defaultPalette.id,
              }
            : {}),
          ...(setOf.get(room).themes?.length
            ? {
                themes: Object.fromEntries(
                  setOf.get(room).themes.map(({ theme, palettes: own, decor }) => [
                    theme,
                    {
                      palettes: own.map((p) => p.id),
                      decor: decor.map((a) => a.id),
                      // The ground behind the scene and the lit window of the theme (STYLE §17.1).
                      field: own[0].base.field,
                      veil: own[0].base.glasslit,
                    },
                  ]),
                ),
              }
            : {}),
          assets: Object.fromEntries([
            ...assets.map((a) => [a.id, manifestAsset(a.meta, themedIn(setOf.get(room), a))]),
            ...(setOf.get(room).themes ?? []).flatMap(({ decor }) =>
              decor.map((a) => [a.id, manifestAsset(a.meta, true)]),
            ),
          ]),
        },
      ]),
    ),
    atlases: atlases.filter((a) => a.kind === 'game').map(stripKind),
    ...(gallery ? { gallery: atlases.filter((a) => a.kind === 'gallery').map(stripKind) } : {}),
  };
  files.push({ path: 'art/manifest.json', data: Buffer.from(JSON.stringify(manifest)) });

  return {
    files,
    manifest,
    atlases,
    warnings,
    stats: { ms: Date.now() - started, cacheHits: cache.hits, cacheMisses: cache.misses },
  };
}

/** A piece of a room with world themes that the themes recolour (all but the interface icons). */
const themedIn = (set, asset) =>
  (set.themes?.length ?? 0) > 0 && !THEME_UNTHEMED.includes(asset.id);

// `kind` only routes an atlas into the game or gallery list of the manifest.
const stripKind = (atlas) =>
  Object.fromEntries(Object.entries(atlas).filter(([key]) => key !== 'kind'));

/** What the runtime needs from a *.meta.json to build the scene; tokens and file names stay behind. */
function manifestAsset(meta, themed = false) {
  return {
    // A world theme recolours the piece (STYLE §17); `theme` names the theme a decor piece belongs to.
    themed,
    theme: meta.theme ?? null,
    state: meta.state,
    layer: meta.layer,
    zone: meta.zone,
    order: meta.order,
    sortKey: meta.sortKey,
    size: meta.size,
    anchor: meta.anchor,
    place: meta.place,
    plane: meta.plane,
    footprint: meta.footprint,
    animation: meta.animation,
    interaction: meta.interaction,
    // Parts (STYLE §12, §13): furniture details, portrait parts and UI pieces.
    kind: meta.kind ?? null,
    part: meta.part ?? null,
    style: meta.style ?? null,
    slotOrder: meta.slotOrder ?? null,
    pass: meta.pass ?? null,
    // Recipe of a furniture part: `pa` | `pb` premium (STYLE §13.8), `b` recipe B, `a` + `variant` 2 a
    // second form of a slot of recipe A (§13.9); a plain recipe-A part has none.
    premium: meta.premium === true,
    recipe: meta.recipe ?? null,
    variant: meta.variant ?? null,
    provides: meta.provides ?? null,
    emotion: meta.emotion ?? null,
    nineSlice: meta.nineSlice ?? null,
    colorways: colorwaysOf(meta),
    // Attachment points of a house part (STYLE §14): name -> [x, y] against the anchor, base px.
    points: meta.points ?? null,
    // How the generator picks a house part (STYLE §14.2): form, body, side of the chimney, what a
    // chimney sits on, the curtain style a finished window shows.
    form: meta.form ?? null,
    body: meta.body ?? null,
    seat: meta.seat ?? null,
    attach: meta.attach ?? null,
    look: meta.look ?? null,
  };
}
