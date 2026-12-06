import { describe, expect, it } from 'vitest';
import layout from '../src/content/layout.json';
import {
  chipLefts,
  HUB_LANDSCAPE,
  HUB_PORTRAIT,
  hubBackdropTiles,
  pipCenters,
  worldToFrame,
  type HubGrid,
} from '../src/presentation/hub-grid';
import { HUB_LANDSCAPE_SCREEN, HUB_SCREEN } from '../src/presentation/layout';
import { fitColumn, overlayRect } from '../src/presentation/overlay-place';

/** docs/FEEL.md: a touch target at least 44 × 44, main buttons 48; 8 px between targets. */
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

/** The touch areas of the hub's buttons (btn-secondary 46 high, btn-primary 50, the gear its hit). */
function targets(grid: HubGrid): Box[] {
  return [
    box('catalog', grid.catalog.x, grid.catalog.y, grid.catalog.w, 46),
    box('gear', grid.settings.x, grid.settings.y, grid.settings.hit, grid.settings.hit),
    box('start', grid.card.start.x, grid.card.start.y, grid.card.start.w, 50),
  ];
}

function gap(a: Box, b: Box): number {
  const dx = Math.max(a.left - b.right, b.left - a.right, 0);
  const dy = Math.max(a.top - b.bottom, b.top - a.bottom, 0);
  return Math.max(dx, dy);
}

describe('hub grid (Р8b, STYLE §21.2)', () => {
  it('portrait is HUB_SCREEN as before Р8b', () => {
    expect(HUB_PORTRAIT.world).toEqual({ dx: 0, dy: 0 });
    expect(HUB_PORTRAIT.coins).toBe(HUB_SCREEN.coins);
    // The catalog under the coins (38 lower) and the dots under the street (25 lower), as before.
    expect(HUB_PORTRAIT.catalog).toEqual({ x: 58, y: 64, w: 92 });
    expect(HUB_PORTRAIT.pips).toEqual({ x: HUB_SCREEN.street.x, y: HUB_SCREEN.street.y + 25 });
    expect(HUB_PORTRAIT.card.panel).toMatchObject({ x: 180, y: 534, w: 360, h: 212, kind: 'tray' });
    expect(HUB_PORTRAIT.card.chips.left).toBe(112);
    expect(HUB_PORTRAIT.goalStrip).toBe(true);
  });

  it('landscape takes §21.2 as it is', () => {
    const g = HUB_LANDSCAPE;
    expect(g.world).toEqual({ dx: 84, dy: 8 });
    expect(g.coins).toEqual({ x: 58, y: 26, w: 92 });
    expect(g.catalog).toEqual({ x: 58, y: 64, w: 92 });
    expect(g.street).toEqual({ x: 686, y: 26, w: 92 });
    expect(g.pips).toEqual({ x: 686, y: 51 });
    expect(g.settings).toEqual({ x: 778, y: 26, hit: 44 });
    expect(g.card.panel).toMatchObject({ x: 654, y: 253, w: 276, h: 378, kind: 'bubble' });
    expect(g.card.portrait).toEqual({ x: 654, y: 140, scale: 0.9 });
    expect(g.card.start).toEqual({ x: 654, y: 398, w: 236 });
    expect(g.card.chips).toMatchObject({ centerX: 654, y: 308, gap: 6, roomW: 80, trialW: 62 });
    // The goal strip does not come back (decision 30.10.2026; no place for it in §21.2).
    expect(g.goalStrip).toBe(false);
  });

  it('the landscape frame of the grid is the one of layout.json', () => {
    expect(HUB_LANDSCAPE_SCREEN.frame).toEqual(layout.landscapeFrame);
  });

  it('the card panel is x 516-792, y 64-442, inside the frame and clear of the house (x 148-380)', () => {
    const p = HUB_LANDSCAPE.card.panel;
    expect([p.x - p.w / 2, p.x + p.w / 2, p.y - p.h / 2, p.y + p.h / 2]).toEqual([
      516, 792, 64, 442,
    ]);
    const house = { left: 148, right: 380 };
    expect(p.x - p.w / 2).toBeGreaterThan(house.right);
    // The house's middle (x 180 on portrait's plan) is at 264, the lot (ends at 424) at 432.
    expect(worldToFrame(HUB_LANDSCAPE, { x: 180, y: 424 })).toEqual({ x: 264, y: 432 });
  });

  for (const [mode, grid] of [
    ['portrait', HUB_PORTRAIT],
    ['landscape', HUB_LANDSCAPE],
  ] as const) {
    it(`${mode}: every target is at least 44 × 44 and 8 px from the next`, () => {
      const all = targets(grid);
      for (const t of all) {
        expect(t.right - t.left, t.name).toBeGreaterThanOrEqual(MIN_TOUCH);
        expect(t.bottom - t.top, t.name).toBeGreaterThanOrEqual(MIN_TOUCH);
      }
      for (let i = 0; i < all.length; i++) {
        for (let j = i + 1; j < all.length; j++) {
          const a = all[i] as Box;
          const b = all[j] as Box;
          expect(gap(a, b), `${a.name} / ${b.name}`).toBeGreaterThanOrEqual(MIN_GAP);
        }
      }
    });
  }

  it('landscape: every target inside the 800 × 450 frame; the gear 16 px over the panel', () => {
    for (const t of targets(HUB_LANDSCAPE)) {
      expect(t.left).toBeGreaterThanOrEqual(0);
      expect(t.top).toBeGreaterThanOrEqual(0);
      expect(t.right).toBeLessThanOrEqual(800);
      expect(t.bottom).toBeLessThanOrEqual(450);
    }
    const gear = box('gear', 778, 26, 44, 44);
    expect(64 - gear.bottom).toBe(16);
  });
});

