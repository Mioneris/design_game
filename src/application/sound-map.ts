import type { Emotion } from '../domain/ids';
import { mechanicOf } from './dirt-mechanics';
import type { GameEvent } from './game-events';
import type { SoundKey } from './sound-bank';

/** A sound to play: after `delayMs`, `detune` cents higher than its spec says. */
export interface SoundCue {
  readonly key: SoundKey;
  readonly delayMs?: number;
  readonly detune?: number;
}

/** The client's answer comes a beat after the choice. */
export const REACTION_DELAY_MS = 140;

const REACTIONS: Readonly<Record<Emotion, SoundKey | null>> = {
  neutral: null,
  happy: 'react.happy',
  delighted: 'react.delight',
  doubtful: 'react.doubt',
  unhappy: 'react.unhappy',
};

/**
 * Event -> sounds, for the facts of the game. Sounds tied to a tween (stars, coins, the curtain,
 * the hub's zoom and its finished house), the sound of a thing placed (it plays when the thing
 * shows: at once, or when its parcel is open; `AudioService.playPlacement`) and to touches of the interface (taps, "not for you",
 * "Done" waking up, tutorial steps, the cleaning gestures) are played by the scenes at their
 * moment; `SCENE_CUES` lists them so that nothing in the bank is left without a player.
 */
export function cuesFor(event: GameEvent): readonly SoundCue[] {
  switch (event.type) {
    case 'CleaningTaskCompleted':
      return mechanicOf(event.kind) === 'drag'
        ? [{ key: 'fling' }, { key: 'trashDone' }]
        : [{ key: 'stainDone' }];
    case 'RoomCleaned':
      return [{ key: 'roomClean' }];
    case 'VariantSelected': {
      // The client answers to the tap, as the face does; the placing sound waits for the thing.
      const reaction = REACTIONS[event.emotion];
      return reaction ? [{ key: reaction, delayMs: REACTION_DELAY_MS }] : [];
    }
    case 'StylePurchased':
    case 'VariantPurchased':
    case 'ThemePurchased':
      return [{ key: 'buy' }];
    case 'PremiumGiftOpened':
    case 'PayoutDoubled':
      return [{ key: 'bonus' }];
    case 'OrderFinished':
      return [{ key: 'confirm' }];
    default:
      return [];
  }
}

/** Sounds that scenes play themselves, with the moment they play at. */
export const SCENE_CUES = {
  pick: 'trash taken by the finger',
  magnet: 'finger enters the delivery area',
  put: 'trash put down in the room; an unlit star',
  tileBreak: 'a tile of the wall breaks under the finger',
  paperTear: 'wallpaper comes off the wall: the sheet lifts, then lets go',
  boardSnap: 'a section of the floor breaks off',
  scrub: 'brush on a stain (loop)',
  zoom: 'hub camera rides into or out of a window, street pans',
  curtain: 'result curtain wipes',
  star: 'lit star of the result',
  coin: 'coin flies to the counter, a finished house window',
  coinEnd: 'the last coin has landed',
  houseDone: 'a house is finished (hub)',
  tap: 'tap on a zone tab or a card',
  nope: 'tap on a closed card',
  ready: '"Done" became active',
  zoomClick: '"+" and "-" of the room camera',
  tutorialStep: 'a step of the tutorial was done',
  parcelFall: 'a parcel is let go and falls',
  parcelThud: 'the parcel hits the floor',
  tapeRip: 'the tape of a box is being pulled off',
  boxOpen: 'a box opens',
  giftOpen: 'the golden parcel of an ad gift opens',
  rollOut: 'a roll is swiped out',
  wrapRub: 'film rubbed with the finger; a wrap coming off',
  bubblePop: 'a bubble pops',
  stowed: 'the unpacked thing rides into the catalog',
  'place.soft': 'a thing shows: upholstery (`AudioService.playPlacement`)',
  'place.lamp': 'a thing shows: a lamp',
  'place.clay': 'a thing shows: plants and pots',
  'place.cloth': 'a thing shows: curtains',
  'place.pattern': 'a thing shows: floor, walls and the rest',
  music: 'background track',
} as const satisfies Partial<Record<SoundKey, string>>;
