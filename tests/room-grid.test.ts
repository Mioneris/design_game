import { describe, expect, it } from 'vitest';
import layout from '../src/content/layout.json';
import { ROOM_OUTLINE } from '../src/presentation/iso';
import { RESULT_SCREEN, ROOM_ANCHOR, SCREEN } from '../src/presentation/layout';
import { fitColumn } from '../src/presentation/overlay-place';
import {
  cardCentre,
  columnTabCentre,
  ROOM_LANDSCAPE,
  ROOM_PORTRAIT,
  shiftResult,
} from '../src/presentation/room-grid';

/** docs/FEEL.md: a touch target at least 44 × 44; 8 px between targets. */
const MIN_TOUCH = 44;
const MIN_GAP = 8;

interface Box {
  readonly name: string;
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

const box = (name: string, x: number, y: number, w: number, h: number): Box => ({
  name,
  left: x - w / 2,
  top: y - h / 2,
  right: x + w / 2,
  bottom: y + h / 2,
});

/** The gap between two boxes (negative when they overlap). */
function gap(a: Box, b: Box): number {
  const dx = Math.max(b.left - a.right, a.left - b.right);
  const dy = Math.max(b.top - a.bottom, a.top - b.bottom);
  return Math.max(dx, dy);
}

/** The room's silhouette where a grid's anchor shows it (the room's own focus is 180, 239). */
function silhouette(anchor: { x: number; y: number }): Box {
  const dx = anchor.x - ROOM_ANCHOR.x;
  const dy = anchor.y - ROOM_ANCHOR.y;
  const xs = ROOM_OUTLINE.map((p) => p.x + dx);
  const ys = ROOM_OUTLINE.map((p) => p.y + dy);
  return {
    name: 'room',
    left: Math.min(...xs),
    top: Math.min(...ys),
    right: Math.max(...xs),
    bottom: Math.max(...ys),
  };
}

/** The landscape room's targets (STYLE §21.4-§21.6), as the views make them. */
function landscapeTargets(): Box[] {
  const g = ROOM_LANDSCAPE;
  const tabs =
    g.zoneTabs.kind === 'column'
      ? Array.from({ length: 7 }, (_, i) => {
          const at = columnTabCentre(
            g.zoneTabs as Extract<typeof g.zoneTabs, { kind: 'column' }>,
            i,
          );
          return box(`zone ${i}`, at.x, at.y, 88, 44);
        })
      : [];
  const cards = g.cards.slots.map((_, i) => {
    const at = cardCentre(g.cards, i, 74)!;
    return box(`card ${i}`, at.x, at.y, 66, 74);
  });
  return [
    box('back', g.back.x, g.back.y, 44, 44),
    box('gear', g.settings.x, g.settings.y, g.settings.hit, g.settings.hit),
    box('done', g.done.x, g.done.y, g.done.w, 56),
    ...tabs,
    ...cards,
  ];
}

describe('room grid (Р8c)', () => {
  it('portrait is SCREEN and RESULT_SCREEN as before Р8c', () => {
    const g = ROOM_PORTRAIT;
    expect(g.frame).toEqual({ width: 360, height: 640 });
    expect(g.back).toBe(SCREEN.back);
    expect(g.deliveryWindow).toBe(SCREEN.deliveryWindow);
    expect(g.roomWindow).toBe(SCREEN.roomWindow);
    expect(g.anchor).toEqual({ clean: ROOM_ANCHOR, furnish: ROOM_ANCHOR, result: ROOM_ANCHOR });
    expect(g.client.portrait).toBe(SCREEN.portrait);
    expect(g.client.bubble.tail).toEqual({ ...SCREEN.bubble.tail, angle: 90 });
    expect(g.resultClient).toBe(g.client);
    expect(g.tray.reveal).toEqual({ dx: 0, dy: SCREEN.tray.h });
    expect(g.note).toEqual({ x: 180, y: SCREEN.tray.top - 34 });
    expect(g.result).toEqual({ ...RESULT_SCREEN, panelBelow: true });
    // The cards of before: 18 + i × (66 + 9), top 474.
    expect(g.cards.slots).toEqual([
      { x: 18, y: 474 },
      { x: 93, y: 474 },
      { x: 168, y: 474 },
      { x: 243, y: 474 },
    ]);
  });

  it('landscape: the room rides from x 400 (cleaning) to 365 (tray) and 230 (result), y −52', () => {
    const { anchor } = ROOM_LANDSCAPE;
    expect(anchor.clean).toEqual({ x: 400, y: ROOM_ANCHOR.y - 52 });
    expect(anchor.furnish).toEqual({ x: 365, y: ROOM_ANCHOR.y - 52 });
    expect(anchor.result).toEqual({ x: 230, y: ROOM_ANCHOR.y - 52 });
    // STYLE §21.4 and §21.7 give the silhouettes with their 1 px outline.
    const near = (b: Box, left: number, right: number): void => {
      expect(Math.abs(b.left - left)).toBeLessThanOrEqual(1);
      expect(Math.abs(b.right - right)).toBeLessThanOrEqual(1);
    };
    near(silhouette(anchor.clean), 243, 557);
    near(silhouette(anchor.furnish), 208, 522);
    near(silhouette(anchor.result), 73, 387);
  });

  it('landscape: the furnished room keeps 8 px from the tray and clear of the client column', () => {
    const room = silhouette(ROOM_LANDSCAPE.anchor.furnish);
    const panel = ROOM_LANDSCAPE.tray.panel;
    expect(panel.x - panel.w / 2 - room.right).toBeGreaterThanOrEqual(7);
    expect(room.left).toBeGreaterThanOrEqual(200);
    // The tray's panel: x 530-792, y 56-442 (§21.6).
    expect(box('panel', panel.x, panel.y, panel.w, panel.h)).toMatchObject({
      left: 530,
      right: 792,
      top: 56,
      bottom: 442,
    });
  });

  it('landscape: delivery area from layout.json, right of the client column, inside the frame', () => {
    const w = ROOM_LANDSCAPE.deliveryWindow;
    expect(w).toEqual(layout.landscapeRoom.deliveryWindow);
    expect(w).toEqual({ left: 200, top: 48, right: 800, bottom: 450 });
    expect(w.right).toBeLessThanOrEqual(ROOM_LANDSCAPE.frame.width);
    expect(w.bottom).toBeLessThanOrEqual(ROOM_LANDSCAPE.frame.height);
    // The cleaned room is inside it, with room to drop trash on both sides.
    const room = silhouette(ROOM_LANDSCAPE.anchor.clean);
    expect(room.left - w.left).toBeGreaterThanOrEqual(40);
    expect(w.right - room.right).toBeGreaterThanOrEqual(200);
  });

  it('landscape: zone tabs in a column (step 52), cards 2 × 2 on the panel', () => {
    const tabs = ROOM_LANDSCAPE.zoneTabs;
    expect(tabs.kind).toBe('column');
    if (tabs.kind !== 'column') return;
    expect([0, 6].map((i) => columnTabCentre(tabs, i))).toEqual([
      { x: 586, y: 92 },
      { x: 586, y: 404 },
    ]);
    const centres = ROOM_LANDSCAPE.cards.slots.map((_, i) =>
      cardCentre(ROOM_LANDSCAPE.cards, i, 74),
    );
    expect(centres).toEqual([
      { x: 673, y: 107 },
      { x: 747, y: 107 },
      { x: 673, y: 191 },
      { x: 747, y: 191 },
    ]);
    expect(cardCentre(ROOM_LANDSCAPE.cards, 4, 74)).toBeNull();
    // Every card and tab lies on the panel.
    const panel = ROOM_LANDSCAPE.tray.panel;
    const onPanel = box('panel', panel.x, panel.y, panel.w, panel.h);
    for (const t of landscapeTargets().filter((b) => /zone|card/.test(b.name))) {
      expect(t.left).toBeGreaterThanOrEqual(onPanel.left);
      expect(t.right).toBeLessThanOrEqual(onPanel.right);
      expect(t.top).toBeGreaterThanOrEqual(onPanel.top);
      expect(t.bottom).toBeLessThanOrEqual(onPanel.bottom);
    }
  });

  it('landscape: targets at least 44 × 44, 8 px apart, inside the frame (docs/FEEL.md)', () => {
    const targets = landscapeTargets();
    for (const t of targets) {
      expect(t.right - t.left, t.name).toBeGreaterThanOrEqual(MIN_TOUCH);
      expect(t.bottom - t.top, t.name).toBeGreaterThanOrEqual(MIN_TOUCH);
      expect(t.left, t.name).toBeGreaterThanOrEqual(0);
      expect(t.right, t.name).toBeLessThanOrEqual(800);
    }
    for (let i = 0; i < targets.length; i++) {
      for (let j = i + 1; j < targets.length; j++) {
        const a = targets[i]!;
        const b = targets[j]!;
        expect(gap(a, b), `${a.name} / ${b.name}`).toBeGreaterThanOrEqual(MIN_GAP);
      }
    }
  });

  it('shiftResult moves every coordinate of the panel, and nothing else', () => {
    const moved = shiftResult(ROOM_PORTRAIT.result, 440, -210);
    expect(moved.panel).toMatchObject({ x: 620, y: 316, top: 200, left: 448, right: 792, w: 344 });
    expect(moved.ribbon).toMatchObject({ x: 620, y: 200, w: 250 });
    expect(moved.stars.map((s) => [s.x, s.y])).toEqual([
      [556, 271],
      [620, 257],
      [684, 271],
    ]);
    expect(moved.zones).toEqual({ x: 620, y: 314 });
    expect(moved.payout).toMatchObject({ x: 620, xWithOffer: 536, y: 343, w: 112 });
    expect(moved.offer).toMatchObject({ x: 704, y: 343 });
    expect(moved.buttons.y).toBe(401);
    expect(moved.buttons.pair.double.x).toBe(507);
    expect(moved.buttons.pair.next).toMatchObject({ x: 636, xPlain: 568, w: 136, wPlain: 180 });
    expect(moved.buttons.pair.hub).toMatchObject({ x: 749, xPlain: 714, w: 74, wPlain: 96 });
    expect(moved.confettiY).toBe(186);
    expect(moved.streak).toMatchObject({ zonesY: 306, payoutY: 345 });
    // Sizes and scales stay as they are.
    expect(moved.starScale).toBe(RESULT_SCREEN.starScale);
    expect(moved.stars.map((s) => [s.k, s.angle])).toEqual(
      RESULT_SCREEN.stars.map((s) => [s.k, s.angle]),
    );
  });

  it('landscape result (§21.7): the shifted panel, the hub coin counter, the gift and the chip on the room', () => {
    const r = ROOM_LANDSCAPE.result;
    expect(r.panel).toMatchObject({ x: 620, y: 316, top: 200 });
    expect(r.panel.y + r.panel.h / 2).toBeLessThanOrEqual(450);
    expect(r.panelBelow).toBe(false);
    expect(r.counter).toEqual({ x: 58, y: 26, w: 92 });
    expect(r.gift).toMatchObject({ x: 230, y: 266, labelY: 198 });
    expect(r.chip).toEqual({ x: 230, y: 66, w: 150 });
    // The buttons' row: 8 px between targets, 6 px from the panel's sides at least.
    const { pair, y } = r.buttons;
    const row = [
      box('double', pair.double.x, y, pair.double.w, 50),
      box('next', pair.next.x, y, pair.next.w, 50),
      box('hub', pair.hub.x, y, pair.hub.w, 46),
    ];
    expect(gap(row[0]!, row[1]!)).toBeGreaterThanOrEqual(MIN_GAP);
    expect(gap(row[1]!, row[2]!)).toBeGreaterThanOrEqual(MIN_GAP);
    expect(row[0]!.left - r.panel.left).toBeGreaterThanOrEqual(6);
    expect(r.panel.right - row[2]!.right).toBeGreaterThanOrEqual(6);
  });

  it('landscape client: portrait and bubble in the column; on the result above the panel', () => {
    const { client, resultClient } = ROOM_LANDSCAPE;
    expect(client.portrait).toEqual({ x: 44, y: 94, scale: 0.62 });
    expect(client.bubble).toMatchObject({ x: 100, y: 190, w: 184, h: 80 });
    expect(client.bubble.tail).toEqual({ x: 40, y: 146, angle: 180 });
    expect(client.bubble.text).toEqual({ x: 22, w: 156 });
    expect(resultClient.portrait).toEqual({ x: 484, y: 94, scale: 0.62 });
    expect(resultClient.bubble).toMatchObject({ x: 655, y: 92, w: 262, h: 60 });
    expect(resultClient.bubble.tail.angle).toBe(90);
    expect(resultClient.bubble.text.x).toBe(536);
  });

  it('landscape overlays: settings moved by (220, −75), catalog fitted, gift centred', () => {
    expect(ROOM_LANDSCAPE.settingsPlace).toEqual({ x: 220, y: -75, scale: 1 });
    expect(ROOM_LANDSCAPE.catalogPlace).toEqual(
      fitColumn({ width: 360, height: 640 }, { width: 800, height: 450 }),
    );
    // The gift's panel (centre 180, 384 in portrait) lands in the frame's middle.
    const g = ROOM_LANDSCAPE.giftPlace;
    expect({ x: 180 + g.x, y: 384 + g.y }).toEqual({ x: 400, y: 225 });
  });
});
