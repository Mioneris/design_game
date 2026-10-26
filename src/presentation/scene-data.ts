import type { HouseId } from '../domain/ids';

/**
 * How the hub scene is entered:
 * - `cold`: the game starts on the hub (or the language changed): everything is simply there;
 * - `intro`: the very first launch: the house, then the flight into its window, no tap needed;
 * - `room`: back from the room: the camera comes out of the window of the order;
 * - `result`: after the result screen: the house just finished shows its new window, then the
 *   street moves on to the next house if there is one;
 * - `panned`: the street has just moved on: the same as `cold`, with the UI fading in.
 */
export type HubArrival = 'cold' | 'intro' | 'room' | 'result' | 'panned';

export interface HubSceneData {
  readonly arrival: HubArrival;
  /** For `result`: the house the player has just worked in (the street may already have left it). */
  readonly finishedHouse?: HouseId;
  /** The settings panel is open (the language was changed on it and the hub started over). */
  readonly settingsOpen?: boolean;
  /** Entered from the loading screen: the scene fades in out of its colour. */
  readonly fromLoading?: boolean;
}

/** `hub`: the room is entered through the window, so a veil of the glass colour fades away. */
export interface RoomSceneData {
  readonly from: 'cold' | 'hub';
  /** Entered from the loading screen: the scene fades in out of its colour. */
  readonly fromLoading?: boolean;
}
