/**
 * Where the catalog sheet puts its rows (Ф12.14, decided by Ильяс 30.10.2026): every target at
 * least 44 px tall (a main button 50, its picture), 8 px between neighbours, the variants' rows
 * 44 px apart and each row one target. Seven zones of a room fit without scrolling, with and
 * without the «Мир» tab; the panel grows to hold them (docs/FEEL.md, «Ввод и жесты»). No Phaser.
 */
export interface CatalogLayout {
  readonly panel: {
    readonly x: number;
    readonly y: number;
    readonly w: number;
    readonly h: number;
  };
  readonly title: number;
  /** The «Стили / Мир» tabs; only with the «Мир» tab. */
  readonly section: number | null;
  readonly styles: number;
  readonly status: number;
  readonly rooms: number;
  /** The middle of the first variant's row; the next ones are `listStep` lower. */
  readonly list: number;
  readonly listStep: number;
  readonly close: number;
  /** Left and right edge of a variant's row: the whole row takes the tap. */
  readonly rowLeft: number;
  readonly rowRight: number;
}

/** A tab or a row: the least touch target. */
export const TARGET_H = 44;
/** A main button: its picture is 50 px tall (`btn-primary`), more than the 48 of docs/FEEL.md. */
export const MAIN_H = 50;
/** The least gap between two targets. */
export const TARGET_GAP = 8;
/** The most variants a room has (seven zones); the list is sized for them. */
export const MAX_ROWS = 7;

const FRAME = { w: 360, h: 640 };
const PANEL_W = 336;
/** The title line is text, not a target: it only needs its height. */
const TITLE_H = 40;
const PAD_TOP = 8;
const PAD_BOTTOM = 10;
/** Row edges inside the panel, from its middle. */
const ROW_HALF = 148;

export function catalogLayout(withWorld: boolean): CatalogLayout {
  const step = TARGET_H + TARGET_GAP;
  const content =
    TITLE_H +
    (withWorld ? step : 0) +
    step + // styles
    MAIN_H +
    TARGET_GAP + // "buy the style"
    step + // rooms
    MAX_ROWS * TARGET_H +
    TARGET_GAP +
    MAIN_H; // close
  const h = PAD_TOP + content + PAD_BOTTOM;
  const top = (FRAME.h - h) / 2;
  let cursor = top + PAD_TOP;
  const take = (height: number): number => {
    const middle = cursor + height / 2;
    cursor += height + TARGET_GAP;
    return middle;
  };
  const title = cursor + TITLE_H / 2;
  cursor += TITLE_H;
  const section = withWorld ? take(TARGET_H) : null;
  const styles = take(TARGET_H);
  const status = take(MAIN_H);
  const rooms = take(TARGET_H);
  const list = cursor + TARGET_H / 2;
  cursor += MAX_ROWS * TARGET_H + TARGET_GAP;
  const close = take(MAIN_H);
  const x = FRAME.w / 2;
  return {
    panel: { x, y: top + h / 2, w: PANEL_W, h },
    title,
    section,
    styles,
    status,
    rooms,
    list,
    listStep: TARGET_H,
    close,
    rowLeft: x - ROW_HALF,
    rowRight: x + ROW_HALF,
  };
}

/** A point of the sheet in base px of its frame. */
export interface SheetPoint {
  readonly x: number;
  readonly y: number;
}

/** A button or a tab: its middle and its width. */
export interface SheetButton extends SheetPoint {
  readonly w: number;
}

/**
 * Where every piece of the catalog sheet stands, in either mode (Р8d). Portrait: the one column of
 * `catalogLayout` (Ф12.14), the numbers of before. Landscape: STYLE §21.8, a sheet of two columns —
 * styles and the buttons on the left, the rooms and the rows of variants (or the themes) on the
 * right. The sheet draws what this says; it does not ask the mode. No Phaser.
 */
