import type { DirtKind } from '../domain/content';

/**
 * The four gestures that clean everything (TZ, «Уборка в полном MVP»): dragging an object out of
 * the room, wiping a stain with the finger, pulling a strip of wallpaper (or a row of boards) off by
 * its corner, and breaking tile. This table is the one place that says which kind of task takes
 * which; scenes, sounds and the tutorial all ask it instead of comparing kinds.
 */
export type Mechanic = 'drag' | 'erase' | 'pull' | 'break';

/** Wallpaper and the floor are torn off; where they are tile (`RoomType.tiled`) they are broken. */
export function mechanicOf(kind: DirtKind, tiled = false): Mechanic {
  switch (kind) {
    case 'trash':
    case 'furniture':
      return 'drag';
    case 'stain':
      return 'erase';
    case 'wallpaper':
    case 'floor':
      return tiled ? 'break' : 'pull';
  }
}

/** Taken in strips (wallpaper, floor): torn off in order, or broken zone by zone. A stain is not. */
export const isDirected = (kind: DirtKind): boolean => kind === 'wallpaper' || kind === 'floor';
