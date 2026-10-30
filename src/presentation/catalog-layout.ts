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