export interface CatalogGrid {
  readonly panel: {
    readonly x: number;
    readonly y: number;
    readonly w: number;
    readonly h: number;
  };
  readonly title: SheetPoint;
  /** The coin of the balance; its number starts at `coinsText` (left-aligned). */
  readonly coin: SheetPoint;
  readonly coinsText: SheetPoint;
  /** «Стили / Мир»; only with the «Мир» tab. */
  readonly sections: readonly SheetButton[] | null;
  readonly sectionFont: number;
  /** The tab of style `i` of `n`. */
  readonly style: (i: number, n: number) => SheetButton;
  readonly styleFont: number;
  /** «Куплено» of an owned style. */
  readonly owned: SheetPoint;
  /** «Пробник есть» / «Ещё не куплен» of a style to buy: left edge or middle, by `hintAlign`. */
  readonly hint: SheetPoint;
  readonly hintAlign: 'left' | 'center';
  readonly buyStyle: SheetButton;
  /** The tab of room `i` of `n`. */
  readonly room: (i: number, n: number) => SheetButton;
  readonly roomFont: number;
  readonly roomTrim: number;
  /** The rows of variants: the whole row (left…right, 44 tall) is the target of «Купить». */
  readonly rows: {
    readonly first: number;
    readonly step: number;
    readonly left: number;
    readonly right: number;
    readonly name: number;
    /** Code-drawn bands under the rows (landscape) or none (portrait). */
    readonly bands: boolean;
    /** The left edge of the three colour samples of the style, or null (portrait has none). */
    readonly swatches: number | null;
    /** «Куплено» of a bought row: its middle, or its right edge (landscape). */
    readonly bought: SheetPoint & { readonly align: 'center' | 'right' };
    /** The price: in the button's label (portrait) or as a coin and a number left of it (landscape). */
    readonly price: { readonly coin: number; readonly text: number } | null;
    readonly button: SheetButton & { readonly primary: boolean };
  };
  /** The «Мир» tab's themes. */
  readonly themes: {
    readonly first: number;
    readonly step: number;
    readonly circle: number;
    readonly name: number;
    readonly button: SheetButton;
    readonly bands: { readonly left: number; readonly right: number; readonly h: number } | null;
    /** A line on the left column that says what the themes are (landscape), or null. */
    readonly caption: SheetPoint | null;
  };
  readonly close: SheetButton & { readonly primary: boolean };
  /** Where a bought parcel is unpacked. */
  readonly parcel: SheetPoint;
}

/** The portrait sheet: the numbers of `catalogLayout` and of the sheet before Р8d. */
export function portraitCatalogGrid(withWorld: boolean): CatalogGrid {
  const at = catalogLayout(withWorld);
  const x = at.panel.x;
  const row = (y: number, w: number, gap: number) => (i: number, n: number) => ({
    x: x + (i - (n - 1) / 2) * (w + gap),
    y,
    w,
  });
  return {
    panel: at.panel,
    title: { x: x - 70, y: at.title },
    coin: { x: x + 46, y: at.title },
    coinsText: { x: x + 62, y: at.title - 1 },
    sections:
      at.section === null
        ? null
        : [0, 1].map((i) => ({ x: x + (i - 0.5) * 108, y: at.section ?? 0, w: 102 })),
    sectionFont: 13,
    style: row(at.styles, 96, 6),
    styleFont: 13,
    owned: { x, y: at.status },
    hint: { x: x - 150, y: at.status },
    hintAlign: 'left',
    buyStyle: { x: x + 80, y: at.status, w: 140 },
    room: row(at.rooms, 76, 4),
    roomFont: 11,
    roomTrim: 2,
    rows: {
      first: at.list,
      step: at.listStep,
      left: at.rowLeft,
      right: at.rowRight,
      name: x - 140,
      bands: false,
      swatches: null,
      bought: { x: x + 110, y: 0, align: 'center' },
      price: null,
      button: { x: x + 110, y: 0, w: 80, primary: false },
    },
    themes: {
      first: 176,
      step: 56,
      circle: x - 128,
      name: x - 104,
      button: { x: x + 100, y: 0, w: 104 },
      bands: null,
      caption: null,
    },
    close: { x, y: at.close, w: 120, primary: true },
    parcel: { x, y: 340 },
  };
}

