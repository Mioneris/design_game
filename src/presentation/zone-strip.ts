import Phaser from 'phaser';
import { keyOf, type Translate } from '../application/i18n';
import type { RoomView } from '../application/room-view';
import type { ZoneId } from '../domain/ids';
import { INK } from './layout';
import { columnTabCentre, type ZoneTabsGrid } from './room-grid';
import { clampScroll, revealScroll } from './strip-math';
import { onTap, sinkOnPress, type UiKit } from './ui-kit';

/** Tabs that are done (a variant chosen) and not active are dimmed, like the desaturated ones in the reference. */
const DONE_TINT = 0xb8b0cc;
/** The strip is grabbed within this band around its tabs (base px). */
const GRAB_MARGIN = 6;
const TAB_HEIGHT = 34;
/** Room above and below the tabs in the clip: their ledge, shadow and the lit tab's glow. */
const CLIP_PAD = 16;

/**
 * The zone tabs above the tray: the active one lit, the ones with a variant dimmed. Seven tabs do not
 * fit 360 px, so the strip scrolls sideways with a drag; a short touch on a tab selects its zone.
 * Р8c: in landscape the tabs stand in a column on the tray's panel (STYLE §21.6), all seven at once,
 * and nothing scrolls.
 */
export class ZoneStrip {
  readonly root: Phaser.GameObjects.Container;
  private readonly tabs: Phaser.GameObjects.Container;
  private offset = 0;
  private contentWidth = 0;
  private lastActive: ZoneId | null = null;
  /** The strip is there once the room is clean; before, it is empty and takes no drag. */
  private enabled = false;
  private drag: { startX: number; startOffset: number } | null = null;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly kit: UiKit,
    private readonly onSelect: (zone: ZoneId) => void,
    private readonly grid: ZoneTabsGrid,
    /** The width the row scrolls in (the frame's). */
    private readonly viewWidth: number,
  ) {
    this.root = scene.add.container(0, 0);
    this.tabs = scene.add.container(0, 0);
    this.root.add(this.tabs);
    if (grid.kind === 'row') this.clipToFrame(grid.top);
    scene.input.on(Phaser.Input.Events.POINTER_DOWN, this.grab, this);
    scene.input.on(Phaser.Input.Events.POINTER_MOVE, this.move, this);
    scene.input.on(Phaser.Input.Events.POINTER_UP, this.release, this);
  }

  /**
   * Р8d: the canvas covers the whole window, so on a window wider than the portrait column the row
   * that scrolls past the frame's edge would show beside it (the tray is only the frame wide). The
   * row is cut at the frame: a mask over the band of the tabs, the frame wide, the root's x being 0.
   */
  private clipToFrame(top: number): void {
    const shape = this.scene.make.graphics({}, false);
    shape.fillStyle(0xffffff, 1);
    shape.fillRect(0, top - CLIP_PAD, this.viewWidth, TAB_HEIGHT + 2 * CLIP_PAD);
    this.root.enableFilters();
    (this.root as unknown as { renderFilters: boolean }).renderFilters = true;
    this.root.filters?.internal.addMask(shape);
  }

  render(view: RoomView, active: ZoneId | null, t: Translate): void {
    this.tabs.removeAll(true);
    this.enabled = view.trayVisible;
    // A redraw (a parcel opened, a variant chosen) keeps a drag going; only a hidden strip drops it.
    if (!this.enabled) {
      this.drag = null;
      return;
    }
    if (this.grid.kind === 'column') {
      this.renderColumn(this.grid, view, active, t);
      return;
    }
    const { top, left, gap, widthMin, pad } = this.grid;
    let x = left;
    const spans: { zone: ZoneId; left: number; width: number }[] = [];
    for (const zone of view.zones) {
      const label = t(keyOf(`zone.${zone.zoneId}`));
      const on = zone.zoneId === active;
      // The label decides the width (Cyrillic differs from Latin), never narrower than the kit's tab.
      const probe = this.kit.text(0, 0, label, { fontSize: '13px', fontStyle: 'bold' });
      const width = Math.max(widthMin, Math.ceil(probe.width) + pad);
      probe.destroy();
      const height = on ? 30 : TAB_HEIGHT;
      const button = this.kit.button({
        id: on ? 'tab-on' : 'tab-off',
        x: x + width / 2,
        y: top + height / 2,
        width,
        label,
        color: on ? '#ffffff' : INK,
        shadow: on,
        ledge: on ? 0 : 3,
        // 44 px tall (up, into the room's window), and a hair narrower so the tabs keep 8 px between them.
        hit: { minH: 44, bias: 'up', trimX: 1 },
      });
      button.setEnabled(true);
      if (!on && zone.selectedVariantId) button.background.setTint(DONE_TINT);
      const id = zone.zoneId;
      onTap(button.background, () => this.onSelect(id), sinkOnPress(button.container));
      this.tabs.add(button.container);
      spans.push({ zone: id, left: x, width });
      x += width + gap;
    }
    this.contentWidth = x - gap + left;
    const target = spans.find((s) => s.zone === active);
    if (target && active !== this.lastActive) {
      this.offset = revealScroll(
        this.offset,
        target.left,
        target.width,
        this.contentWidth,
        this.viewWidth,
      );
    }
    this.lastActive = active;
    this.offset = clampScroll(this.offset, this.contentWidth, this.viewWidth);
    this.tabs.setX(this.offset);
  }

  /** Landscape: one tab under another, the same width, a finger-high target each (88 × 44). */
  private renderColumn(
    grid: Extract<ZoneTabsGrid, { kind: 'column' }>,
    view: RoomView,
    active: ZoneId | null,
    t: Translate,
  ): void {
    view.zones.forEach((zone, index) => {
      const at = columnTabCentre(grid, index);
      const on = zone.zoneId === active;
      const button = this.kit.button({
        id: on ? 'tab-on' : 'tab-off',
        x: at.x,
        y: at.y,
        width: grid.w,
        label: t(keyOf(`zone.${zone.zoneId}`)),
        fontSize: 12,
        color: on ? '#ffffff' : INK,
        shadow: on,
        ledge: on ? 0 : 3,
        hit: { minH: 44, bias: 'centre' },
      });
      button.setEnabled(true);
      if (!on && zone.selectedVariantId) button.background.setTint(DONE_TINT);
      const id = zone.zoneId;
      onTap(button.background, () => this.onSelect(id), sinkOnPress(button.container));
      this.tabs.add(button.container);
    });
    this.lastActive = active;
  }

  destroy(): void {
    this.scene.input.off(Phaser.Input.Events.POINTER_DOWN, this.grab, this);
    this.scene.input.off(Phaser.Input.Events.POINTER_MOVE, this.move, this);
    this.scene.input.off(Phaser.Input.Events.POINTER_UP, this.release, this);
    this.root.destroy();
  }

  private grab(pointer: Phaser.Input.Pointer): void {
    if (!this.enabled || this.grid.kind !== 'row') return;
    const { top } = this.grid;
    if (pointer.worldY < top - GRAB_MARGIN || pointer.worldY > top + TAB_HEIGHT + GRAB_MARGIN)
      return;
    this.drag = { startX: pointer.worldX, startOffset: this.offset };
  }

  private move(pointer: Phaser.Input.Pointer): void {
    if (!this.drag || !pointer.isDown) return;
    this.offset = clampScroll(
      this.drag.startOffset + pointer.worldX - this.drag.startX,
      this.contentWidth,
      this.viewWidth,
    );
    this.tabs.setX(this.offset);
  }

  private release(): void {
    this.drag = null;
  }
}
