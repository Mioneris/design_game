/**
 * Р8: portrait or landscape, by the shape of the window (not by the device). Pure maths without
 * Phaser or the page, so the tests can reach it.
 */

export type LayoutMode = 'portrait' | 'landscape';

export interface ModeConfig {
  /** Landscape from this width / height up (layout.json, a hypothesis of HQ). */
  readonly landscapeAt: number;
  /** Half-width of the band around the threshold where the mode stays as it was. */
  readonly hysteresis: number;
}

/**
 * The mode for a window of this size. Inside `landscapeAt ± hysteresis` the previous mode stays,
 * so a window dragged around the threshold does not flicker between the two; with no previous
 * mode (the first look) the threshold alone decides.
 */
export function layoutMode(
  width: number,
  height: number,
  previous: LayoutMode | null,
  config: ModeConfig,
): LayoutMode {
  if (!(width > 0) || !(height > 0)) return previous ?? 'portrait';
  const ratio = width / height;
  const { landscapeAt, hysteresis } = config;
  if (ratio >= landscapeAt + hysteresis) return 'landscape';
  if (ratio < landscapeAt - hysteresis) return 'portrait';
  if (previous) return previous;
  return ratio >= landscapeAt ? 'landscape' : 'portrait';
}
