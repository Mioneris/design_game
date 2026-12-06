import layout from '../content/layout.json';
import { HUB_LANDSCAPE, HUB_PORTRAIT, type HubGrid } from './hub-grid';
import { BASE_HEIGHT, BASE_WIDTH } from './layout';
import type { LayoutMode, ModeConfig } from './layout-mode';
import { ROOM_LANDSCAPE, ROOM_PORTRAIT, type RoomGrid } from './room-grid';
import { fitColumn, type OverlayPlace } from './overlay-place';
import type { Size } from './viewport-math';

/**
 * Р8: the one place a scene learns how its screen is laid out. A scene asks for its screen in the
 * current mode and gets the frame its camera fits and the grid of the screen; it never sees the
 * window. A screen is landscape only when the window is and its flag in layout.json is on (Р8b-Р8d
 * turn them on one by one); until then it is the portrait column of before, centred.
 */

/** Screens with a flag in layout.json ("ready in landscape"). */
export type FlaggedScreen = 'hub' | 'room' | 'result' | 'catalog' | 'settings';
/**
 * The loading screen has no flag (Р8d): a title and a bar in the middle of one colour, in the
 * frame of the window's mode (STYLE §21.10), so that its size matches the screens after it.
 */
export type ScreenId = FlaggedScreen | 'loading';

export interface LayoutConfig {
  readonly mode: ModeConfig;
  readonly landscapeFrame: Size;
  readonly landscape: Readonly<Record<FlaggedScreen, boolean>>;
}

/** layout.json, shape checked by tools/validate-content. */
export const LAYOUT_CONFIG: LayoutConfig = {
  mode: layout.mode,
  landscapeFrame: { width: layout.landscapeFrame.width, height: layout.landscapeFrame.height },
  landscape: layout.landscape,
};

export const PORTRAIT_FRAME: Size = { width: BASE_WIDTH, height: BASE_HEIGHT };
/** The logical landscape frame (STYLE §21.1: 800 × 450). */
export const LANDSCAPE_FRAME: Size = LAYOUT_CONFIG.landscapeFrame;

/**
 * The frame and the grids of a screen. Portrait: prototypes/ui.html, STYLE §12, §18, the same set
 * as before Р8. Landscape (Р8b-Р8d, one screen at a time): the 800 × 450 frame and the grid of the
 * screen that is landscape (STYLE §21); the grids of the other screens stay portrait's, unused.
 */
export interface ScreenLayout {
  readonly kind: LayoutMode;
  readonly frame: Size;
  readonly hub: HubGrid;
  /** The room and its result (one scene: the result is played over the finished room). */
  readonly room: RoomGrid;
}

const PORTRAIT: ScreenLayout = {
  kind: 'portrait',
  frame: PORTRAIT_FRAME,
  hub: HUB_PORTRAIT,
  room: ROOM_PORTRAIT,
};

/** The landscape layouts by screen: Р8b the hub, Р8c the room with its result. */
const LANDSCAPE: Partial<Record<ScreenId, ScreenLayout>> = {
  hub: { ...PORTRAIT, kind: 'landscape', frame: LANDSCAPE_FRAME, hub: HUB_LANDSCAPE },
  room: { ...PORTRAIT, kind: 'landscape', frame: LANDSCAPE_FRAME, room: ROOM_LANDSCAPE },
  loading: { ...PORTRAIT, kind: 'landscape', frame: LANDSCAPE_FRAME },
};

/**
 * The flags a screen needs on to be landscape. The result is played in the room's scene over the
 * finished room, so the room is landscape only with both its own flag and the result's on.
 */
const FLAGS_OF: Readonly<Record<FlaggedScreen, readonly FlaggedScreen[]>> = {
  hub: ['hub'],
  room: ['room', 'result'],
  result: ['room', 'result'],
  catalog: ['catalog'],
  settings: ['settings'],
};

/**
 * Screens that have a landscape grid in code. A flag of layout.json turned on for a screen that is
 * not here yet keeps it portrait: the flag says "approved", this set says "built".
 */
const LANDSCAPE_BUILT: ReadonlySet<ScreenId> = new Set<ScreenId>(
  Object.keys(LANDSCAPE) as ScreenId[],
);

/** How `screen` is laid out in `mode`. */
export function screenKind(
  screen: ScreenId,
  mode: LayoutMode,
  config: LayoutConfig = LAYOUT_CONFIG,
  built: ReadonlySet<ScreenId> = LANDSCAPE_BUILT,
): LayoutMode {
  const flag =
    screen === 'loading' ? true : FLAGS_OF[screen].every((name) => config.landscape[name]);
  return mode === 'landscape' && flag && built.has(screen) ? 'landscape' : 'portrait';
}

/** The overlays a landscape grid carries: where the settings panel and the catalog sheet go. */
interface OverlayGrid {
  readonly settingsPlace: OverlayPlace;
  readonly catalogPlace: OverlayPlace;
  readonly catalogLandscape: boolean;
}

/**
 * The settings and the catalog over a landscape screen by their own flags (Р8d): with the flag on,
 * as the landscape grid puts them (STYLE §21.8, §21.9); with it off, the portrait panel fitted into
 * the middle of the frame, as before their landscape layouts.
 */
export function withOverlays<G extends OverlayGrid>(grid: G, frame: Size, config: LayoutConfig): G {
  const fitted = fitColumn(PORTRAIT_FRAME, frame);
  return {
    ...grid,
    settingsPlace: config.landscape.settings ? grid.settingsPlace : fitted,
    catalogPlace: config.landscape.catalog ? grid.catalogPlace : fitted,
    catalogLandscape: config.landscape.catalog && grid.catalogLandscape,
  };
}

/** The frame and the grid of `screen` in `mode`. */
export function screenLayout(
  screen: ScreenId,
  mode: LayoutMode,
  config: LayoutConfig = LAYOUT_CONFIG,
): ScreenLayout {
  if (screenKind(screen, mode, config) === 'portrait') return PORTRAIT;
  const layout = LANDSCAPE[screen];
  if (!layout) return PORTRAIT;
  if (screen === 'loading') return layout;
  return {
    ...layout,
    hub: withOverlays(layout.hub, layout.frame, config),
    room: withOverlays(layout.room, layout.frame, config),
  };
}

/**
 * Whether a change of mode changes the layout of `screen`: only then is the scene rebuilt (from
 * the session, like a change of language); otherwise the camera is refitted and nothing moves.
 */
export function layoutChanges(
  screen: ScreenId,
  from: LayoutMode,
  to: LayoutMode,
  config: LayoutConfig = LAYOUT_CONFIG,
  built: ReadonlySet<ScreenId> = LANDSCAPE_BUILT,
): boolean {
  return screenKind(screen, from, config, built) !== screenKind(screen, to, config, built);
}
