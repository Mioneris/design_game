// Packs PNG frames into atlas pages (free-tex-packer-core, T6) and converts the pages to WebP (sharp).
import packer from 'free-tex-packer-core';
import sharp from 'sharp';
import { packOptionsFor, WEBP_OPTIONS } from './config.mjs';

const { packAsync } = packer;

/**
 * Bump when the pages change without a change of the frames or of the packer options (part of the
 * atlas's cache key). 2: the extruded border is redrawn here (R8d, see `extrudeFrames`).
 */
export const ATLAS_FORMAT = 2;

/**
 * free-tex-packer-core 0.3.9 draws the extruded border wrong: it composites the frame's edge over
 * the whole picture shrunk to one pixel, so where the edge is transparent the border is the
 * picture's average colour at about half alpha, a faint box around every trimmed piece. At a
 * texel-to-pixel ratio of 1 (the portrait canvas before Р8a) it was never sampled; at the ratios
 * of the frame camera (0.5, 0.8, 1.2…) linear filtering reads it as 1 px lines along the pieces.
 * Here the border is drawn again from the frame's own edge pixels, as extrude means.
 */
function extrudeFrames(raw, width, height, frames, extrude) {
  const at = (x, y) => (y * width + x) * 4;
  const copy = (fx, fy, tx, ty) => {
    if (tx < 0 || ty < 0 || tx >= width || ty >= height) return;
    const from = at(fx, fy);
    const to = at(tx, ty);
    for (let c = 0; c < 4; c++) raw[to + c] = raw[from + c];
  };
  for (const { frame } of frames) {
    const { x, y, w, h } = frame;
    for (let e = 1; e <= extrude; e++) {
      for (let i = -e; i < w + e; i++) {
        const fx = Math.min(Math.max(x + i, x), x + w - 1);
        copy(fx, y, x + i, y - e);
        copy(fx, y + h - 1, x + i, y + h - 1 + e);
      }
      for (let j = 0; j < h; j++) {
        copy(x, y + j, x - e, y + j);
        copy(x + w - 1, y + j, x + w - 1 + e, y + j);
      }
    }
  }
}

/**
 * @param {string} key atlas key, also the file stem
 * @param {{ name: string, png: Buffer }[]} frames name is the full frame name, e.g. "living/sofa@loft"
 * @returns {Promise<{ pages: { name: string, webp: Buffer }[], json: object }>}
 */
export async function packAtlas(key, frames) {
  const files = await packAsync(
    frames.map(({ name, png }) => ({ path: `${name}.png`, contents: png })),
    { ...packOptionsFor(key), textureName: key },
  );

  const pngPages = files.filter((file) => file.name.endsWith('.png'));
  const jsonFiles = files.filter((file) => file.name.endsWith('.json'));
  if (!pngPages.length) throw new Error(`atlas ${key}: packer returned no pages`);

  // Several pages come with several JSON files (one `textures` entry each): merge into one multiatlas.
  const textures = [];
  for (const file of jsonFiles) textures.push(...JSON.parse(file.buffer.toString('utf8')).textures);

  const pages = [];
  const { extrude = 0 } = packOptionsFor(key);
  for (const page of pngPages) {
    const stem = page.name.replace(/\.png$/, '');
    let picture = sharp(page.buffer);
    if (extrude > 0) {
      const texture = textures.find((t) => t.image === page.name);
      if (!texture) throw new Error(`atlas ${key}: no frames for page ${page.name}`);
      if (texture.frames.some((f) => f.rotated)) throw new Error(`atlas ${key}: rotated frame`);
      const { data, info } = await picture
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      extrudeFrames(data, info.width, info.height, texture.frames, extrude);
      picture = sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } });
    }
    const webp = await picture.webp(WEBP_OPTIONS).toBuffer();
    pages.push({ name: `${stem}.webp`, webp });
  }
  for (const texture of textures) {
    texture.image = texture.image.replace(/\.png$/, '.webp');
    texture.format = 'RGBA8888';
  }
  return { pages, json: { textures } };
}
