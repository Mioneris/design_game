import type { ItemPlan } from '../presentation/item-plan';
import { project } from '../presentation/iso';
import type { GalleryFrame } from './atlas-frames';

/** What a plan sprite needs to be drawn: the frame name and where its origin sits. */
export interface DrawableSprite {
  frame: string;
  origin: { x: number; y: number };
  /** Raster scale of the frame's atlas. */
  textureScale: number;
}

export interface FrameSource {
  frames: ReadonlyMap<string, GalleryFrame>;
}

/** Bounding box in base px around the anchor. */
export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export const emptyBounds = (): Bounds => ({
  minX: Infinity,
  minY: Infinity,
  maxX: -Infinity,
  maxY: -Infinity,
});

/** Draws one frame so that its origin lands on (x, y) of the context. Returns false for a missing frame. */
export function drawSprite(
  ctx: CanvasRenderingContext2D,
  source: FrameSource,
  sprite: DrawableSprite,
  x: number,
  y: number,
): boolean {
  const frame = source.frames.get(sprite.frame);
  if (!frame) return false;
  const k = sprite.textureScale;
  // The frame is trimmed: put it at its offset inside the untrimmed picture, then hang the picture
  // on its origin.
  ctx.drawImage(
    frame.image,
    frame.x,
    frame.y,
    frame.w,
    frame.h,
    x + (frame.offsetX - sprite.origin.x * frame.sourceW) / k,
    y + (frame.offsetY - sprite.origin.y * frame.sourceH) / k,
    frame.w / k,
    frame.h / k,
  );
  return true;
}

/** Draws an item at its place in the room (T7 projection). Returns the names of missing frames. */
export function drawItem(
  ctx: CanvasRenderingContext2D,
  source: FrameSource,
  plan: ItemPlan,
  at: { x: number; y: number } = project(plan.place.u, plan.place.v, plan.place.z),
): string[] {
  const missing: string[] = [];
  for (const sprite of plan.sprites) {
    if (!drawSprite(ctx, source, sprite, at.x, at.y)) missing.push(sprite.frame);
  }
  if (plan.glow) {
    ctx.fillStyle = plan.glow.color;
    for (const ring of plan.glow.rings) {
      ctx.globalAlpha = ring.alpha;
      ctx.beginPath();
      ctx.ellipse(
        at.x + plan.glow.dx,
        at.y + plan.glow.dy,
        ring.radius,
        ring.radius,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  return missing;
}

/** Box of the item's pictures around its anchor (glow included), base px. */
export function boundsOf(source: FrameSource, plan: ItemPlan): Bounds {
  const box = emptyBounds();
  for (const sprite of plan.sprites) {
    const frame = source.frames.get(sprite.frame);
    if (!frame) continue;
    const k = sprite.textureScale;
    const left = (frame.offsetX - sprite.origin.x * frame.sourceW) / k;
    const top = (frame.offsetY - sprite.origin.y * frame.sourceH) / k;
    box.minX = Math.min(box.minX, left);
    box.minY = Math.min(box.minY, top);
    box.maxX = Math.max(box.maxX, left + frame.w / k);
    box.maxY = Math.max(box.maxY, top + frame.h / k);
  }
  if (plan.glow) {
    const r = Math.max(...plan.glow.rings.map((g) => g.radius));
    box.minX = Math.min(box.minX, plan.glow.dx - r);
    box.maxX = Math.max(box.maxX, plan.glow.dx + r);
    box.minY = Math.min(box.minY, plan.glow.dy - r);
    box.maxY = Math.max(box.maxY, plan.glow.dy + r);
  }
  return box;
}

/** Sizes a canvas for `box` (base px) at `scale` CSS px per base px and returns a ready context. */
export function prepareCanvas(
  canvas: HTMLCanvasElement,
  box: Bounds,
  scale: number,
): CanvasRenderingContext2D | null {
  const dpr = window.devicePixelRatio || 1;
  const cssW = Math.ceil((box.maxX - box.minX) * scale);
  const cssH = Math.ceil((box.maxY - box.minY) * scale);
  canvas.style.width = `${cssW}px`;
  canvas.style.height = `${cssH}px`;
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const k = scale * dpr;
  ctx.setTransform(k, 0, 0, k, -box.minX * k, -box.minY * k);
  ctx.imageSmoothingEnabled = true;
  return ctx;
}
