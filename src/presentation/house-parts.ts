import type { HouseShape } from '../domain/content';

/**
 * Art ids of the parts a house is built of (STYLE §14.2): `<part>[-<form>][-<body>]`, the first
 * form of a part and the body `classic` without a suffix, so the ids of the first house (Ф7) stay.
 * tools/validate-content.mjs keeps its own copy (`housePartIds`), which tests/house-parts.test.ts
 * holds equal to this one.
 */
export interface HouseParts {
  readonly facade: string;
  readonly roof: string;
  readonly door: string;
  readonly porch: string;
  readonly fence: string;
  /** The chimney leans on the side of the roof it sits on (`seat` of the roof art). */
  readonly chimney: (seat: 'f' | 'r') => string;
  readonly window: (state: 'closed' | 'open' | 'shut' | 'done', look?: string) => string;
}

const suffix = (form: string, first: string): string => (form === first ? '' : `-${form}`);

export function housePartsOf(shape: HouseShape): HouseParts {
  return {
    facade: `house-facade${suffix(shape.body, 'classic')}`,
    roof: `house-roof${suffix(shape.roof, 'gable')}${suffix(shape.body, 'classic')}`,
    door: `house-door${suffix(shape.door, 'panel')}`,
    porch: `house-porch${suffix(shape.porch, 'canopy')}`,
    fence: `house-fence${suffix(shape.fence, 'picket')}`,
    chimney: (seat) => `house-chimney${suffix(shape.chimney, 'brick')}-${seat}`,
    window: (state, look = '') =>
      `window-${state === 'done' ? `done-${look}` : state}${suffix(shape.windows, 'rect')}`,
  };
}