/** STYLE §21.8 and prototypes/landscape.html («Каталог»): the sheet over the 800 × 450 frame. */
export const LANDSCAPE_CATALOG = {
  panel: { x: 400, y: 225, w: 744, h: 386 },
  left: { x: 162, w: 240, title: 62, sections: 104, sectionW: 116, styles: 156, styleStep: 52 },
  buy: 318,
  close: 376,
  right: { x: 529, w: 458, rooms: 68, roomW: 108, list: 120, step: 44 },
  themes: { first: 94, step: 58, h: 50, buttonW: 168 },
} as const;

/** The landscape sheet (STYLE §21.8). */
export function landscapeCatalogGrid(withWorld: boolean): CatalogGrid {
  const { panel, left, right, themes } = LANDSCAPE_CATALOG;
  const rowLeft = right.x - right.w / 2;
  const rowRight = right.x + right.w / 2;
  return {
    panel,
    // The balance shares the title's line (the hub's coins are under the dim): decided by Claude.
    title: { x: left.x - 50, y: left.title },
    coin: { x: left.x + 44, y: left.title },
    coinsText: { x: left.x + 60, y: left.title - 1 },
    sections: withWorld
      ? [-1, 1].map((side) => ({
          x: left.x + side * (left.sectionW / 2 + 4),
          y: left.sections,
          w: left.sectionW,
        }))
      : null,
    sectionFont: 12,
    style: (i) => ({ x: left.x, y: left.styles + i * left.styleStep, w: left.w }),
    styleFont: 13,
    owned: { x: left.x, y: LANDSCAPE_CATALOG.buy },
    // Between the last style (its target ends at 282) and «Купить стиль» (starts at 293): text only.
    hint: { x: left.x, y: 287 },
    hintAlign: 'center',
    buyStyle: { x: left.x, y: LANDSCAPE_CATALOG.buy, w: left.w },
    room: (i, n) => {
      const gap = n > 1 ? (right.w - n * right.roomW) / (n - 1) : 0;
      return {
        x: rowLeft + right.roomW / 2 + i * (right.roomW + gap),
        y: right.rooms,
        w: right.roomW,
      };
    },
    roomFont: 12,
    roomTrim: 0,
    rows: {
      first: right.list,
      step: right.step,
      left: rowLeft,
      right: rowRight,
      name: rowLeft + 14,
      bands: true,
      swatches: rowLeft + 120,
      bought: { x: rowRight - 14, y: 0, align: 'right' },
      price: { coin: rowRight - 118, text: rowRight - 104 },
      // The secondary button, as in portrait: the row (44 tall) is the target, and a main button
      // asks for 48 (docs/FEEL.md); the prototype draws btn-primary at ×0.88 (decided by Claude).
      button: { x: rowRight - 46, y: 0, w: 84, primary: false },
    },
    themes: {
      first: themes.first,
      step: themes.step,
      circle: rowLeft + 28,
      name: rowLeft + 56,
      button: { x: rowRight - 96, y: 0, w: themes.buttonW },
      bands: { left: rowLeft, right: rowRight, h: themes.h },
      caption: { x: left.x, y: left.styles + left.styleStep },
    },
    close: { x: left.x, y: LANDSCAPE_CATALOG.close, w: left.w, primary: false },
    parcel: { x: right.x, y: 250 },
  };
}

/** The grid of the sheet in its mode. */
export function catalogGrid(landscape: boolean, withWorld: boolean): CatalogGrid {
  return landscape ? landscapeCatalogGrid(withWorld) : portraitCatalogGrid(withWorld);
}
