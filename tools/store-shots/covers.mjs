// Store covers (Р4b): a real frame of the game and the title of the listing, set in Rubik from the
// build. Composed as a plain HTML page in headless Chromium and screenshotted at the exact size: no
// generated picture, no filter or tint on the frame, only the frame, a flat fill and the title.
import { readFileSync } from 'node:fs';

export const COVER_SIZES = [
  { width: 800, height: 800 },
  { width: 1080, height: 1920 },
  { width: 1920, height: 1080 },
];

/**
 * The composition of the covers: B, «before and after» (Ilyas's decision, 03.11.2026). `--layout A|C`
 * builds the other ones for comparison.
 */
export const DEFAULT_LAYOUT = 'B';

const LISTING = 'docs/store/store-listing.md';
const FONT_DIR = 'src/assets/fonts';
const FONT_FILES = [
  'fonts.css',
  'rubik-latin-wght-normal.woff2',
  'rubik-cyrillic-wght-normal.woff2',
];
/** The cover page's own address: every request of the page is answered from here, nothing goes out. */
const ORIGIN = 'http://covers.local';

/** The game's title exactly as the listing has it: «Название: **…**» (store-listing.md, p. 3.5.1). */
export function listingTitle() {
  const match = readFileSync(LISTING, 'utf8').match(/^Название: \*\*(.+?)\*\*/m);
  if (!match) throw new Error(`${LISTING}: no line «Название: **…**»`);
  return match[1];
}

