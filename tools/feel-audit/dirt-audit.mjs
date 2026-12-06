// Cleaning by real pointer input: where the pieces can be taken, and whether the gestures finish.
import { drag, line, sleep } from './browser.mjs';
import * as S from './states.mjs';

/** Page side: every piece of dirt with its geometry on the page (CSS px). */
export function snapshotDirt() {
  const scene = window.roomFlip.game.scene.getScene('Room');
  const dirt = scene.dirt;
  const handles = scene.world.dirt();
  const s = (x, y) => {
    const p = dirt.toScreen({ x, y });
    return [p.x, p.y];
  };
  const view = scene.context.session.roomView(scene.slot);
  return handles.map((h, index) => {
    const out = {
      index,
      task: h.taskId,
      kind: h.kind,
      done: view.tasks.find((t) => t.id === h.taskId)?.done ?? false,
    };
    if (h.peel) {
      const a = h.peel.anchorAt;
      out.poly = h.peel.hit.map(([x, y]) => s(a.x + x, a.y + y));
      const c = s(a.x + h.peel.corner[0], a.y + h.peel.corner[1]);
      const d = s(
        a.x + h.peel.corner[0] + h.peel.dir[0] * 100,
        a.y + h.peel.corner[1] + h.peel.dir[1] * 100,
      );
      out.corner = c;
      out.dir = [(d[0] - c[0]) / 100, (d[1] - c[1]) / 100];
      out.length = h.peel.length * Math.hypot(out.dir[0], out.dir[1]);
      out.strip = h.strip.index;
    } else if (h.stain) {
      const o = h.stain.origin;
      out.poly = h.stain.hitArea.map(([x, y]) => s(o.x + x, o.y + y));
    } else {
      const b = h.box;
      const p0 = s(h.display.x + b.left, h.display.y + b.top);
      const p1 = s(h.display.x + b.right, h.display.y + b.bottom);
      out.box = { l: p0[0], t: p0[1], r: p1[0], b: p1[1] };
    }
    return out;
  });
}

/**
 * Page side (dev server only: it imports the game's own iso module): whether every stain lies wholly on
 * the floor or on one wall (12.13). The vitest test covers every room and 200 seeds; this is the live check.
 */
