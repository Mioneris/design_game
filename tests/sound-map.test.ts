import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../src/application/game-events';
import { SoundBank, type SoundKey } from '../src/application/sound-bank';
import { cuesFor, REACTION_DELAY_MS, SCENE_CUES } from '../src/application/sound-map';
import type { Emotion } from '../src/domain/ids';
import { loadGameContent, loadSounds } from '../src/content';

const SLOT = 's' as never;

const bank = new SoundBank(loadSounds());
const place = (zone: string): SoundKey | null => bank.placeSound(zone);
const keys = (event: GameEvent): string[] => cuesFor(event).map((c) => c.key);

const selected = (zone: string, emotion: Emotion): GameEvent => ({
  type: 'VariantSelected',
  slotId: SLOT,
  zoneId: zone as never,
  variantId: 'v' as never,
  previousVariantId: null,
  fit: 'match' as never,
  emotion,
});

describe('cuesFor', () => {
  it('trash flies off with a swoosh and a crunch, a cleaned stain sparks', () => {
    const base = { type: 'CleaningTaskCompleted', slotId: SLOT, taskId: 't' } as const;
    expect(keys({ ...base, kind: 'trash' })).toEqual(['fling', 'trashDone']);
    expect(keys({ ...base, kind: 'stain' })).toEqual(['stainDone']);
  });

  it('old furniture goes out like trash, wallpaper and the floor sound like a wiped stain', () => {
    const base = { type: 'CleaningTaskCompleted', slotId: SLOT, taskId: 't' } as const;
    expect(keys({ ...base, kind: 'furniture' })).toEqual(['fling', 'trashDone']);
    expect(keys({ ...base, kind: 'wallpaper' })).toEqual(['stainDone']);
    expect(keys({ ...base, kind: 'floor' })).toEqual(['stainDone']);
  });

  it('a clean room gets its fanfare', () => {
    expect(keys({ type: 'RoomCleaned', slotId: SLOT })).toEqual(['roomClean']);
  });

  it('the sound of a zone is its material class; the choice itself makes none (the scene plays it)', () => {
    const expected: Record<string, string> = {
      sofa: 'place.soft',
      rug: 'place.soft',
      light: 'place.lamp',
      plants: 'place.clay',
      curtains: 'place.cloth',
      floor: 'place.pattern',
      walls: 'place.pattern',
    };
    for (const [zone, sound] of Object.entries(expected)) {
      expect(place(zone)).toBe(sound);
      expect(keys(selected(zone, 'neutral'))).toEqual([]);
    }
  });

  it('every zone of every room has a placing sound', () => {
    for (const room of loadGameContent().roomTypes.values()) {
      for (const zone of room.zones) expect(place(zone.id), zone.id).not.toBeNull();
    }
  });

  it('the reaction of the client follows the choice a beat later; neutral is quiet', () => {
    const cues = cuesFor(selected('sofa', 'delighted'));
    expect(cues.map((c) => c.key)).toEqual(['react.delight']);
    expect(cues[0]?.delayMs).toBe(REACTION_DELAY_MS);
    const byEmotion: Record<string, string> = {
      happy: 'react.happy',
      doubtful: 'react.doubt',
      unhappy: 'react.unhappy',
    };
    for (const [emotion, sound] of Object.entries(byEmotion)) {
      expect(keys(selected('rug', emotion as Emotion))).toEqual([sound]);
    }
  });

  it('a gift of an ad and a doubled payout sparkle, finishing the order confirms', () => {
    expect(
      keys({
        type: 'PremiumGiftOpened',
        slotId: SLOT,
        zoneId: 'sofa' as never,
        options: ['v' as never],
      }),
    ).toEqual(['bonus']);
    // The choice itself is heard from the sheet (confirm) and the golden parcel (giftOpen).
    expect(keys({ type: 'PremiumGranted', variantId: 'v' as never })).toEqual([]);
    expect(keys({ type: 'PayoutDoubled', orderId: 'o' as never, bonus: 10 as never })).toEqual([
      'bonus',
    ]);
    expect(
      keys({
        type: 'OrderFinished',
        orderId: 'o' as never,
        matched: 1,
        partial: 0,
        total: 1,
        score: 1,
        stars: 3,
        payout: 10 as never,
        streak: 1,
        streakBonus: 0,
      }),
    ).toEqual(['confirm']);
  });

  it('a purchase rings the till, a style or a variant alike', () => {
    for (const event of [
      { type: 'StylePurchased', styleId: 'loft', price: 600 },
      { type: 'VariantPurchased', variantId: 'v', price: 60 },
    ] as unknown as GameEvent[]) {
      expect(cuesFor(event)).toEqual([{ key: 'buy' }]);
    }
  });

  it('says nothing for events that have a sound of their own on the screen', () => {
    for (const event of [
      { type: 'CleaningProgressed', slotId: SLOT, taskId: 't', progress: 0.5 },
      { type: 'WalletCredited', amount: 5, balance: 5 },
      { type: 'HouseCompleted', houseId: 'h' },
      { type: 'StreetCompleted' },
      { type: 'SettingsChanged', settings: { sound: true, language: null } },
    ] as unknown as GameEvent[]) {
      expect(cuesFor(event)).toEqual([]);
    }
  });
});

describe('the bank has a player for every sound', () => {
  /** Every key `cuesFor` can produce, found by feeding it the events that make sound. */
  const fromMap = new Set<string>();
  const sampleEvents: GameEvent[] = [
    { type: 'CleaningTaskCompleted', slotId: SLOT, taskId: 't', kind: 'trash' },
    { type: 'CleaningTaskCompleted', slotId: SLOT, taskId: 't', kind: 'stain' },
    { type: 'RoomCleaned', slotId: SLOT },
    { type: 'PremiumGiftOpened', slotId: SLOT, zoneId: 'sofa' as never, options: [] },
    { type: 'StylePurchased', styleId: 's' as never, price: 1 as never },
    { type: 'VariantPurchased', variantId: 'v' as never, price: 1 as never },
    { type: 'PayoutDoubled', orderId: 'o' as never, bonus: 1 as never },
    ...(['happy', 'delighted', 'doubtful', 'unhappy'] as const).flatMap((e) =>
      ['floor', 'sofa', 'light', 'plants', 'curtains'].map((z) => selected(z, e)),
    ),
    {
      type: 'OrderFinished',
      orderId: 'o' as never,
      matched: 1,
      partial: 0,
      total: 1,
      score: 1,
      stars: 3,
      payout: 1 as never,
      streak: 1,
      streakBonus: 0,
    },
  ];
  for (const event of sampleEvents) for (const cue of cuesFor(event)) fromMap.add(cue.key);

  it('each key is made by the map or listed as played by a scene, never both', () => {
    const scene = new Set(Object.keys(SCENE_CUES));
    for (const key of bank.keys()) {
      expect(fromMap.has(key) || scene.has(key), key).toBe(true);
      expect(fromMap.has(key) && scene.has(key), key).toBe(false);
    }
    for (const key of scene) expect(bank.keys(), key).toContain(key);
  });
});
