/** One wipe of the result screen: the curtain of one room of the order. */
export interface ResultWipe<S extends string = string> {
  readonly slot: S;
  /** The last room of the order, still alive in the scene; the earlier ones are only pictures. */
  readonly live: boolean;
  /**
   * The picture changes to another room's "before" here: it is hidden by a short veil instead of
   * a cut (a cut was the jerk at the start of the result and between the two wipes).
   */
  readonly dip: boolean;
}

/**
 * The wipes of the result, in order (TZ, «Заказ на две комнаты»): the rooms closed earlier first,
 * the room just finished last. A closed room whose pictures are gone (a reload in the second room)
 * has no wipe. A single wipe has no dip: the finished room goes back to its "before" as it always
 * did; with several, every wipe starts from the picture of another room, so each one is dipped.
 */
export function planResultWipes<S extends string>(
  closed: readonly S[],
  last: S,
  hasPictures: (slot: S) => boolean,
): ResultWipe<S>[] {
  const slots = [...closed.filter(hasPictures), last];
  return slots.map((slot, index) => ({
    slot,
    live: index === slots.length - 1,
    dip: slots.length > 1,
  }));
}
