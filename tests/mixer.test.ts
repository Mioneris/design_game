import { describe, expect, it } from 'vitest';
import { Ducker } from '../src/application/mixer';
import type { MixerConfig } from '../src/application/sound-bank';

const config: MixerConfig = {
  sfx: 1,
  music: 1,
  duckGain: 0.4,
  duckFadeMs: 200,
  duckReleaseMs: 600,
};

describe('Ducker', () => {
  it('is at full level when nothing ducks it', () => {
    const ducker = new Ducker(() => config);
    expect(ducker.gain(0)).toBe(1);
    expect(ducker.gain(5000)).toBe(1);
  });

  it('falls to the duck gain over the fade time and holds there', () => {
    const ducker = new Ducker(() => config);
    ducker.gain(0);
    ducker.duckFor(0, 1000);
    expect(ducker.gain(100)).toBeCloseTo(0.7, 5);
    expect(ducker.gain(200)).toBeCloseTo(0.4, 5);
    expect(ducker.gain(900)).toBeCloseTo(0.4, 5);
  });

  it('rises back over the release time once the duck is over', () => {
    const ducker = new Ducker(() => config);
    ducker.gain(0);
    ducker.duckFor(0, 300);
    ducker.gain(200);
    ducker.gain(300);
    expect(ducker.gain(600)).toBeCloseTo(0.8, 5);
    expect(ducker.gain(900)).toBe(1);
  });

  it('a longer duck is not cut short by a shorter one', () => {
    const ducker = new Ducker(() => config);
    ducker.gain(0);
    ducker.duckFor(0, 2000);
    ducker.duckFor(100, 100);
    ducker.gain(300);
    expect(ducker.gain(1800)).toBeCloseTo(0.4, 5);
  });

  it('a hold keeps it down until released', () => {
    const ducker = new Ducker(() => config);
    ducker.gain(0);
    ducker.hold('ad', true);
    ducker.gain(300);
    expect(ducker.gain(60_000)).toBeCloseTo(0.4, 5);
    ducker.hold('ad', false);
    ducker.gain(60_001);
    expect(ducker.gain(61_000)).toBe(1);
  });

  it('reads the config live: a slider moves the depth at once', () => {
    let depth = 0.4;
    const ducker = new Ducker(() => ({ ...config, duckGain: depth }));
    ducker.gain(0);
    ducker.hold('ad', true);
    ducker.gain(1000);
    depth = 0.1;
    expect(ducker.gain(2000)).toBeCloseTo(0.1, 5);
  });
});
