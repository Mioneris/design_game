import { layoutMode, type LayoutMode } from './layout-mode';
import {
  LANDSCAPE_FRAME,
  LAYOUT_CONFIG,
  PORTRAIT_FRAME,
  screenKind,
  type LayoutConfig,
  type FlaggedScreen,
} from './screen-layout';
import { RENDER_ZOOM } from './layout';
import { CANVAS_LIMITS, planCanvas, type CanvasPlan, type Size } from './viewport-math';

/** What the window is now, as the scenes need it. */
export interface ViewportState {
  readonly mode: LayoutMode;
  /** The window, CSS px. */
  readonly window: Size;
  readonly dpr: number;
  readonly canvas: Size;
  /** Canvas pixels per CSS pixel. */
  readonly pixelRatio: number;
}

/**
 * A window that keeps changing size (a drag of its edge, the bars of a mobile browser) is followed
 * once it has stood still this long; in between the canvas is only stretched by its CSS (100%), so
 * nothing blinks.
 */
const SETTLE_MS = 120;

const SCREENS: readonly FlaggedScreen[] = ['hub', 'room', 'result', 'catalog', 'settings'];

/**
 * Р8a, the window's controller (instead of Phaser's Scale.FIT): the canvas covers the whole window,
 * its pixels are planned here (`planCanvas`: DPR, the frame's zoom cap, the pixel budget) and the
 * mode is decided here (`layoutMode`, with its hysteresis). Scenes subscribe through `FrameCamera`
 * and never read the window themselves. `?mode=landscape|portrait` forces the mode in a dev build.
 */
export class Viewport {
  private state: ViewportState;
  private readonly listeners = new Set<(state: ViewportState, previous: ViewportState) => void>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private resizeCanvas: ((size: Size) => void) | null = null;

  constructor(
    private readonly forced: LayoutMode | null = forcedMode(),
    private readonly config: LayoutConfig = LAYOUT_CONFIG,
  ) {
    this.state = this.measure(null);
    window.addEventListener('resize', this.onResize);
    window.visualViewport?.addEventListener('resize', this.onResize);
  }

  get current(): ViewportState {
    return this.state;
  }

  /** The canvas the game starts with. */
  get canvas(): Size {
    return this.state.canvas;
  }

  /** The game's way to give its canvas new pixels (Phaser's `scale.resize`). */
  bindCanvas(resize: (size: Size) => void): void {
    this.resizeCanvas = resize;
  }

  subscribe(listener: (state: ViewportState, previous: ViewportState) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  destroy(): void {
    if (this.timer) clearTimeout(this.timer);
    window.removeEventListener('resize', this.onResize);
    window.visualViewport?.removeEventListener('resize', this.onResize);
    this.listeners.clear();
  }

  /** Measures again now (the audit and a turn of the device do not wait for the settle). */
  refresh(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const previous = this.state;
    const next = this.measure(previous.mode);
    if (sameState(previous, next)) return;
    this.state = next;
    if (!sameSize(previous.canvas, next.canvas)) this.resizeCanvas?.(next.canvas);
    for (const listener of [...this.listeners]) listener(next, previous);
  }

  private readonly onResize = (): void => {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.refresh(), SETTLE_MS);
  };

  private measure(previous: LayoutMode | null): ViewportState {
    const size = { width: window.innerWidth, height: window.innerHeight };
    const dpr = window.devicePixelRatio || 1;
    const mode = this.forced ?? layoutMode(size.width, size.height, previous, this.config.mode);
    const plan: CanvasPlan = planCanvas(size, dpr, this.modeFrame(mode), {
      ...CANVAS_LIMITS,
      maxFrameZoom: RENDER_ZOOM,
    });
    return { mode, window: size, dpr, canvas: plan.canvas, pixelRatio: plan.pixelRatio };
  }

  /**
   * The frame the canvas's pixels are planned for: the landscape one once any screen is landscape,
   * so a scene change never reallocates the canvas.
   */
  private modeFrame(mode: LayoutMode): Size {
    const anyLandscape = SCREENS.some((s) => screenKind(s, mode, this.config) === 'landscape');
    return anyLandscape ? LANDSCAPE_FRAME : PORTRAIT_FRAME;
  }
}

function sameSize(a: Size, b: Size): boolean {
  return a.width === b.width && a.height === b.height;
}

function sameState(a: ViewportState, b: ViewportState): boolean {
  return (
    a.mode === b.mode &&
    a.dpr === b.dpr &&
    sameSize(a.window, b.window) &&
    sameSize(a.canvas, b.canvas)
  );
}

/** `?mode=landscape|portrait` of a dev or preview build; the production build ignores the address. */
function forcedMode(): LayoutMode | null {
  if (typeof __DEV_PANEL__ === 'undefined' || !__DEV_PANEL__ || typeof location === 'undefined') {
    return null;
  }
  const asked = new URLSearchParams(location.search).get('mode');
  return asked === 'landscape' || asked === 'portrait' ? asked : null;
}

/** One line for the dev panel: the mode, the window and the canvas's pixels. */
export function describeViewport(state: ViewportState): string {
  const { mode, window: w, canvas: c, dpr } = state;
  const mpix = ((c.width * c.height) / 1e6).toFixed(2);
  return `${mode} ${w.width}×${w.height}@${dpr} → ${c.width}×${c.height} (${mpix} Mpx)`;
}
