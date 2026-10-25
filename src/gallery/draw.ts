import type { ArtAsset } from '../presentation/art-manifest';
import { projectOffset } from '../presentation/iso';
import type { GalleryFrame } from './atlas-frames';

export interface DrawOptions {
  /** 1 or 2 CSS pixels per base pixel. */
  scale: number;
  grid: boolean;
  dark: boolean;
}

const MARGIN = 14;
const GRID_RANGE = 14;

interface Box {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** Area the card must show, in base pixels around the anchor: the picture and the footprint on the floor. */
function boxOf(asset: ArtAsset): Box {
  const { du, dv } = asset.footprint;
  const z = -asset.place.z;
  const corners = [
    projectOffset(0, 0, z),
    projectOffset(du, 0, z),
    projectOffset(du, dv, z),
    projectOffset(0, dv, z),
  ];
  return {
    minX: Math.min(-asset.anchor[0], ...corners.map((c) => c.x)) - MARGIN,
    minY: Math.min(-asset.anchor[1], ...corners.map((c) => c.y)) - MARGIN,
    maxX: Math.max(asset.size[0] - asset.anchor[0], ...corners.map((c) => c.x)) + MARGIN,
    maxY: Math.max(asset.size[1] - asset.anchor[1], ...corners.map((c) => c.y)) + MARGIN,
  };
}

/** Draws one asset with its anchor, the iso grid around it and the footprint. */
export function drawAsset(
  canvas: HTMLCanvasElement,
  asset: ArtAsset,
  frame: GalleryFrame | undefined,
  textureScale: number,
  options: DrawOptions,
): void {
  const box = boxOf(asset);
  const dpr = window.devicePixelRatio || 1;
  const cssW = Math.ceil((box.maxX - box.minX) * options.scale);
  const cssH = Math.ceil((box.maxY - box.minY) * options.scale);
  canvas.style.width = `${cssW}px`;
  canvas.style.height = `${cssH}px`;
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);

  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const k = options.scale * dpr;
  ctx.setTransform(k, 0, 0, k, -box.minX * k, -box.minY * k);
  ctx.imageSmoothingEnabled = true;

  const { place, footprint } = asset;
  const lift = -place.z;

  if (options.grid) {
    ctx.lineWidth = 1 / k;
    ctx.strokeStyle = options.dark ? 'rgba(255,255,255,0.18)' : 'rgba(40,30,70,0.18)';
    ctx.beginPath();
    for (let i = -GRID_RANGE; i <= GRID_RANGE; i += 1) {
      const fu = Math.floor(place.u) + i - place.u;
      const fv = Math.floor(place.v) + i - place.v;
      const a = projectOffset(fu, -GRID_RANGE, lift);
      const b = projectOffset(fu, GRID_RANGE, lift);
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      const c = projectOffset(-GRID_RANGE, fv, lift);
      const d = projectOffset(GRID_RANGE, fv, lift);
      ctx.moveTo(c.x, c.y);
      ctx.lineTo(d.x, d.y);
    }
    ctx.stroke();
  }

  if (frame) {
    // The frame is trimmed: put it at its offset inside the untrimmed picture, then move the picture so
    // that the manifest anchor lands on the canvas origin.
    ctx.drawImage(
      frame.image,
      frame.x,
      frame.y,
      frame.w,
      frame.h,
      (frame.offsetX - asset.anchor[0] * textureScale) / textureScale,
      (frame.offsetY - asset.anchor[1] * textureScale) / textureScale,
      frame.w / textureScale,
      frame.h / textureScale,
    );
  }

  const corners = [
    projectOffset(0, 0, lift),
    projectOffset(footprint.du, 0, lift),
    projectOffset(footprint.du, footprint.dv, lift),
    projectOffset(0, footprint.dv, lift),
  ];
  ctx.beginPath();
  corners.forEach((c, index) => (index === 0 ? ctx.moveTo(c.x, c.y) : ctx.lineTo(c.x, c.y)));
  ctx.closePath();
  ctx.fillStyle = 'rgba(255,0,120,0.12)';
  ctx.fill();
  ctx.lineWidth = 1.5 / k;
  ctx.strokeStyle = '#ff0078';
  ctx.stroke();

  if (asset.interaction?.type === 'erase') {
    ctx.beginPath();
    asset.interaction.hit.forEach(([x, y], index) =>
      index === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y),
    );
    ctx.closePath();
    ctx.setLineDash([3 / k, 3 / k]);
    ctx.lineWidth = 1.2 / k;
    ctx.strokeStyle = '#ff8a00';
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Anchor and the pixel box of the picture.
  ctx.lineWidth = 1 / k;
  ctx.strokeStyle = 'rgba(0,150,255,0.7)';
  ctx.strokeRect(-asset.anchor[0], -asset.anchor[1], asset.size[0], asset.size[1]);
  ctx.beginPath();
  ctx.moveTo(-4, 0);
  ctx.lineTo(4, 0);
  ctx.moveTo(0, -4);
  ctx.lineTo(0, 4);
  ctx.strokeStyle = '#0096ff';
  ctx.stroke();
}
