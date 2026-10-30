import Phaser from 'phaser';
import type { FeelSettings } from '../application/feel';
import {
  StableEdges,
  bandsGradientCss,
  layoutStrips,
  lerpEdges,
  rgbCss,
  type Box,
  type FrameEdges,
} from './backdrop-math';
import { readFrameEdges } from './frame-edges';

/** The page's own colour until the first look: the loading green (`index.html`, `LOADING`). */
const FIRST_LOOK = '#6fa86a';

/**
 * The page around the frame (Ф12 «Фон за кадром»): four blocks behind the canvas, painted with the
 * continuation of what the frame's edges show. The look comes from the pixels the game has just
 * drawn (`readFrameEdges`) and moves over `backdropFadeMs`, so a scene or a theme changes the page
 * with it, softly. No requests, no assets (T14).
 */
export class PageBackdrop {
  private readonly root: HTMLDivElement;
  private readonly blocks: Record<'top' | 'bottom' | 'left' | 'right', HTMLDivElement>;
  private shown: FrameEdges | null = null;
  private from: FrameEdges | null = null;
  private to: FrameEdges | null = null;
  private startedAt = 0;
  private frame = 0;
  private lastSampleAt = 0;
  private readonly stable = new StableEdges();
  private readonly onResize = (): void => this.paint();
  private onPostRender: () => void = () => undefined;

  constructor(
    private readonly game: Phaser.Game,
    private readonly feel: FeelSettings,
  ) {
    const make = (): HTMLDivElement => {
      const block = document.createElement('div');
      Object.assign(block.style, { position: 'absolute', background: FIRST_LOOK });
      return block;
    };
    this.blocks = { top: make(), bottom: make(), left: make(), right: make() };
    this.root = document.createElement('div');
    Object.assign(this.root.style, { position: 'fixed', inset: '0', zIndex: '0' });
    this.root.append(...Object.values(this.blocks));
    document.body.prepend(this.root);

    const renderer = game.renderer;
    if (renderer instanceof Phaser.Renderer.WebGL.WebGLRenderer) {
      this.onPostRender = () => this.sample(renderer.gl);
      renderer.on(Phaser.Renderer.Events.POST_RENDER, this.onPostRender);
    }
    game.scale.on(Phaser.Scale.Events.RESIZE, this.onResize);
    window.addEventListener('resize', this.onResize);
    game.events.once(Phaser.Core.Events.DESTROY, () => this.destroy());
  }

  destroy(): void {
    cancelAnimationFrame(this.frame);
    this.game.renderer.off(Phaser.Renderer.Events.POST_RENDER, this.onPostRender);
    this.game.scale.off(Phaser.Scale.Events.RESIZE, this.onResize);
    window.removeEventListener('resize', this.onResize);
    this.root.remove();
  }

  /** A frame has just been drawn: once in a while its edges are read; a camera fade is not read at all. */
  private sample(gl: WebGLRenderingContext | WebGL2RenderingContext): void {
    const now = performance.now();
    if (now - this.lastSampleAt < this.feel.get('backdropSampleMs')) return;
    this.lastSampleAt = now;
    // Reading pixels stalls the GPU: not while the page is hidden, nor when the frame fills the page.
    if (document.hidden || !this.hasStrips() || this.fading()) return;
    const settled = this.stable.offer(readFrameEdges(gl));
    if (settled) this.moveTo(settled, now);
  }

  /** Whether any part of the page lies outside the frame (a phone of exactly 9:16 has none). */
  private hasStrips(): boolean {
    const rect = this.game.canvas.getBoundingClientRect();
    const strips = layoutStrips(
      { w: window.innerWidth, h: window.innerHeight },
      { x: rect.left, y: rect.top, w: rect.width, h: rect.height },
    );
    return Object.values(strips).some((box) => box.w > 0 && box.h > 0);
  }

  /** A fade in or out of the camera is a change of the whole picture that the page does not follow. */
  private fading(): boolean {
    return this.game.scene
      .getScenes(true)
      .some(
        (scene) =>
          scene.cameras.main.fadeEffect.isRunning || scene.cameras.main.flashEffect.isRunning,
      );
  }

  private moveTo(edges: FrameEdges, now: number): void {
    this.from = this.shown ?? edges;
    this.to = edges;
    this.startedAt = now;
    cancelAnimationFrame(this.frame);
    if (!this.shown) {
      this.shown = edges;
      this.paint();
      return;
    }
    this.step();
  }

  private step = (): void => {
    const { from, to } = this;
    if (!from || !to) return;
    const ms = Math.max(1, this.feel.get('backdropFadeMs'));
    const t = Math.min(1, (performance.now() - this.startedAt) / ms);
    this.shown = lerpEdges(from, to, t);
    this.paint();
    if (t < 1) this.frame = requestAnimationFrame(this.step);
  };

  /** The blocks over the page minus the canvas, in the colours of the moment. */
  private paint(): void {
    const look = this.shown;
    if (!look) return;
    const rect = this.game.canvas.getBoundingClientRect();
    const frame: Box = { x: rect.left, y: rect.top, w: rect.width, h: rect.height };
    const strips = layoutStrips({ w: window.innerWidth, h: window.innerHeight }, frame);
    for (const key of ['top', 'bottom', 'left', 'right'] as const) {
      const box = strips[key];
      const style = this.blocks[key].style;
      style.display = box.w > 0 && box.h > 0 ? 'block' : 'none';
      style.left = `${box.x}px`;
      style.top = `${box.y}px`;
      style.width = `${box.w}px`;
      style.height = `${box.h}px`;
    }
    this.blocks.top.style.background = rgbCss(look.top);
    this.blocks.bottom.style.background = rgbCss(look.bottom);
    this.blocks.left.style.background = bandsGradientCss(look.left);
    this.blocks.right.style.background = bandsGradientCss(look.right);
  }
}
