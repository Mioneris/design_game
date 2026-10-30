// Parcels: the gift of an ad arrives as a golden parcel; how many taps it takes to open (bubble wrap: exactly one per bubble, 6).
import { sleep, tap, listTargets } from './browser.mjs';
import * as S from './states.mjs';

/** Page side: the zone of the room whose packaging is of this kind, if any. */
export function zoneOfKind(kind) {
  const scene = window.roomFlip.game.scene.getScene('Room');
  const parcels = scene.context.parcels;
  const view = scene.context.session.roomView(scene.slot);
  // A gift is packed by `premiumKindByZone` first, as `parcelKindFor` does.
  const kindOf = (id) => parcels.premiumKindByZone?.[id] ?? parcels.kindByZone?.[id];
  const zone = view.zones.find((z) => kindOf(z.zoneId) === kind) ?? null;
  return zone ? zone.zoneId : null;
}

export const selectZone = (game, zoneId) =>
  game.page.evaluate((id) => window.roomFlip.game.scene.getScene('Room').selectZone(id), zoneId);

/** Page side: the unopened parcels, with their phase. */
export function parcelStates() {
  const scene = window.roomFlip.game.scene.getScene('Room');
  return [...scene.parcels].map((p) => ({
    phase: p.phase,
    kind: p.spec.kind,
    bubbles: p.spec.bubbles?.length ?? 0,
  }));
}

/** Page side: where the parcel's tap area lies (the Zone that is not the camera's), CSS px. */
export async function parcelArea(game) {
  const all = await game.page.evaluate(listTargets);
  return (
    all
      .filter((t) => t.visible && t.type === 'Zone' && !(t.w >= 300 && t.h >= 300))
      .sort((a, b) => b.w * b.h - a.w * a.h)[0] ?? null
  );
}

/**
 * Ad card → gift card → the choice of one of three → the golden parcel falls on the zone.
 * Returns once the parcel lies and waits for the finger.
 */
export async function bringGiftParcel(game) {
  await S.tapLabel(game, /card-premium/, 0);
  await sleep(3500);
  await S.tapLabel(game, /card-premium/, 0);
  await sleep(2500);
  await S.tapLabel(game, /card-normal/, 1);
  await sleep(2200);
}

/** Taps the parcel's middle until it stops waiting for taps; returns how many it took (null: more than `cap`). */
export async function tapOpen(game, cap = 14) {
  for (let n = 1; n <= cap; n++) {
    const area = await parcelArea(game);
    if (!area) return n - 1;
    await tap(game, area.x + area.w / 2, area.y + area.h / 2);
    await sleep(200);
    const states = await game.page.evaluate(parcelStates);
    if (!states.some((s) => s.phase === 'armed' || s.phase === 'falling')) return n;
  }
  return null;
}