describe('chip row', () => {
  it('portrait: from the left edge, gap 6', () => {
    expect(chipLefts(HUB_PORTRAIT.card.chips, [80, 62])).toEqual([112, 198]);
    expect(chipLefts(HUB_PORTRAIT.card.chips, [80, 80, 62])).toEqual([112, 198, 284]);
  });

  it('landscape: centred on the panel (one room and the trial; two rooms and the trial)', () => {
    // 80 + 6 + 62 = 148 around 654: from 580.
    expect(chipLefts(HUB_LANDSCAPE.card.chips, [80, 62])).toEqual([580, 666]);
    // 80 + 6 + 80 + 6 + 62 = 234: from 537, the row ends at 771, inside the panel (516-792).
    expect(chipLefts(HUB_LANDSCAPE.card.chips, [80, 80, 62])).toEqual([537, 623, 709]);
    expect(chipLefts(HUB_LANDSCAPE.card.chips, [80])).toEqual([614]);
    expect(chipLefts(HUB_LANDSCAPE.card.chips, [])).toEqual([]);
  });
});

describe('room dots', () => {
  it('four dots of r 5 a step of 16 apart around the centre (§21.2: 662, 678, 694, 710)', () => {
    expect(pipCenters({ x: 686, y: 51 }, 4, 5, 6).map((p) => p.x)).toEqual([662, 678, 694, 710]);
    expect(pipCenters({ x: 266, y: 51 }, 3, 5, 6).map((p) => p.x)).toEqual([250, 266, 282]);
  });
});

