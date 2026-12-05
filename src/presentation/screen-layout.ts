import layout from '../content/layout.json';
import { BASE_HEIGHT, BASE_WIDTH, HUB_SCREEN, RESULT_SCREEN, SCREEN } from './layout';
import type { LayoutMode, ModeConfig } from './layout-mode';
import type { Size } from './viewport-math';

/**
 * Р8: the one place a scene learns how its screen is laid out. A scene asks for its screen in the
 * current mode and gets the frame its camera fits and the grid of the screen; it never sees the
 * window. A screen is landscape only when the window is and its flag in layout.json is on (Р8b-Р8d
 * turn them on one by one); until then it is the portrait column of before, centred.
 */

/** Screens with a flag in layout.json ("ready in landscape"). */
export type FlaggedScreen = 'hub' | 'room' | 'result' | 'catalog' | 'settings';
/** The loading screen has no flag yet (Р8d): a centred title and bar over one colour. */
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
/** The logical landscape frame (a stub of 16:9 until the reference of Р8э). */
export const LANDSCAPE_FRAME: Size = LAYOUT_CONFIG.landscapeFrame;

/** The portrait grids (prototypes/ui.html, STYLE §12, §18): the same set as before Р8. */
export interface PortraitLayout {
  readonly kind: 'portrait';
  readonly frame: Size;
  readonly room: typeof SCREEN;
  readonly hub: typeof HUB_SCREEN;
  readonly result: typeof RESULT_SCREEN;
}

/** Р8b-Р8d add the landscape grids here, one screen at a time. */
export type ScreenLayout = PortraitLayout;

const PORTRAIT: PortraitLayout = {
  kind: 'portrait',
  frame: PORTRAIT_FRAME,
  room: SCREEN,
  hub: HUB_SCREEN,
  result: RESULT_SCREEN,
};

/**
 * Screens that have a landscape grid in code. A flag of layout.json turned on for a screen that is
 * not here yet keeps it portrait: the flag says "approved", this set says "built".
 */
const LANDSCAPE_BUILT: ReadonlySet<ScreenId> = new Set<ScreenId>();

/** How `screen` is laid out in `mode`. */
export function screenKind(
  screen: ScreenId,
  mode: LayoutMode,
  config: LayoutConfig = LAYOUT_CONFIG,
  built: ReadonlySet<ScreenId> = LANDSCAPE_BUILT,
): LayoutMode {
  const flag = screen === 'loading' ? false : config.landscape[screen];
  return mode === 'landscape' && flag && built.has(screen) ? 'landscape' : 'portrait';
}

/** The frame and the grid of `screen` in `mode`. */
export function screenLayout(
  screen: ScreenId,
  mode: LayoutMode,
  config: LayoutConfig = LAYOUT_CONFIG,
): ScreenLayout {
  // Until Р8b no screen has a landscape grid: every mode gets the portrait set.
  void screenKind(screen, mode, config);
  return PORTRAIT;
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
