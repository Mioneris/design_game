// SVG -> PNG at the room's texture scale with resvg-js (T6). No fonts are loaded: STYLE forbids text.
import { Resvg } from '@resvg/resvg-js';

/** Returns { png, width, height }; throws on an SVG that resvg cannot parse. */
export function rasterize(svg, scale) {
  const resvg = new Resvg(svg, {
    fitTo: { mode: 'zoom', value: scale },
    font: { loadSystemFonts: false },
  });
  const image = resvg.render();
  return { png: image.asPng(), width: image.width, height: image.height };
}