/** Colours of the game, from their sources: the ink and the yard green (layout.ts), the bubble (palette). */
function colours() {
  const layout = readFileSync('src/presentation/layout.ts', 'utf8');
  const ink = layout.match(/export const INK = '(#[0-9a-f]{6})'/i)?.[1];
  const yard = layout.match(/export const LOADING = \{ color: 0x([0-9a-f]{6})/i)?.[1];
  const palette = JSON.parse(readFileSync('art/palettes/scandi.json', 'utf8'));
  const bubble = palette.materials?.bubble?.base;
  if (!ink || !yard || !bubble) throw new Error('cover colours not found in layout.ts / palette');
  return { ink, yard: `#${yard}`, bubble };
}

const escape = (text) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * The title on a plate of the UI kit (the bubble: its fill, the ink outline, a round end). `unit` is
 * one base px of the game at this cover's scale, so the outline is the game's 2 px.
 */
function plate(title, { size, unit, style = '' }) {
  return `<div class="plate" style="font-size:${size}px;border-width:${2 * unit}px;padding:${0.12 * size}px ${0.4 * size}px ${0.16 * size}px;${style}">${escape(title)}</div>`;
}

/** Where on the portrait frame (1080 × 1920, 3 px per base px) the room's overview lies. */
export const ROOM_CROP = { x: 40, y: 372, w: 1000, h: 1044 };
/** One frame of the room's overview, cropped from the portrait shot, placed at (x, y) and scaled by k. */
function room(moment, { x, y, k, clip = '' }) {
  const { w, h } = ROOM_CROP;
  return `<div class="crop" style="left:${x}px;top:${y}px;width:${w * k}px;height:${h * k}px;${clip}"><img src="/frame/${moment}-portrait.png" style="left:${-ROOM_CROP.x * k}px;top:${-ROOM_CROP.y * k}px;width:${1080 * k}px;height:${1920 * k}px"></div>`;
}

/**
 * The three compositions. Each gets the cover's size and returns its body.
 * A — the shot of the same format (the result) edge to edge, the title on a plate at the top.
 * B — before and after: the room's overview dirty and furnished, side by side (or one over the other).
 * C — the game's window (the portrait result shot) on the yard green, the title beside it.
 */
const LAYOUTS = {
  A({ width, height }, title) {
    const format = width === height ? 'square' : width > height ? 'desktop' : 'portrait';
    const unit = format === 'portrait' ? 3 : height / 640;
    const size = format === 'portrait' ? 130 : format === 'desktop' ? 120 : 92;
    return `<img class="full" src="/frame/result-${format}.png">${plate(title, { size, unit, style: `position:absolute;left:50%;top:${0.04 * height}px;transform:translateX(-50%)` })}`;
  },
  B({ width, height }, title) {
    const { w, h } = ROOM_CROP;
    if (width === height) {
      // One room, cut down the middle: the left half before, the right half after.
      const k = height / h;
      const x = (width - w * k) / 2;
      const half = `clip-path:inset(0 0 0 ${(w * k) / 2}px)`;
      return `${room('before', { x, y: 0, k })}${room('after', { x, y: 0, k, clip: half })}${plate(title, { size: 92, unit: 3 * k, style: `position:absolute;left:50%;bottom:${0.03 * height}px;transform:translateX(-50%)` })}`;
    }
    if (width > height) {
      const k = width / 2 / w;
      const y = (height - h * k) / 2;
      return `${room('before', { x: 0, y, k })}${room('after', { x: width / 2, y, k })}${plate(title, { size: 120, unit: 3 * k, style: `position:absolute;left:50%;bottom:${0.03 * height}px;transform:translateX(-50%)` })}`;
    }
    // Tall: one room over the other with the title between; the rooms are fitted to the height.
    const k = Math.min(width / w, (height - 320) / (2 * h));
    const x = (width - w * k) / 2;
    const gap = (height - 2 * h * k) / 2;
    return `${room('before', { x, y: gap / 2, k })}${room('after', { x, y: gap / 2 + h * k + gap, k })}${plate(title, { size: 130, unit: 3, style: `position:absolute;left:50%;top:${gap / 2 + h * k + gap / 2}px;transform:translate(-50%,-50%)` })}`;
  },
  C({ width, height }, title) {
    // Wide: the window right of the middle, the title left of it. Square and tall: the title on top.
    const wide = width > height;
    const frameH = wide ? height * 0.88 : height * (width === height ? 0.76 : 0.74);
    const k = frameH / 1920;
    const frameW = 1080 * k;
    const unit = 3 * k;
    const frameX = wide ? width * 0.62 - frameW / 2 : (width - frameW) / 2;
    const frameY = wide ? (height - frameH) / 2 : height - frameH - height * 0.04;
    const window = `<img class="window" src="/frame/result-portrait.png" style="left:${frameX}px;top:${frameY}px;width:${frameW}px;height:${frameH}px;border-width:${2 * unit}px;border-radius:${12 * unit}px">`;
    const titleStyle = wide
      ? `position:absolute;left:${frameX / 2}px;top:50%;transform:translate(-50%,-50%)`
      : `position:absolute;left:50%;top:${frameY / 2}px;transform:translate(-50%,-50%)`;
    const size = wide ? 96 : width === height ? 72 : 130;
    return `${window}${plate(title, { size, unit: wide || width === height ? height / 640 : 3, style: titleStyle })}`;
  },
};

export const LAYOUT_IDS = Object.keys(LAYOUTS);

function page(size, layout, title) {
  const { ink, yard, bubble } = colours();
  return `<!doctype html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="/font/fonts.css">
<style>
  html, body { margin: 0; width: ${size.width}px; height: ${size.height}px; overflow: hidden; background: ${yard}; }
  body { position: relative; }
  img, .crop { position: absolute; display: block; }
  .crop { overflow: hidden; }
  .crop img { position: absolute; }
  .full { left: 0; top: 0; width: 100%; height: 100%; }
  .window { box-sizing: border-box; border-style: solid; border-color: ${ink}; }
  .plate { font-family: Rubik; font-weight: 700; line-height: 1.05; color: ${ink}; background: ${bubble};
    border-style: solid; border-color: ${ink}; border-radius: 999px; white-space: nowrap; box-sizing: border-box; }
</style></head><body>${LAYOUTS[layout](size, title)}</body></html>`;
}

/**
 * Renders the covers of one layout from the frames ({ moment, format, png }); returns
 * [{ size, png }]. Fails when Rubik did not load: a cover in a fallback font is not the game's.
 */
export async function renderCovers(browser, frames, layout) {
  if (!LAYOUTS[layout]) throw new Error(`no cover layout ${layout} (${LAYOUT_IDS.join(', ')})`);
  const title = listingTitle();
  const files = new Map();
  for (const name of FONT_FILES) files.set(`/font/${name}`, readFileSync(`${FONT_DIR}/${name}`));
  for (const f of frames) files.set(`/frame/${f.moment}-${f.format.id}.png`, f.png);
  const out = [];
  for (const size of COVER_SIZES) {
    const context = await browser.newContext({ viewport: size, deviceScaleFactor: 1 });
    try {
      const html = page(size, layout, title);
      await context.route('**/*', (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== ORIGIN) return route.abort();
        if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: html });
        const body = files.get(url.pathname);
        if (!body) return route.fulfill({ status: 404, body: '' });
        const type = url.pathname.endsWith('.css')
          ? 'text/css'
          : url.pathname.endsWith('.woff2')
            ? 'font/woff2'
            : 'image/png';
        return route.fulfill({ contentType: type, body });
      });
      const p = await context.newPage();
      await p.goto(`${ORIGIN}/`);
      await p.evaluate(() => document.fonts.ready);
      const fontOk = await p.evaluate(
        (text) =>
          document.fonts.check(`700 40px Rubik`, text) &&
          [...document.fonts].some(
            (f) => f.family.replace(/['"]/g, '') === 'Rubik' && f.status === 'loaded',
          ),
        title,
      );
      if (!fontOk) throw new Error(`cover ${size.width}×${size.height}: Rubik did not load`);
      const broken = await p.evaluate(() =>
        [...document.images].filter((i) => !i.complete || i.naturalWidth === 0).map((i) => i.src),
      );
      if (broken.length)
        throw new Error(`cover ${size.width}×${size.height}: frames missing ${broken.join(', ')}`);
      out.push({ size, png: await p.screenshot({ type: 'png' }) });
    } finally {
      await context.close();
    }
  }
  return out;
}
