import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { STARTUP_ROOMS } from '../tools/build-art/config.mjs';
import soundsJson from '../src/content/sounds.json';
import { FX_PIECES, fxRoomOf } from '../src/presentation/clean-fx-math';

const metaOf = (id: string): { layer: string; room: string; state: string } => {
  const path = `art/src/${fxRoomOf(id)}/${id}.meta.json`;
  expect(existsSync(path), `${path} is missing`).toBe(true);
  return JSON.parse(readFileSync(path, 'utf8'));
};

describe('the drawn effects of the cleaning (STYLE §16)', () => {
  it('are the 49 pieces of the reference, each a file of the art', () => {
    expect(FX_PIECES).toHaveLength(49);
    expect(new Set(FX_PIECES).size).toBe(49);
    for (const id of FX_PIECES) expect(metaOf(id).layer).toBe('fx');
  });

  it('tile effects come from the bathroom, the rest from the shared clean room', () => {
    expect(FX_PIECES.filter((id) => fxRoomOf(id) === 'bathroom')).toHaveLength(17);
    expect(FX_PIECES.filter((id) => fxRoomOf(id) === 'clean')).toHaveLength(32);
  });

  it('are in lazy atlases: the start of the game does not grow', () => {
    expect(STARTUP_ROOMS).not.toContain('clean');
    expect(STARTUP_ROOMS).not.toContain('bathroom');
  });
});

describe('the sounds of the tearing (Ф10.7b)', () => {
  const { sounds } = soundsJson;

  it('tile, paper and boards have a sound each, with a take per format', () => {
    for (const key of ['tileBreak', 'paperTear', 'boardSnap'] as const) {
      const spec = sounds[key];
      expect(spec.variants.length).toBeGreaterThan(0);
      for (const take of spec.variants) {
        expect(take).toHaveLength(2);
        expect(
          existsSync(`audio/src/${take[0]!.replace(/^audio\//, '').replace(/\.ogg$/, '')}.ogg`),
        ).toBe(true);
      }
    }
  });

  it('every file of the new packs says its licence', () => {
    for (const pack of ['oga-breaking-sfx', 'oga-paper-sounds', 'oga-sfx-100']) {
      expect(readFileSync(`audio/src/${pack}/LICENSE.txt`, 'utf8')).toContain('CC0');
    }
    for (const pack of ['pixabay-sfx', 'pixabay-music']) {
      expect(readFileSync(`audio/src/${pack}/LICENSE.txt`, 'utf8')).toContain(
        'Pixabay Content License',
      );
    }
  });
});
