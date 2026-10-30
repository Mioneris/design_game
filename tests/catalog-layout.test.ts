import { describe, expect, it } from 'vitest';
import {
  catalogLayout,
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
