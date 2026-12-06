import { describe, expect, it } from 'vitest';
import {
  catalogGrid,
  catalogLayout,
  landscapeCatalogGrid,
  portraitCatalogGrid,
  MAIN_H,
  MAX_ROWS,
  TARGET_GAP,
  TARGET_H,
} from '../src/presentation/catalog-layout';

/** The touch areas of the sheet top to bottom: [top, bottom] in base px. */
function bands(withWorld: boolean): [string, number, number][] {
  const at = catalogLayout(withWorld);
  const band = (name: string, middle: number, h: number): [string, number, number] => [
    name,
    middle - h / 2,
    middle + h / 2,
  ];
  return [
    ...(at.section === null ? [] : [band('section', at.section, TARGET_H)]),
    band('styles', at.styles, TARGET_H),
    band('status', at.status, MAIN_H),
    band('rooms', at.rooms, TARGET_H),
    ['list', at.list - TARGET_H / 2, at.list + (MAX_ROWS - 1) * at.listStep + TARGET_H / 2],
    band('close', at.close, MAIN_H),
  ];
}

describe('catalogLayout', () => {
  for (const withWorld of [false, true]) {
    const name = withWorld ? 'in the hub (with «Мир»)' : 'in a room';

    it(`${name}: rows are 44 apart, so each row is a 44 px target`, () => {
      expect(catalogLayout(withWorld).listStep).toBe(TARGET_H);
    });

    it(`${name}: 8 px or more between the targets, top to bottom`, () => {
      const list = bands(withWorld);
      for (let i = 1; i < list.length; i++) {
        const [above, , bottom] = list[i - 1]!;
        const [below, top] = list[i]!;
        expect(top - bottom, `${above} → ${below}`).toBeGreaterThanOrEqual(TARGET_GAP);
      }
    });

    it(`${name}: seven rows and the close button fit in the panel, the panel in the frame`, () => {
      const at = catalogLayout(withWorld);
      const top = at.panel.y - at.panel.h / 2;
      const bottom = at.panel.y + at.panel.h / 2;
      expect(top).toBeGreaterThanOrEqual(0);
      expect(bottom).toBeLessThanOrEqual(640);
      const list = bands(withWorld);
      expect(list[0]![1]).toBeGreaterThan(at.title);
      expect(list[list.length - 1]![2]).toBeLessThanOrEqual(bottom);
    });
  }

  it('the title stays clear of the first tabs', () => {
    for (const withWorld of [false, true]) {
      const at = catalogLayout(withWorld);
      expect((at.section ?? at.styles) - TARGET_H / 2 - at.title).toBeGreaterThanOrEqual(12);
    }
  });
});

describe('catalogGrid (Р8d)', () => {
  it('portrait: the numbers of the sheet before Р8d', () => {
    const at = catalogLayout(true);
    const grid = portraitCatalogGrid(true);
    expect(grid.panel).toEqual(at.panel);
    expect(grid.title).toEqual({ x: 110, y: at.title });
    expect(grid.style(0, 3)).toEqual({ x: 78, y: at.styles, w: 96 });
    expect(grid.room(3, 4)).toEqual({ x: 300, y: at.rooms, w: 76 });
    expect(grid.rows).toMatchObject({ first: at.list, step: 44, left: 32, right: 328 });
    expect(grid.themes).toMatchObject({ first: 176, step: 56 });
    expect(grid.close).toEqual({ x: 180, y: at.close, w: 120, primary: true });
    expect(catalogGrid(false, true).rows).toEqual(grid.rows);
    expect(catalogGrid(true, true).panel.w).toBe(744);
  });

  for (const withWorld of [false, true]) {
    const grid = landscapeCatalogGrid(withWorld);
    const { panel } = grid;
    const inside = (x: number, y: number, w: number, h: number) => {
      expect(x - w / 2).toBeGreaterThanOrEqual(panel.x - panel.w / 2);
      expect(x + w / 2).toBeLessThanOrEqual(panel.x + panel.w / 2);
      expect(y - h / 2).toBeGreaterThanOrEqual(panel.y - panel.h / 2);
      expect(y + h / 2).toBeLessThanOrEqual(panel.y + panel.h / 2);
    };

    it(`landscape${withWorld ? ' (hub)' : ' (room)'}: STYLE §21.8 numbers`, () => {
      expect(panel).toEqual({ x: 400, y: 225, w: 744, h: 386 });
      expect([0, 1, 2].map((i) => grid.style(i, 3).y)).toEqual([156, 208, 260]);
      expect(grid.buyStyle).toEqual({ x: 162, y: 318, w: 240 });
      expect(grid.close).toMatchObject({ x: 162, y: 376, w: 240 });
      expect([0, 1, 2, 3].map((i) => Math.round(grid.room(i, 4).x))).toEqual([354, 471, 587, 704]);
      expect(grid.rows.first + 6 * grid.rows.step).toBe(384);
      expect(grid.sections?.map((s) => s.x) ?? null).toEqual(withWorld ? [100, 224] : null);
    });

    it(`landscape${withWorld ? ' (hub)' : ' (room)'}: targets in the panel, 8 px apart`, () => {
      // Left column, top to bottom: [top, bottom] of each target.
      const column: [number, number][] = [
        ...(grid.sections
          ? [[grid.sections[0]!.y - 22, grid.sections[0]!.y + 22] as [number, number]]
          : []),
        ...[0, 1, 2].map(
          (i) => [grid.style(i, 3).y - 22, grid.style(i, 3).y + 22] as [number, number],
        ),
        [grid.buyStyle.y - 25, grid.buyStyle.y + 25],
        [grid.close.y - 25, grid.close.y + 25],
      ];
      for (let i = 1; i < column.length; i++)
        expect(column[i]![0] - column[i - 1]![1]).toBeGreaterThanOrEqual(TARGET_GAP);
      inside(grid.close.x, grid.close.y, grid.close.w, 50);
      // Rooms across, then the rows below them.
      for (let i = 1; i < 4; i++) {
        const a = grid.room(i - 1, 4);
        const b = grid.room(i, 4);
        expect(b.x - b.w / 2 - (a.x + a.w / 2)).toBeGreaterThanOrEqual(TARGET_GAP);
      }
      inside(grid.room(0, 4).x, grid.rows.first, grid.room(0, 4).w, 44);
      inside(grid.room(3, 4).x, grid.rows.first, grid.room(3, 4).w, 44);
      expect(grid.rows.first - 22 - (grid.room(0, 4).y + 22)).toBeGreaterThanOrEqual(TARGET_GAP);
      inside(
        (grid.rows.left + grid.rows.right) / 2,
        grid.rows.first + (MAX_ROWS - 1) * 44,
        458,
        44,
      );
      const lastTheme = grid.themes.first + 5 * grid.themes.step;
      inside(grid.themes.button.x, lastTheme, grid.themes.button.w, 50);
      inside(grid.themes.button.x, grid.themes.first, grid.themes.button.w, 50);
      expect(grid.themes.step - 50).toBeGreaterThanOrEqual(TARGET_GAP);
      // The left column and the right one do not meet.
      expect(grid.rows.left - (grid.close.x + grid.close.w / 2)).toBeGreaterThanOrEqual(TARGET_GAP);
    });
  }
});
