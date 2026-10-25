// Packs PNG frames into atlas pages (free-tex-packer-core, T6) and converts the pages to WebP (sharp).
import packer from 'free-tex-packer-core';
import sharp from 'sharp';
import { packOptionsFor, WEBP_OPTIONS } from './config.mjs';

const { packAsync } = packer;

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
  for (const page of pngPages) {
    const stem = page.name.replace(/\.png$/, '');
    const webp = await sharp(page.buffer).webp(WEBP_OPTIONS).toBuffer();
    pages.push({ name: `${stem}.webp`, webp });
  }
  for (const texture of textures) {
    texture.image = texture.image.replace(/\.png$/, '.webp');
    texture.format = 'RGBA8888';
  }
  return { pages, json: { textures } };
}
