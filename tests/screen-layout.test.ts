import { describe, expect, it } from 'vitest';
import { BASE_HEIGHT, BASE_WIDTH } from '../src/presentation/layout';
import { HUB_LANDSCAPE, HUB_PORTRAIT } from '../src/presentation/hub-grid';
import { ROOM_LANDSCAPE, ROOM_PORTRAIT } from '../src/presentation/room-grid';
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

/** Overlays over the hub and the room, not scenes of their own: no frame or grid of their own. */
const OVERLAYS: FlaggedScreen[] = ['catalog', 'settings'];

describe('screen layout (Р8a-Р8c)', () => {
  it('layout.json: every screen is on after Р8d', () => {
    expect(LAYOUT_CONFIG.landscape).toEqual(allOn.landscape);
  });

  it('the settings and the catalog over a landscape screen follow their own flags', () => {
    const fitted = { x: (800 - 360 * (450 / 640)) / 2, y: 0, scale: 450 / 640 };
    const on = screenLayout('hub', 'landscape', allOn);
    expect(on.hub.catalogLandscape).toBe(true);
    expect(on.hub.catalogPlace).toEqual({ x: 0, y: 0, scale: 1 });
    expect(on.hub.settingsPlace).toEqual({ x: 220, y: -75, scale: 1 });
    const offConfig: LayoutConfig = {
      ...allOn,
      landscape: { ...allOn.landscape, catalog: false, settings: false },
    };
    for (const screen of ['hub', 'room'] as const) {
      const off = screenLayout(screen, 'landscape', offConfig);
      const grid = screen === 'hub' ? off.hub : off.room;
      expect(grid.catalogLandscape).toBe(false);
      expect(grid.catalogPlace.scale).toBeCloseTo(fitted.scale);
      expect(grid.catalogPlace.x).toBeCloseTo(fitted.x);
      expect(grid.settingsPlace.x).toBeCloseTo(fitted.x);
    }
    const room = screenLayout('room', 'landscape', allOn).room;
    expect(room.catalogLandscape).toBe(true);
    expect(room.settingsPlace).toEqual({ x: 220, y: -75, scale: 1 });
  });

  it('the room: portrait grid in portrait, the 800 × 450 frame and its own grid in landscape', () => {
    const portrait = screenLayout('room', 'portrait');
    expect(portrait.kind).toBe('portrait');
    expect(portrait.room).toBe(ROOM_PORTRAIT);
    const landscape = screenLayout('room', 'landscape');
    expect(landscape.kind).toBe('landscape');
    expect(landscape.frame).toEqual(LANDSCAPE_FRAME);
    expect(landscape.room).toEqual(ROOM_LANDSCAPE);
    expect(landscape.room.frame).toEqual(LANDSCAPE_FRAME);
  });

  it('the room is landscape only with the result: they are one scene', () => {
    const built = new Set<ScreenId>(['hub', 'room']);
    const roomOnly = { ...allOn, landscape: { ...allOn.landscape, result: false } };
    const resultOnly = { ...allOn, landscape: { ...allOn.landscape, room: false } };
    expect(screenKind('room', 'landscape', allOn, built)).toBe('landscape');
    expect(screenKind('room', 'landscape', roomOnly, built)).toBe('portrait');
    expect(screenKind('room', 'landscape', resultOnly, built)).toBe('portrait');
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
    expect(landscape.hub).toEqual(HUB_LANDSCAPE);
  });

  it('the overlays have no frame of their own: the portrait set in both modes', () => {
    for (const screen of OVERLAYS) {
      for (const mode of ['portrait', 'landscape'] as const) {
        const layout = screenLayout(screen, mode);
        expect(layout.kind).toBe('portrait');
        expect(layout.frame).toEqual({ width: BASE_WIDTH, height: BASE_HEIGHT });
        expect(layout.room).toBe(ROOM_PORTRAIT);
        expect(layout.hub).toBe(HUB_PORTRAIT);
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
    for (const screen of OVERLAYS) {
      expect(layoutChanges(screen, 'portrait', 'landscape')).toBe(false);
    }
    expect(layoutChanges('hub', 'portrait', 'landscape')).toBe(true);
    expect(layoutChanges('room', 'portrait', 'landscape')).toBe(true);
    expect(layoutChanges('room', 'landscape', 'landscape')).toBe(false);
    const built = new Set<ScreenId>(['hub']);
    expect(layoutChanges('hub', 'portrait', 'landscape', allOn, built)).toBe(true);
    expect(layoutChanges('hub', 'landscape', 'landscape', allOn, built)).toBe(false);
    expect(layoutChanges('room', 'portrait', 'landscape', allOn, built)).toBe(false);
  });
});