export async function stainBounds() {
  let iso;
  try {
    iso = await import('/src/presentation/iso.ts');
  } catch {
    return null;
  }
  const { project, GRID_N, WALL_HEIGHT } = iso;
  const quad = (points) => points.map((p) => [p.x, p.y]);
  const floor = quad([
    project(0, 0),
    project(GRID_N, 0),
    project(GRID_N, GRID_N),
    project(0, GRID_N),
  ]);
  const left = quad([
    project(0, 0),
    project(0, GRID_N),
    project(0, GRID_N, WALL_HEIGHT),
    project(0, 0, WALL_HEIGHT),
  ]);
  const right = quad([
    project(0, 0),
    project(GRID_N, 0),
    project(GRID_N, 0, WALL_HEIGHT),
    project(0, 0, WALL_HEIGHT),
  ]);
  // A convex outline holds a point when the point is on the same side of every edge (0.5 px of slack).
  const holds = (outline, [x, y]) => {
    let sign = 0;
    for (let i = 0; i < outline.length; i++) {
      const [ax, ay] = outline[i];
      const [bx, by] = outline[(i + 1) % outline.length];
      const cross = ((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / Math.hypot(bx - ax, by - ay);
      if (Math.abs(cross) <= 0.5) continue;
      if (sign && Math.sign(cross) !== sign) return false;
      sign = Math.sign(cross);
    }
    return true;
  };
  const scene = window.roomFlip.game.scene.getScene('Room');
  return scene.world
    .dirt()
    .filter((h) => h.stain)
    .map((h) => {
      const o = h.stain.origin;
      const points = h.stain.hitArea.map(([x, y]) => [o.x + x, o.y + y]);
      const ok = [floor, left, right].some((outline) => points.every((p) => holds(outline, p)));
      return { task: h.taskId, ok };
    });
}

/** Page side: whether the controller's own area of a piece holds a 44 px square (a point per side) around its middle. */
export function grabHolds([taskId, half]) {
  const scene = window.roomFlip.game.scene.getScene('Room');
  const dirt = scene.dirt;
  const handle = scene.world.dirt().find((h) => h.taskId === taskId && h.box);
  if (!handle) return false;
  const { display, box } = handle;
  const cx = display.x + (box.left + box.right) / 2;
  const cy = display.y + (box.top + box.bottom) / 2;
  const scale = scene.stage.getWorldTransformMatrix().scaleX || 1;
  const d = half / scale;
  return [
    [d, 0],
    [-d, 0],
    [0, d],
    [0, -d],
  ].every(([x, y]) => dirt.inBox(handle, { x: cx + x, y: cy + y }));
}

/** Page side: which piece a press at these page points would take, by the controller's own rule. */
export function pickAtPoints(points) {
  const scene = window.roomFlip.game.scene.getScene('Room');
  const dirt = scene.dirt;
  const handles = scene.world.dirt();
  return points.map(([x, y]) => {
    const local = dirt.toLocal({ x, y });
    const piece = dirt.nearestDraggable(handles, local);
    return piece ? piece.taskId : null;
  });
}

/** Page side: a page point where a piece of trash can be let go: the delivery area (not the room). */
export function deliveryPoint() {
  const scene = window.roomFlip.game.scene.getScene('Room');
  const zone = scene.deliveryZone;
  // The area knows the room's outline only while a piece is held: show it for the search.
  zone.show(scene.dirt.plateOnScreen());
  // Р8c: the room grid's delivery area and where the room stands (portrait: 0-360 × 122-428, the
  // room's middle at 180, 300; landscape: 200-800 × 48-450, the room moved with its anchor).
  const w = scene.grid.deliveryWindow;
  const anchor = scene.grid.anchor.clean;
  const middle = { x: anchor.x, y: anchor.y + 61 };
  let best = null;
  for (let y = w.top + 20; y < w.bottom - 10; y += 8) {
    for (let x = w.left + 12; x < w.right - 12; x += 8) {
      if (zone.contains({ x, y })) {
        // The farthest from the room's middle first: a clear spot.
        const d = Math.hypot(x - middle.x, y - middle.y);
        if (!best || d > best.d) best = { x, y, d };
      }
    }
  }
  zone.hide();
  return best;
}

export const taskDone = (game, taskId) =>
  game.page.evaluate((id) => {
    const s = window.roomFlip.session;
    return s.roomView(s.activeOrder.activeSlot).tasks.find((t) => t.id === id)?.done ?? false;
  }, taskId);

export const taskProgress = (game, taskId) =>
  game.page.evaluate((id) => {
    const s = window.roomFlip.session;
    return s.roomView(s.activeOrder.activeSlot).tasks.find((t) => t.id === id)?.progress ?? 0;
  }, taskId);

const bboxOf = (poly) => {
  const xs = poly.map((p) => p[0]);
  const ys = poly.map((p) => p[1]);
  return { l: Math.min(...xs), r: Math.max(...xs), t: Math.min(...ys), b: Math.max(...ys) };
};

/** Pieces that can be taken: trash and furniture; their areas (the controller's `inBox`) and what lies over them. */
export async function auditPieces(game, minSide, state) {
  const snap = await game.page.evaluate(snapshotDirt);
  const rows = [];
  const problems = [];
  for (const piece of snap.filter((p) => p.box && !p.done)) {
    const { l, t, r, b } = piece.box;
    const w = r - l;
    const h = b - t;
    const cx = (l + r) / 2;
    const cy = (t + b) / 2;
    const issues = [];
    const holds = await game.page.evaluate(grabHolds, [piece.task, minSide / 2 - 0.5]);
    if (!holds)
      issues.push(`область ${w.toFixed(0)}×${h.toFixed(0)}: квадрат ${minSide} px не помещается`);
    const [pickCenter] = await game.page.evaluate(pickAtPoints, [[cx, cy]]);
    if (pickCenter !== piece.task) issues.push(`в центре берётся «${pickCenter}»`);
    if (cy < 122 || cy > 428) issues.push('центр вне окна доставки (y 122–428)');
    rows.push({
      task: piece.task,
      w: Math.max(w, minSide),
      h: Math.max(h, minSide),
      picture: `${w.toFixed(0)}×${h.toFixed(0)}`,
      issues,
    });
    if (issues.length) problems.push(`${state}: ${piece.task} — ${issues.join('; ')}`);
  }
  return { rows, problems };
}

/** The lines of one pass at direction `dir` (unit), offset `off` across, over the box of the polygon. */
function passLine(poly, dir, off) {
  const bb = bboxOf(poly);
  const c = { x: (bb.l + bb.r) / 2, y: (bb.t + bb.b) / 2 };
  const n = { x: -dir.y, y: dir.x };
  // How far the polygon reaches along the direction from its middle.
  const reach =
    Math.max(...poly.map((p) => Math.abs((p[0] - c.x) * dir.x + (p[1] - c.y) * dir.y))) + 10;
  const a = { x: c.x + n.x * off - dir.x * reach, y: c.y + n.y * off - dir.y * reach };
  const b = { x: c.x + n.x * off + dir.x * reach, y: c.y + n.y * off + dir.y * reach };
  return line(a, b, 6);
}

/**
 * Wipes a stain with straight passes, centre first then beside it, at a spacing of 0.9 of the brush's
 * width. Returns how many passes the stain took (null: not done in `maxPasses`).
 */
export async function wipeStain(game, piece, dirVec, radius, maxPasses = 3) {
  const dir = { x: dirVec[0] / Math.hypot(...dirVec), y: dirVec[1] / Math.hypot(...dirVec) };
  const spacing = 2 * radius * 0.9;
  const offsets = [0, spacing, -spacing, 2 * spacing, -2 * spacing];
  for (let i = 0; i < maxPasses; i++) {
    await drag(game, passLine(piece.poly, dir, offsets[i]));
    await sleep(120);
    if (await taskDone(game, piece.task)) return i + 1;
  }
  return null;
}

/**
 * Pulls a strip of wallpaper by the finger that took it near the corner (a tenth of the strip down) and
 * goes along the strip's direction past the threshold. Returns the drags it took and the path of the last.
 */
export async function pullStrip(game, piece, share, maxDrags = 3) {
  const L = piece.length;
  const mid = piece.poly.reduce(
    (a, p) => [a[0] + p[0] / piece.poly.length, a[1] + p[1] / piece.poly.length],
    [0, 0],
  );
  const [cx, cy] = piece.corner;
  const [dx, dy] = piece.dir;
  // The middle line of the strip: the centroid's way across, the finger's way along from the corner.
  const along = (mid[0] - cx) * dx + (mid[1] - cy) * dy;
  const lateral = { x: mid[0] - (cx + dx * along), y: mid[1] - (cy + dy * along) };
  const at = (a) => ({ x: cx + dx * a + lateral.x, y: cy + dy * a + lateral.y });
  const start = at(L * 0.1);
  const stop = at(L * (share + 0.04));
  const path = Math.hypot(stop.x - start.x, stop.y - start.y);
  for (let i = 0; i < maxDrags; i++) {
    // Slower than a thumb and held at the end: the headless frame rate is low and the sheet follows by frames.
    await drag(game, line(start, stop, 6), { stepMs: 30, endHoldMs: 800 });
    await sleep(1500);
    // A task holds all the strips of a wall: the strip is off when the room no longer lists it.
    const left = await game.page.evaluate(snapshotDirt);
    if (!left.some((q) => q.task === piece.task && q.strip === piece.strip))
      return { drags: i + 1, path };
  }
  return { drags: null, path };
}

export { S };

/** Takes the piece at its middle and lets go in the delivery area; true when its task is done. */
export async function dragOut(game, piece) {
  const box = piece.box;
  const from = { x: (box.l + box.r) / 2, y: (box.t + box.b) / 2 };
  const to = await game.page.evaluate(deliveryPoint);
  await drag(game, line(from, { x: to.x, y: to.y }, 8));
  await sleep(1200);
  return taskDone(game, piece.task);
}

/** The rest of the trash and furniture goes through the API, so the stains lie bare. */
export async function clearPieces(game) {
  await game.page.evaluate(() => {
    const s = window.roomFlip.session;
    const slot = s.activeOrder.activeSlot;
    for (const t of s.roomView(slot).tasks)
      if (t.kind === 'trash' || t.kind === 'furniture') s.reportCleaning(slot, t.id, 1);
  });
  await sleep(2500);
}
