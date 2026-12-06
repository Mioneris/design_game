import type { StyleId } from '../domain/ids';
import type { ArtManifest } from './art-manifest';

/**
 * The colour samples of a style on the landscape catalog's rows (STYLE §21.8: three samples of
 * 22 px, drawn by code): the floor, the walls and the main fabric of the style's palette, as
 * build-art writes them into the art manifest. None for a style without a palette of its own.
 */
export function styleSwatches(manifest: ArtManifest, style: StyleId): readonly number[] {
  const palette = manifest.palettes.find((p) => p.id === style);
  return (palette?.swatches ?? []).map((value) => Number.parseInt(value.replace('#', ''), 16));
}
