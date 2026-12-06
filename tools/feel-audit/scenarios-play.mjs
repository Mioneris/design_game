// The kitchen (the second order: trash, stains, furniture, wallpaper, floor): cleaning by real input,
// parcels, the result and the hub, with the probes of the frames running.
import { openGame, sleep, VIEWPORT } from './browser.mjs';
import { installProbe, readProbe } from './probe.mjs';
import * as S from './states.mjs';
import * as D from './dirt-audit.mjs';
import * as P from './parcel-audit.mjs';
import { auditTargets } from './targets.mjs';

const DIRECTIONS = [
  [[1, 0], 'вдоль x'],
  [[0, 1], 'вдоль y'],
  [[1, 1], 'по диагонали ↘'],
  [[1, -1], 'по диагонали ↗'],
];

/**
 * @param {{ touch: boolean, feel: Record<string, number>, full: boolean }} options
 * `full` runs every piece and stain; otherwise one of each kind (the second pass, with the other input).
 */
export async function playKitchen(browser, url, { touch, feel, full }) {
  // Р8c: a run in the landscape window says so in every row.
  const input = `${touch ? 'тач' : 'мышь'}${VIEWPORT.width > VIEWPORT.height ? ', ландшафт' : ''}`;
  const game = await openGame(browser, url, { touch });
  const out = {
    input,
    pieces: [],
    gestures: [],
    parcels: [],
    taps: [],
    problems: [],
    probes: [],
    errors: game.errors,
  };
  const fail = (text) => out.problems.push(`${input}: ${text}`);
  await S.waitOrder(game);
  await sleep(2000);
  await S.playOrders(game, 1);
  await S.reload(game);
  await game.page.evaluate(installProbe);
  await S.enterRoomFromHub(game);
  await sleep(2500);

  // 1. Where a finger can take a piece.
  const pieces = await D.auditPieces(game, 44, 'кухня');
  out.pieces = pieces.rows;
  pieces.problems.forEach((p) => fail(p));
  await auditUi(game, out, input);

  // 2. Dragging out: one piece of trash and one of old furniture (all of them for the first pass).
  let snap = await game.page.evaluate(D.snapshotDirt);
  const draggable = snap.filter((p) => p.box);
  const chosen = full
    ? draggable.slice(0, 6)
    : [
        draggable.find((p) => p.kind === 'trash'),
        draggable.find((p) => p.kind === 'furniture'),
      ].filter(Boolean);
  for (const piece of chosen) {
    const ok = await D.dragOut(game, piece);
    out.gestures.push({ input, what: `вынос: ${piece.task}`, result: ok ? 'унесён' : 'не унесён' });
    if (!ok) fail(`вынос ${piece.task}: не унесён`);
  }
  await D.clearPieces(game);

  // 3. Stains: inside the room (12.13), then straight passes in four directions.
  const bounds = await game.page.evaluate(D.stainBounds);
  if (bounds === null) fail('пятна в границах: не проверено (нужен dev-сервер, не превью)');
  else for (const b of bounds) if (!b.ok) fail(`пятно ${b.task} выходит за пол или стену`);
  snap = await game.page.evaluate(D.snapshotDirt);
  const stains = snap.filter((p) => p.kind === 'stain');
  const radius = feel.brushRadius;
  for (let i = 0; i < (full ? stains.length : Math.min(2, stains.length)); i++) {
    const [dir, name] = DIRECTIONS[(i + (touch ? 2 : 0)) % DIRECTIONS.length];
    const passes = await D.wipeStain(game, stains[i], dir, radius, 3);
    out.gestures.push({
      input,
      what: `пятно ${stains[i].task}, ${name}`,
      result: passes ? `${passes} протяж.` : '> 3 протяжек',
    });
    if (!passes) fail(`пятно ${stains[i].task} (${name}) не стёрто за 3 протяжки`);
  }
  // 4. Wallpaper: a strip by its corner.
  const strips = snap.filter((p) => p.kind === 'wallpaper');
  for (const strip of strips.slice(0, full ? 3 : 1)) {
    const r = await D.pullStrip(game, strip, feel.peelThreshold);
    out.gestures.push({
      input,
      what: `обои ${strip.task} #${strip.strip}`,
      result: r.drags ? `${r.drags} протяж., путь ${r.path.toFixed(0)} px` : '> 3 протяжек',
    });
    if (!r.drags) fail(`обои ${strip.task} #${strip.strip} не оторваны за 3 протяжки`);
  }

  // The rest of the room through the API: the tray comes up.
  await S.cleanAll(game);
  await sleep(4500);

  // 5. Parcels of a gift: bubble wrap (taps), a box and a long box (the kitchen's floor; no crate here:
  // the crate is the bed, bath and sink of the other rooms). A kind that fails is reported, not fatal.
  for (const kind of full ? ['bubble', 'box', 'long'] : ['bubble']) {
    const zone = await game.page.evaluate(P.zoneOfKind, kind);
    if (!zone) {
      out.parcels.push({ input, kind, result: 'в комнате нет зоны с такой упаковкой' });
      continue;
    }
    try {
      await openGiftParcel(game, out, { input, kind, zone, fail });
    } catch (error) {
      fail(`посылка ${kind} (${zone}) не проверена: ${error.message ?? error}`);
    }
  }
  await auditUi(game, out, input);

  // 6. Looks, "Done", the result and back to the hub: the flow whose time is measured.
  await S.pickAll(game);
  await sleep(2500);
  await S.tapLabel(game, /btn-done/, 0);
  await sleep(7000);
  // Р7: the second order's result has three buttons in a row: ×2, «Следующий заказ», «В хаб».
  const result = await auditTargets(game, `итог второго заказа (${input})`);
  result.problems.forEach((p) => out.problems.push(p));
  out.resultTargets = result.rows;
  await S.tapLabel(game, /btn-primary/, 0);
  await S.waitScene(game, 'Hub', { settleMs: 4000 });
  out.probes.push(await game.page.evaluate(readProbe));
  await game.context.close();
  return out;
}

/** The golden parcel of an ad on `zone`: its tap area and how many taps open it. */
async function openGiftParcel(game, out, { input, kind, zone, fail }) {
  await P.selectZone(game, zone);
  await sleep(1500);
  await P.bringGiftParcel(game);
  const states = await game.page.evaluate(P.parcelStates);
  const area = await P.parcelArea(game);
  const bubbles = states.find((s) => s.kind === kind)?.bubbles ?? 0;
  if (area && (area.w < 44 || area.h < 44))
    fail(`посылка ${kind} ${area.w.toFixed(0)}×${area.h.toFixed(0)} < 44`);
  const taps = await P.tapOpen(game, 14);
  out.parcels.push({
    input,
    kind,
    zone,
    bubbles,
    area: area ? `${area.w.toFixed(0)}×${area.h.toFixed(0)}` : null,
    taps,
  });
  if (kind === 'bubble' && taps !== bubbles)
    fail(
      `пупырка раскрылась за ${taps ?? '> 14'} тапов (нужно ровно ${bubbles}: один тап — один пузырь)`,
    );
  else if (kind !== 'bubble' && taps !== 1)
    fail(`посылка ${kind} раскрылась за ${taps ?? '> 14'} тапов (нужен 1)`);
  await sleep(1500);
}

async function auditUi(game, out, input) {
  const r = await auditTargets(game, `кухня (${input})`);
  r.problems.forEach((p) => out.problems.push(p));
}
