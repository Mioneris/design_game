import { describe, expect, it } from 'vitest';
import {
  BASE_HEIGHT,
  BASE_WIDTH,
  HUB_SCREEN,
  RESULT_SCREEN,
  SCREEN,
} from '../src/presentation/layout';
import {
  LAYOUT_CONFIG,
  layoutChanges,
  screenKind,
  screenLayout,
  type LayoutConfig,
  type FlaggedScreen,
  type ScreenId,
} from '../src/presentation/screen-layout';

const SCREENS: FlaggedScreen[] = ['hub', 'room', 'result', 'catalog', 'settings'];
const allOn: LayoutConfig = {
  ...LAYOUT_CONFIG,
  landscape: { hub: true, room: true, result: true, catalog: true, settings: true },
};

describe('screen layout (Р8a)', () => {
  it('every flag of layout.json is off: no screen is ready in landscape yet', () => {
    for (const screen of SCREENS) expect(LAYOUT_CONFIG.landscape[screen]).toBe(false);
  });

  it('with the flags off every screen gets the portrait set and the 360 × 640 frame in both modes', () => {
    for (const screen of SCREENS) {
      for (const mode of ['portrait', 'landscape'] as const) {
        const layout = screenLayout(screen, mode);
        expect(layout.kind).toBe('portrait');
        expect(layout.frame).toEqual({ width: BASE_WIDTH, height: BASE_HEIGHT });
        expect(layout.room).toBe(SCREEN);
        expect(layout.hub).toBe(HUB_SCREEN);
        expect(layout.result).toBe(RESULT_SCREEN);
      }
    }
  });

  it('a screen is landscape only in a landscape window, with its flag on and its grid built', () => {
    const built = new Set<ScreenId>(['hub']);
    expect(screenKind('hub', 'landscape', allOn, built)).toBe('landscape');
    expect(screenKind('hub', 'portrait', allOn, built)).toBe('portrait');
    expect(screenKind('room', 'landscape', allOn, built)).toBe('portrait');
    expect(screenKind('hub', 'landscape', LAYOUT_CONFIG, built)).toBe('portrait');
  });

  it('a turn rebuilds a scene only when its layout changes', () => {
    for (const screen of SCREENS) {
      expect(layoutChanges(screen, 'portrait', 'landscape')).toBe(false);
    }
    const built = new Set<ScreenId>(['hub']);
    expect(layoutChanges('hub', 'portrait', 'landscape', allOn, built)).toBe(true);
    expect(layoutChanges('hub', 'landscape', 'landscape', allOn, built)).toBe(false);
    expect(layoutChanges('room', 'portrait', 'landscape', allOn, built)).toBe(false);
  });
});
