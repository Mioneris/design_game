import { describe, expect, it } from 'vitest';
import type { SoundsConfig } from '../src/application/sound-bank';
import { loadSounds } from '../src/content';
import { isNewSound, soundKeys } from '../src/gallery/sounds-tab';

describe('gallery sounds tab', () => {
  it('marks a sound new when a take comes from a Pixabay folder (R2c)', () => {
    expect(isNewSound({ variants: [['audio/pixabay-sfx/a.ogg', 'audio/pixabay-sfx/a.m4a']] })).toBe(
      true,
    );
    expect(isNewSound({ variants: [['audio/kenney-ui-audio/click1.ogg']] })).toBe(false);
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
