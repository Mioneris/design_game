import {
  SIDE_BANDS,
  bandDominants,
  dominantRgb,
  smoothBands,
  type FrameEdges,
} from './backdrop-math';

/**
 * How deep into the frame its edge counts, canvas px (the frame is 720 px wide at zoom 2). The
 * colour of a stripe is the dominant one of all of it, so the thin things that run along the edge (a
 * panel's outline, a button that touches it) are outvoted by what the scene's colour is; a bare
 * row of pixels would continue the outline, a dark slab, not the panel or the yard.
 */
const TOP_BOTTOM_PX = 12;
const SIDE_PX = 32;

/**
 * The colours of the four edges of what the game has just drawn, read from the drawing buffer:
 * what the player really sees on the frame's edge, scene by scene and theme by theme. Called right
 * after a frame is rendered (Phaser reads its snapshots at the same moment).
 */
export function readFrameEdges(gl: WebGLRenderingContext | WebGL2RenderingContext): FrameEdges {
  const w = gl.drawingBufferWidth;
  const h = gl.drawingBufferHeight;
  const read = (x: number, y: number, width: number, height: number): Uint8Array => {
    const pixels = new Uint8Array(width * height * 4);
    gl.readPixels(x, y, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    return pixels;
  };
  // GL rows count from the bottom.
  return {
    top: dominantRgb(read(0, h - TOP_BOTTOM_PX, w, TOP_BOTTOM_PX)),
    bottom: dominantRgb(read(0, 0, w, TOP_BOTTOM_PX)),
    left: sideBands(read(0, 0, SIDE_PX, h), h),
    right: sideBands(read(w - SIDE_PX, 0, SIDE_PX, h), h),
  };
}

/** A stripe is read bottom row first, SIDE_PX pixels per row: flip it to top first, then cut into bands. */
function sideBands(strip: Uint8Array, rows: number): FrameEdges['left'] {
  const topFirst = new Uint8Array(strip.length);
  const rowBytes = SIDE_PX * 4;
  for (let row = 0; row < rows; row++) {
    const from = (rows - 1 - row) * rowBytes;
    topFirst.set(strip.subarray(from, from + rowBytes), row * rowBytes);
  }
  // A band is whole rows, `SIDE_PX` pixels each, so bands cut the pixel run evenly.
  return smoothBands(bandDominants(topFirst, rows * SIDE_PX, SIDE_BANDS));
}
