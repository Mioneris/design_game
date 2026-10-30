// Touch targets: size, cover and gaps of every interactive object on the screen (docs/FEEL.md, "Ввод и жесты").
import { listTargets, topAt, VIEWPORT } from './browser.mjs';

export const MIN_TARGET = 44;
export const MIN_MAIN = 48;
export const MIN_GAP = 8;
const MAIN = /btn-(primary|done|start|next|big|gold)/;
/** Surfaces that take any touch (the camera's zone, panels, veils): not buttons. */
const isSurface = (t) => t.w >= 300 && t.h >= 300;

const inView = (t) =>
  t.x + t.w > 0 && t.y + t.h > 0 && t.x < VIEWPORT.width && t.y < VIEWPORT.height;

/** @returns {Promise<{ rows: object[], problems: string[] }>} */
export async function auditTargets(game, state, { modal = false } = {}) {
  const all = await game.page.evaluate(listTargets);
  let targets = all.filter((t) => t.visible && inView(t) && !isSurface(t));
  if (modal) {
    // A sheet over the screen: what lies wholly under it is not reachable by design, and is not judged.
    const probes = await Promise.all(
      targets.map((t) =>
        game.page.evaluate(topAt, [[t.x + t.w / 2, Math.min(VIEWPORT.height - 1, t.y + t.h / 2)]]),
      ),
    );
    targets = targets.filter((t, i) => probes[i][0] === t.id || probes[i][0] === null);
  }
  const rows = [];
  const problems = [];
  for (const t of targets) {
    const issues = [];
    const need = MAIN.test(t.label) ? MIN_MAIN : MIN_TARGET;
    if (t.w < MIN_TARGET - 0.5 || t.h < MIN_TARGET - 0.5)
      issues.push(`размер ${t.w.toFixed(0)}×${t.h.toFixed(0)} < ${MIN_TARGET}`);
    else if (MAIN.test(t.label) && t.h < need - 0.5)
      issues.push(`основная кнопка ${t.h.toFixed(0)} < ${need}`);
    // Cover: five points of the part of the area that is on screen.
    const x0 = Math.max(0, t.x),
      x1 = Math.min(VIEWPORT.width, t.x + t.w);
    const y0 = Math.max(0, t.y),
      y1 = Math.min(VIEWPORT.height, t.y + t.h);
    const pts = [
      [0.5, 0.5],
      [0.2, 0.2],
      [0.8, 0.2],
      [0.2, 0.8],
      [0.8, 0.8],
    ].map(([a, b]) => [x0 + (x1 - x0) * a, y0 + (y1 - y0) * b]);
    const tops = await game.page.evaluate(topAt, pts);
    const covered = tops.filter((id) => id !== null && id !== t.id);
    if (covered.length >= 3) {
      const by = [...new Set(covered)].map((id) => all.find((o) => o.id === id)?.label ?? `#${id}`);
      issues.push(`перекрыта (${covered.length}/5 точек): ${by.join(', ')}`);
    }
    rows.push({ state, label: t.label, w: t.w, h: t.h, x: t.x, y: t.y, issues });
    if (issues.length)
      problems.push(
        `${state}: ${t.label} @${t.x.toFixed(0)},${t.y.toFixed(0)} — ${issues.join('; ')}`,
      );
  }
  // Gaps between neighbours: rectangles closer than 8 px that do not lie one in another.
  const rect = (t) => ({ l: t.x, r: t.x + t.w, t: t.y, b: t.y + t.h });
  for (let i = 0; i < targets.length; i++) {
    for (let j = i + 1; j < targets.length; j++) {
      const a = rect(targets[i]),
        c = rect(targets[j]);
      const gx = Math.max(c.l - a.r, a.l - c.r);
      const gy = Math.max(c.t - a.b, a.t - c.b);
      const gap = Math.max(gx, gy);
      const contained = (p, q) =>
        p.l >= q.l - 1 && p.r <= q.r + 1 && p.t >= q.t - 1 && p.b <= q.b + 1;
      if (contained(a, c) || contained(c, a)) continue;
      // A gesture surface (a parcel's area) is not a button: its gap to buttons is not judged.
      if (targets[i].type === 'Zone' || targets[j].type === 'Zone') continue;
      // Rows of one list (the same left and right edge, one under another, touching but not
      // overlapping) are one column of targets: a row is the target, no gap between rows (Ф12.14).
      const sameColumn = Math.abs(a.l - c.l) <= 1 && Math.abs(a.r - c.r) <= 1;
      if (sameColumn && gy >= -0.5 && gy < MIN_GAP - 0.5) continue;
      if (gap < MIN_GAP - 0.5) {
        const kind =
          gap < 0
            ? `пересекаются на ${(-gap).toFixed(0)} px`
            : `зазор ${gap.toFixed(0)} px < ${MIN_GAP}`;
        problems.push(`${state}: ${targets[i].label} ↔ ${targets[j].label} — ${kind}`);
      }
    }
  }
  return { rows, problems };
}
