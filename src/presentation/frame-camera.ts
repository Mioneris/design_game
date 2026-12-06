import Phaser from 'phaser';
import { screenLayout, type ScreenId, type ScreenLayout } from './screen-layout';
import type { Viewport, ViewportState } from './viewport';
import { fitFrame, type FrameFit, type Rect } from './viewport-math';

/**
 * Р8a: a scene's main camera shows its screen's frame in the middle of the whole-window canvas.
 * The scene asks this for its layout (`layout`) and for the part of the world the canvas shows
 * (`visible`); it never reads the window. The backdrop beyond the frame is drawn out to the bleed
 * once (`frame-bleed.ts`), so a change of the window only refits the camera; when a change of mode
 * changes the screen's layout, `rebuild` is called instead (the scene restarts from the session, as
 * for a change of language).
 */
export class FrameCamera {
  private fit!: FrameFit;
  private screenLayout: ScreenLayout;
  private readonly unsubscribe: () => void;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly viewport: Viewport,
    private readonly screen: ScreenId,
    private readonly rebuild: () => void = () => scene.scene.restart(),
  ) {
    this.screenLayout = screenLayout(screen, viewport.current.mode);
    this.apply(viewport.current);
    this.unsubscribe = viewport.subscribe((state) => this.onChange(state));
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.destroy());
  }

  get layout(): ScreenLayout {
    return this.screenLayout;
  }

  /** The part of the world the canvas shows, in base units; the frame (0, 0, frame size) is inside it. */
  get visible(): Rect {
    return this.fit.visible;
  }

  /**
   * The window's mode now asks for another layout than the scene was built with: the scene owes a
   * rebuild (Р8b: the hub puts it off while it is busy riding or unwrapping).
   */
  get stale(): boolean {
    return screenLayout(this.screen, this.viewport.current.mode).kind !== this.screenLayout.kind;
  }

  /**
   * Takes the layout the window's mode asks for now, for a scene that moves its own few pieces
   * instead of being rebuilt (the loading screen, Р8d), and fits the camera to it.
   */
  adopt(): void {
    this.screenLayout = screenLayout(this.screen, this.viewport.current.mode);
    this.apply(this.viewport.current);
  }

  destroy(): void {
    this.unsubscribe();
  }

  private onChange(state: ViewportState): void {
    // The camera follows the window at once, also when the scene is to be rebuilt: a rebuild that
    // waits (a ride in progress) still shows its frame whole and centred meanwhile.
    this.apply(state);
    if (this.stale) this.rebuild();
  }

  private apply(state: ViewportState): void {
    const { frame } = this.screenLayout;
    this.fit = fitFrame(state.canvas, state.pixelRatio, frame);
    const camera = this.scene.cameras.main;
    camera.setViewport(0, 0, state.canvas.width, state.canvas.height);
    camera.setZoom(this.fit.zoom).centerOn(frame.width / 2, frame.height / 2);
    // The audit and the dev panel read where the frame is on the page (no other way out of the canvas).
    const { x, y, width, height } = this.fit.frameOnPage;
    this.scene.game.canvas.dataset.frame = [x, y, width, height].map((v) => v.toFixed(1)).join(',');
    this.scene.game.canvas.dataset.mode = state.mode;
    // The size of the frame in base units: 360 × 640, or 800 × 450 for a landscape screen (Р8b).
    this.scene.game.canvas.dataset.base = `${frame.width},${frame.height}`;
  }
}
