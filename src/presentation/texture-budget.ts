import type Phaser from 'phaser';
import { atlasTextureKey, type ArtManifest } from './art-manifest';

/**
 * Atlases of the rooms that are in memory and that the room about to be drawn does not use. A room
 * atlas is about 120 MB of pixels on the phone (T9: textures ×4), so one room stays, not all four.
 * `roomIds` names the room types: the hub, portraits, UI and shared effects atlases are not theirs.
 */
export function staleRoomAtlases(
  manifest: ArtManifest,
  roomIds: ReadonlySet<string>,
  isResident: (textureKey: string) => boolean,
  keep: ReadonlySet<string>,
): string[] {
  return manifest.atlases
    .filter((atlas) => roomIds.has(atlas.room) && !keep.has(atlas.key))
    .filter((atlas) => isResident(atlasTextureKey(atlas.key)))
    .map((atlas) => atlas.key);
}

/** Pixels the textures hold in video memory, in megabytes: width × height × 4 per page (an estimate). */
export function textureMegabytes(textures: Phaser.Textures.TextureManager): number {
  let bytes = 0;
  for (const texture of Object.values(textures.list)) {
    for (const source of texture.source) bytes += source.width * source.height * 4;
  }
  return bytes / 1e6;
}
