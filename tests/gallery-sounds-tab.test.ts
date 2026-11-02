import { describe, expect, it } from 'vitest';
import type { SoundsConfig } from '../src/application/sound-bank';
import { loadSounds } from '../src/content';
import { isNewSound, soundKeys } from '../src/gallery/sounds-tab';

describe('gallery sounds tab', () => {
  it('marks a sound new when a take is a file of the current phase (R2d)', () => {
    const take = (name: string): [string, string] => [
      `audio/pixabay-sfx/${name}.ogg`,
      `audio/pixabay-sfx/${name}.m4a`,
    ];
    expect(isNewSound({ variants: [take('coin-collect-3-hit')] })).toBe(true);
    expect(isNewSound({ variants: [take('movement-swipe-whoosh-2')] })).toBe(true);
    expect(isNewSound({ variants: [take('pillow-hit')] })).toBe(false);
    expect(isNewSound({ variants: [['audio/kenney-ui-audio/click1.ogg']] })).toBe(false);
  });

  it('marks exactly the coins, the star and the curtain of the result new in the bank', () => {
    expect(soundKeys(loadSounds(), 'new').sort()).toEqual(['coin', 'coinEnd', 'curtain', 'star']);
  });

  it('splits the bank into new and old without losing a key', () => {
    const bank: SoundsConfig = loadSounds();
    const all = soundKeys(bank, 'all');
    const fresh = soundKeys(bank, 'new');
    const old = soundKeys(bank, 'old');
    expect(all.length).toBe(Object.keys(bank.sounds).length);
    expect([...fresh, ...old].sort()).toEqual([...all].sort());
  });
});
