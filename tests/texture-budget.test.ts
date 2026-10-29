import { describe, expect, it } from 'vitest';
import type { ArtManifest } from '../src/presentation/art-manifest';
import { staleRoomAtlases } from '../src/presentation/texture-budget';

const atlas = (key: string, room: string) => ({ key, room });
const manifest = {
  atlases: [
    atlas('living', 'living'),
    atlas('living-premium-gold-sofa', 'living'),
    atlas('kitchen', 'kitchen'),
    atlas('bedroom', 'bedroom'),
    atlas('hub', 'hub'),
    atlas('ui', 'ui'),
    atlas('clean', 'clean'),
  ],
} as unknown as ArtManifest;
const rooms = new Set(['living', 'kitchen', 'bedroom', 'bathroom']);
const inMemory = (...keys: string[]) => {
  const set = new Set(keys.map((k) => `atlas:${k}`));
  return (textureKey: string) => set.has(textureKey);
};

describe('staleRoomAtlases', () => {
  it('lists the resident atlases of rooms the next room does not use, premium ones too', () => {
    const resident = inMemory('living', 'living-premium-gold-sofa', 'kitchen', 'hub', 'ui');
    expect(staleRoomAtlases(manifest, rooms, resident, new Set(['kitchen', 'clean']))).toEqual([
      'living',
      'living-premium-gold-sofa',
    ]);
  });

  it('never touches the hub, the UI or the shared effects', () => {
    const resident = inMemory('hub', 'ui', 'clean');
    expect(staleRoomAtlases(manifest, rooms, resident, new Set())).toEqual([]);
  });

  it('skips what is not in memory and what the room keeps', () => {
    expect(staleRoomAtlases(manifest, rooms, inMemory('kitchen'), new Set(['kitchen']))).toEqual(
      [],
    );
    expect(staleRoomAtlases(manifest, rooms, inMemory(), new Set())).toEqual([]);
  });
});
