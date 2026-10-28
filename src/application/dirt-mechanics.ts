import type { DirtKind } from '../domain/content';

/**
 * The four gestures that clean everything (TZ, «Уборка в полном MVP»): dragging an object out of
 * the room, wiping a stain with the finger, pulling a strip of wallpaper off by its upper half,
 * and breaking (tile, boards of the floor) piece by piece under the finger. This table is the one
 * place that says which kind of task takes which; scenes, sounds and the tutorial all ask it
 * instead of comparing kinds.
 */
export type Mechanic = 'drag' | 'erase' | 'pull' | 'break';

/**
 * Wallpaper is torn off; where the room is tiled (`RoomType.tiled`) it is broken. The floor is
 * always broken (tile or boards), piece by piece.
 */
export function mechanicOf(kind: DirtKind, tiled = false): Mechanic {
  switch (kind) {
    case 'trash':
    case 'furniture':
      return 'drag';
    case 'stain':
      return 'erase';
    case 'wallpaper':
      return tiled ? 'break' : 'pull';
    case 'floor':
      return 'break';
  }
}

/** Taken in strips (wallpaper, floor): torn off in order, or broken zone by zone. A stain is not. */
export const isDirected = (kind: DirtKind): boolean => kind === 'wallpaper' || kind === 'floor';

/**
 * Breaking is allowed once nothing else is left on the surfaces: no trash, stain or old furniture
 * (a broken tile under a piece of trash being carried away makes no sense). Wallpaper and the
 * floor do not hold each other up.
 */
export const canBreak = (
  tasks: readonly { readonly kind: DirtKind; readonly done: boolean }[],
): boolean => tasks.every((task) => task.done || isDirected(task.kind));