describe('background tiles (§21.3)', () => {
  const TILE = 360;
  it('portrait as in Р8a: four tiles each side of the bleed, one more while panning', () => {
    const frame = { width: 360, height: 640 };
    expect(hubBackdropTiles(frame, 0, TILE, 1200, false)).toEqual([-4, -3, -2, -1, 0, 1, 2, 3, 4]);
    expect(hubBackdropTiles(frame, 0, TILE, 1200, true)).toEqual([
      -4, -3, -2, -1, 0, 1, 2, 3, 4, 5,
    ]);
  });

  it('landscape: the tiles start at the moved world and cover the frame and the bleed', () => {
    const frame = { width: 800, height: 450 };
    const tiles = hubBackdropTiles(frame, 84, TILE, 1200, false);
    const first = tiles[0] as number;
    const last = tiles[tiles.length - 1] as number;
    expect(84 + first * TILE).toBeLessThanOrEqual(-1200);
    expect(84 + (last + 1) * TILE).toBeGreaterThanOrEqual(800 + 1200);
    // Without bleed, a 21:9 window (133 past the frame on each side): −1…+2, as the reference's own
    // sum lays them (§21.3's text says −1…+1: tile +1 ends at x 804, short of the window's 933).
    expect(hubBackdropTiles(frame, 84, TILE, 133, false)).toEqual([-1, 0, 1, 2]);
    // 32:9 (400 on each side): −2…+3.
    expect(hubBackdropTiles(frame, 84, TILE, 400, false)).toEqual([-2, -1, 0, 1, 2, 3]);
  });

  it('the street pans one tile more to the right', () => {
    const frame = { width: 800, height: 450 };
    const still = hubBackdropTiles(frame, 84, 360, 133, false);
    expect(hubBackdropTiles(frame, 84, 360, 133, true)).toEqual([...still, 3]);
  });
});

describe('overlays over the landscape hub', () => {
  it('settings: portrait panel + (220, −75) (§21.9) — its centre (180, 300) at (400, 225)', () => {
    const p = HUB_LANDSCAPE.settingsPlace;
    expect(p).toEqual({ x: 220, y: -75, scale: 1 });
    expect({ x: 180 + p.x, y: 300 + p.y }).toEqual({ x: 400, y: 225 });
    expect(HUB_PORTRAIT.settingsPlace).toEqual({ x: 0, y: 0, scale: 1 });
  });

  it('catalog: the landscape sheet in place (Р8d); fitColumn centres the portrait one', () => {
    expect(HUB_LANDSCAPE.catalogPlace).toEqual({ x: 0, y: 0, scale: 1 });
    expect(HUB_LANDSCAPE.catalogLandscape).toBe(true);
    expect(HUB_PORTRAIT.catalogLandscape).toBe(false);
    const p = fitColumn({ width: 360, height: 640 }, { width: 800, height: 450 });
    expect(p.scale).toBeCloseTo(450 / 640);
    expect(p.y).toBeCloseTo(0);
    expect(p.x + (360 * p.scale) / 2).toBeCloseTo(400);
    expect(fitColumn({ width: 360, height: 640 }, { width: 360, height: 640 })).toEqual({
      x: 0,
      y: 0,
      scale: 1,
    });
  });

  it('a dim in a moved, scaled container still covers the frame and its bleed; touches in the frame only', () => {
    const frame = { width: 800, height: 450 };
    const place = { x: 220, y: -75, scale: 0.5 };
    const r = overlayRect(frame, 1200, place);
    // Back to the frame's coordinates: x' = place.x + x * scale.
    expect(place.x + r.x * place.scale).toBeCloseTo(-1200);
    expect(place.y + r.y * place.scale).toBeCloseTo(-1200);
    expect(r.width * place.scale).toBeCloseTo(800 + 2400);
    expect(r.height * place.scale).toBeCloseTo(450 + 2400);
    const touchLeft = place.x + (r.x + r.touch.x) * place.scale;
    const touchTop = place.y + (r.y + r.touch.y) * place.scale;
    expect([touchLeft, touchTop]).toEqual([0, 0]);
    expect(r.touch.width * place.scale).toBeCloseTo(800);
    expect(r.touch.height * place.scale).toBeCloseTo(450);
  });

  it('in place it is the portrait bleed box of Р8a', () => {
    const r = overlayRect({ width: 360, height: 640 }, 1200);
    expect(r).toEqual({
      x: -1200,
      y: -1200,
      width: 2760,
      height: 3040,
      touch: { x: 1200, y: 1200, width: 360, height: 640 },
    });
  });
});
