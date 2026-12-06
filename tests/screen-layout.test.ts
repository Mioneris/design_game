import { describe, expect, it } from 'vitest';
import { BASE_HEIGHT, BASE_WIDTH, RESULT_SCREEN, SCREEN } from '../src/presentation/layout';
import { HUB_LANDSCAPE, HUB_PORTRAIT } from '../src/presentation/hub-grid';
import {
  LANDSCAPE_FRAME,
  LAYOUT_CONFIG,
  layoutChanges,
  screenKind,
  screenLayout,
  type LayoutConfig,
  type FlaggedScreen,
  type ScreenId,
} from '../src/presentation/screen-layout';

const allOn: LayoutConfig = {
  ...LAYOUT_CONFIG,
  landscape: { hub: true, room: true, result: true, catalog: true, settings: true },
};

const NOT_YET: FlaggedScreen[] = ['room', 'result', 'catalog', 'settings'];

describe('screen layout (Р8a, Р8b)', () => {
  it('layout.json: the hub is on (Р8b), the other screens are not ready in landscape yet', () => {
    expect(LAYOUT_CONFIG.landscape.hub).toBe(true);
    for (const screen of NOT_YET) expect(LAYOUT_CONFIG.landscape[screen]).toBe(false);
  });

  it('the hub: portrait grid in portrait, the 800 × 450 frame and its own grid in landscape', () => {
    const portrait = screenLayout('hub', 'portrait');
    expect(portrait.kind).toBe('portrait');
    expect(portrait.frame).toEqual({ width: BASE_WIDTH, height: BASE_HEIGHT });
    expect(portrait.hub).toBe(HUB_PORTRAIT);
    const landscape = screenLayout('hub', 'landscape');
    expect(landscape.kind).toBe('landscape');
    expect(landscape.frame).toEqual({ width: 800, height: 450 });
    expect(landscape.frame).toEqual(LANDSCAPE_FRAME);
    expect(landscape.hub).toBe(HUB_LANDSCAPE);
  });

  it('with the flags off a screen gets the portrait set and the 360 × 640 frame in both modes', () => {
    for (const screen of NOT_YET) {
      for (const mode of ['portrait', 'landscape'] as const) {
        const layout = screenLayout(screen, mode);
        expect(layout.kind).toBe('portrait');
        expect(layout.frame).toEqual({ width: BASE_WIDTH, height: BASE_HEIGHT });
        expect(layout.room).toBe(SCREEN);
        expect(layout.hub).toBe(HUB_PORTRAIT);
        expect(layout.result).toBe(RESULT_SCREEN);
      }
    }
  });

  it('a screen is landscape only in a landscape window, with its flag on and its grid built', () => {
    const built = new Set<ScreenId>(['hub']);
    expect(screenKind('hub', 'landscape', allOn, built)).toBe('landscape');
    expect(screenKind('hub', 'portrait', allOn, built)).toBe('portrait');
    expect(screenKind('room', 'landscape', allOn, built)).toBe('portrait');
    const hubOff = { ...LAYOUT_CONFIG, landscape: { ...LAYOUT_CONFIG.landscape, hub: false } };
    expect(screenKind('hub', 'landscape', hubOff, built)).toBe('portrait');
  });

  it('a turn rebuilds a scene only when its layout changes', () => {
    for (const screen of NOT_YET) {
      expect(layoutChanges(screen, 'portrait', 'landscape')).toBe(false);
    }
    expect(layoutChanges('hub', 'portrait', 'landscape')).toBe(true);
    const built = new Set<ScreenId>(['hub']);
    expect(layoutChanges('hub', 'portrait', 'landscape', allOn, built)).toBe(true);
    expect(layoutChanges('hub', 'landscape', 'landscape', allOn, built)).toBe(false);
    expect(layoutChanges('room', 'portrait', 'landscape', allOn, built)).toBe(false);
  });
});
