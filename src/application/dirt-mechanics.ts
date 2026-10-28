import type { DirtKind } from '../domain/content';

/**
 * The two gestures that clean everything (TZ, «Состав MVP»): dragging an object out of the room,
 * and wiping a surface with the finger. This table is the one place that says which kind of task
 * takes which; scenes, sounds and the tutorial all ask it instead of comparing kinds.
 */
export type Mechanic = 'drag' | 'erase';

const MECHANIC_OF: Readonly<Record<DirtKind, Mechanic>> = {
  trash: 'drag',
  furniture: 'drag',
  stain: 'erase',
  wallpaper: 'erase',
  floor: 'erase',
};

export const mechanicOf = (kind: DirtKind): Mechanic => MECHANIC_OF[kind];

/** Wiped in strips that come off in order (wallpaper, floor); a stain is wiped in any order. */
export const isDirected = (kind: DirtKind): boolean => kind === 'wallpaper' || kind === 'floor';
