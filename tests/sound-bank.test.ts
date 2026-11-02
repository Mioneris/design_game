import { describe, expect, it } from 'vitest';
import {
  pickTake,
  playParams,
  SOUND_TUNING,
  SoundBank,
  type SoundSpec,
} from '../src/application/sound-bank';
import { loadSounds } from '../src/content';

const spec = (patch: Partial<SoundSpec> = {}): SoundSpec => ({
  bus: 'sfx',
  variants: [['a.ogg', 'a.m4a']],
  volume: 0.5,
  detune: -100,
  pitchSpread: 85,
  volumeSpread: 0.1,
  minGapMs: 0,
  duckMs: 0,
  loop: false,
  ...patch,
});

describe('pickTake', () => {
  it('never repeats the previous take when there is a choice', () => {
    for (let i = 0; i < 200; i++) {
      const last = i % 3;
      expect(pickTake(3, last, () => Math.random())).not.toBe(last);
    }
  });

  it('covers every take and stays in range', () => {
    const seen = new Set<number>();
    for (let i = 0; i < 200; i++) seen.add(pickTake(3, null, () => Math.random()));
    expect([...seen].sort()).toEqual([0, 1, 2]);
  });

  it('a single take is always take 0', () => {
    expect(pickTake(1, 0, () => 0.9)).toBe(0);
  });
});

describe('playParams', () => {
  it('stays inside the spread round the spec', () => {
    for (const r of [0, 0.25, 0.5, 0.999]) {
      const { volume, detune } = playParams(spec(), 30, () => r);
      expect(volume).toBeGreaterThanOrEqual(0.5 * 0.9 - 1e-9);
      expect(volume).toBeLessThanOrEqual(0.5 * 1.1 + 1e-9);
      expect(detune).toBeGreaterThanOrEqual(-100 + 30 - 85 - 1e-9);
      expect(detune).toBeLessThanOrEqual(-100 + 30 + 85 + 1e-9);
    }
  });

  it('never goes above full volume', () => {
    expect(playParams(spec({ volume: 1 }), 0, () => 0.99).volume).toBe(1);
  });

  it('is exactly the spec when there is no spread', () => {
    expect(playParams(spec({ pitchSpread: 0, volumeSpread: 0 }), 0, () => 0.3)).toEqual({
      volume: 0.5,
      detune: -100,
    });
  });
});

describe('SoundBank', () => {
  const bank = () => new SoundBank(loadSounds());

  it('clamps the sliders to their range', () => {
    const b = bank();
    b.tune('tap', 'volume', 3);
    expect(b.get('tap').volume).toBe(SOUND_TUNING.volume.max);
    b.tune('tap', 'detune', -5000);
    expect(b.get('tap').detune).toBe(SOUND_TUNING.detune.min);
    b.setBusLevel('music', -1);
    expect(b.mixer.music).toBe(0);
  });

  it('reports only what was moved from the content', () => {
    const b = bank();
    expect(b.tuned()).toEqual({});
    b.tune('tap', 'volume', 0.4);
    b.setBusLevel('sfx', 0.5);
    expect(b.tuned()).toEqual({ tap: { volume: 0.4 }, mixer: { sfx: 0.5 } });
  });

  it('looks up the placing sound of a zone', () => {
    expect(bank().placeSound('sofa')).toBe('place.soft');
    expect(bank().placeSound('nowhere')).toBeNull();
  });
});

describe('content/sounds.json', () => {
  const { sounds } = loadSounds();

  it('every take lists an Ogg and the M4A of the same recording', () => {
    for (const [key, sound] of Object.entries(sounds)) {
      for (const [first, m4a] of sound.variants) {
        const ogg = first ?? '';
        expect(ogg.endsWith('.ogg'), key).toBe(true);
        expect(m4a, key).toBe(ogg.replace(/\.ogg$/, '.m4a'));
      }
    }
  });

  it('the music loop is scheduled on its exact length, not on the end of the file', () => {
    expect(sounds.music.loop).toBe(true);
    expect(sounds.music.loopSeconds).toBeCloseTo(60.5, 2);
  });

  it('every placing sound has three takes and a pitch spread of 5% (85 cents), under the parcel thud', () => {
    for (const key of Object.keys(sounds).filter((k) => k.startsWith('place.'))) {
      expect(sounds[key as keyof typeof sounds].variants, key).toHaveLength(3);
      expect(sounds[key as keyof typeof sounds].pitchSpread, key).toBe(85);
    }
  });

  it('music is on its own bus, everything else on sfx', () => {
    expect(sounds.music.bus).toBe('music');
    expect(Object.entries(sounds).filter(([, s]) => s.bus === 'music')).toHaveLength(1);
  });

  it('the cleaning sounds of Ф6 and the stubs of Ф7 are in the bank', () => {
    for (const key of ['pick', 'put', 'fling', 'trashDone', 'scrub', 'stainDone', 'roomClean']) {
      expect(sounds).toHaveProperty(key);
    }
    for (const key of ['zoom', 'curtain', 'star', 'coin', 'bonus', 'houseDone']) {
      expect(sounds).toHaveProperty(key);
    }
  });
});
