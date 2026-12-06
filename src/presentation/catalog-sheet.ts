import type Phaser from 'phaser';
import { bandOf, parcelKindOf, type ParcelKind } from '../application/parcel-kind';
import { keyOf, type Translate } from '../application/i18n';
import type { CatalogView } from '../application/catalog-view';
import type { StyleId, ThemeId, VariantId } from '../domain/ids';
import type { AudioService } from './audio';
import type { Point } from './camera-math';
import { catalogGrid, type CatalogGrid } from './catalog-layout';
import { INK } from './layout';
import { bleedRect, touchInFrame } from './frame-bleed';
import { IN_PLACE, type OverlayPlace } from './overlay-place';
import type { Size } from './viewport-math';
import { Parcel } from './parcel';
import type { CatalogParcels } from './parcel-art';
import { onTap, sinkOnPress, type HitSpec, type UiKit } from './ui-kit';

const DEPTH = 1000;
/** Tabs and rows: the touch area is 44 tall (docs/FEEL.md); `trimX` keeps 8 px between neighbours. */
const TAB_HIT = { minH: 44, maxH: 44 } as const;
/** The buy button of a variant's row, drawn at 0.88 (≈ 40 px tall): 4 px of air between rows. */
const ROW_BUTTON_SCALE = 0.88;
const DIM_ALPHA = 0.55;
const FADE_MS = 150;
/** What a purchase comes in: the packaging and, for a long box, the band that says what is inside. */
interface PackSpec {
  readonly kind: ParcelKind;
  readonly band: string | null;
}

/** A parcel in the sheet: how big, and how much the panel is dimmed while it is open (where: the grid). */
const PARCEL = { scale: 1.7, veil: 0.4 };
/** Landscape rows (STYLE §21.8): code-drawn bands, every other one darker, and three colour samples. */
const ROW_BAND = { h: 42, radius: 12, alpha: [0.085, 0.045] } as const;
const SWATCH = { size: 22, gap: 4, radius: 6, line: 1.5, lineAlpha: 0.35 } as const;
const BOUGHT_COLOR = '#2f9e6b';
/** The coin by a row's price is drawn at 0.9 of its size (prototypes/landscape.html). */
const PRICE_COIN_SCALE = 0.9;
const CAPTION_COLOR = '#7e6f84';

export interface CatalogSheetDeps {
  readonly scene: Phaser.Scene;
  readonly kit: UiKit;
  readonly t: Translate;
  readonly audio: AudioService;
  /** What a purchase is unpacked with (Ф11b). */
  readonly parcels: CatalogParcels;
  /** The screen model; `focus` is the style whose variants are listed. */
  readonly view: (focus?: StyleId) => CatalogView;
  /** Buy commands of the session: they throw when the wallet cannot pay (the sheet says "nope"). */
  readonly onBuyStyle: (id: StyleId) => void;
  readonly onBuyVariant: (id: VariantId) => void;
  /** Something was bought: the caller refreshes what shows coins, locks or the offer. */
  readonly onChange: () => void;
  readonly onClose: () => void;
  /**
   * Р8b: the scene's frame and where this panel (drawn on the portrait grid) is put in it; by
   * default the portrait frame, in place. The dim under it still covers the whole window.
   */
  readonly frame?: Size;
  readonly place?: OverlayPlace;
  /** Р8d: the landscape sheet of STYLE §21.8 over a landscape frame (then `place` is in place). */
  readonly landscape?: boolean;
  /** The colour samples of a style on the rows of the landscape sheet. */
  readonly swatches?: (style: StyleId) => readonly number[];
  /**
   * The «Мир» tab (Ф11d, only where the world can change: the hub): buy and put on a theme. The
   * sheet closes itself after either and then says which theme came and how, so the hub can play it.
   */
  readonly world?: {
    readonly onBuy: (id: ThemeId) => void;
    readonly onSelect: (id: ThemeId) => void;
    readonly onChosen: (id: ThemeId, how: 'bought' | 'switched') => void;
    /** The colour shown on the theme's row: its ground. */
    readonly swatch: (id: ThemeId) => number;
  };
}

/**
 * The catalog (TZ, «Каталог»): styles on top, below them the variants of the chosen closed style by
 * room. A purchase is made at once (the coins go), and comes as a parcel that is unpacked by a
 * tap; the row says "bought" when the thing has ridden into it. A modal: the dimmed screen
 * takes the touches. It keeps no game state, only the style and the room it shows.
 */
export class CatalogSheet {
  readonly root: Phaser.GameObjects.Container;
  private readonly rows: Phaser.GameObjects.Container;
  private focus: StyleId | undefined;
  private roomIndex = 0;
  private section: 'styles' | 'world' = 'styles';
  private closing = false;
  /** A purchase is being unpacked: nothing else can be touched until the thing is in its row. */
  private busy = false;
  private parcel: Parcel | null = null;
  private readonly veil: Phaser.GameObjects.Rectangle;
  /** Where everything stands: the mode, and the «Мир» tab (only in the hub). */
  private readonly at: CatalogGrid;

  constructor(
    private readonly deps: CatalogSheetDeps,
    focus?: StyleId,
  ) {
    const { scene, kit, t } = deps;
    this.focus = focus;
    this.at = catalogGrid(deps.landscape === true, deps.world !== undefined);
    const PANEL = this.at.panel;
    const dim = touchInFrame(bleedRect(scene, 0x000000, DIM_ALPHA, deps.frame, deps.place));
    onTap(dim, () => this.close());
    const panel = kit.stretch('wish-bubble', PANEL.x, PANEL.y, PANEL.w, PANEL.h).setInteractive();
    const title = kit.text(this.at.title.x, this.at.title.y, t(keyOf('catalog.title')), {
      fontSize: '18px',
      fontStyle: 'bold',
    });
    this.rows = scene.add.container(0, 0);
    // Over the sheet while a parcel is open: it takes the touches and dims the rows under the parcel.
    this.veil = touchInFrame(
      bleedRect(scene, 0x000000, PARCEL.veil, deps.frame, deps.place),
    ).setVisible(false);
    this.root = scene.add
      .container(0, 0, [dim, panel, title, this.rows, this.veil])
      .setDepth(DEPTH);
    const place = deps.place ?? IN_PLACE;
    this.root.setPosition(place.x, place.y).setScale(place.scale);
    this.render();
    this.root.setAlpha(0);
    scene.tweens.add({ targets: this.root, alpha: 1, duration: FADE_MS });
  }

  destroy(): void {
    this.parcel?.destroy();
    this.parcel = null;
    this.root.destroy();
  }

  private close(after?: () => void): void {
    if (this.closing || this.busy) return;
    this.closing = true;
    this.deps.audio.play('tap');
    this.deps.scene.tweens.add({
      targets: this.root,
      alpha: 0,
      duration: FADE_MS,
      onComplete: () => {
        this.deps.onClose();
        after?.();
      },
    });
  }

  /** Pays for a theme; the sheet closes and the hub plays the gift. */
  private buyTheme(id: ThemeId): void {
    const { world, audio } = this.deps;
    if (!world || this.busy) return;
    try {
      world.onBuy(id);
    } catch {
      audio.play('nope');
      return;
    }
    this.deps.onChange();
    this.close(() => world.onChosen(id, 'bought'));
  }

  private selectTheme(id: ThemeId): void {
    const { world } = this.deps;
    if (!world || this.busy) return;
    world.onSelect(id);
    this.close(() => world.onChosen(id, 'switched'));
  }

  /** Rebuilt outside of the tap that caused it: the button that was tapped goes away. */
  private refresh(): void {
    this.deps.scene.time.delayedCall(0, () => {
      if (this.root.active) this.render();
    });
  }

  private button(
    x: number,
    y: number,
    w: number,
    label: string,
    spec: {
      primary: boolean;
      enabled: boolean;
      fontSize?: number;
      hit?: HitSpec;
      /** The picture drawn smaller (a row's button); the touch area keeps its size in screen px. */
      scale?: number;
    },
    run: () => void,
  ): Phaser.GameObjects.Container {
    const button = this.deps.kit.button({
      id: spec.primary ? 'btn-primary' : 'btn-secondary',
      x,
      y,
      width: w,
      label,
      fontSize: spec.fontSize ?? 13,
      ...(spec.primary ? { shadow: true } : { color: INK }),
      ledge: 4,
      ...(spec.hit ? { hit: spec.hit } : {}),
    });
    // Before setEnabled: the touch area is sized against the picture as it is shown.
    if (spec.scale) button.container.setScale(spec.scale);
    button.setEnabled(spec.enabled);
    onTap(
      button.background,
      () => (spec.enabled ? run() : this.deps.audio.play('nope')),
      sinkOnPress(button.container),
    );
    // A disabled button takes no input (setEnabled), so a tap on it cannot answer "nope" itself.
    return button.container;
  }

  /**
   * Pays through the session; an unaffordable or repeated purchase only gets the "nope" sound. The
   * wallet and everything that shows it change at once; the row waits for the parcel.
   */
  private buy(run: () => void, pack: PackSpec, to: Point): void {
    if (this.busy) return;
    try {
      run();
    } catch {
      this.deps.audio.play('nope');
      return;
    }
    this.deps.onChange();
    const { parcels } = this.deps;
    if (!parcels.feel.get('parcelsInCatalog')) return this.refresh();
    this.busy = true;
    this.veil.setVisible(true);
    if (parcels.has()) return this.unpack(pack, to);
    void parcels.ensure().then((loaded) => {
      if (!this.root.active) return;
      if (loaded) this.unpack(pack, to);
      else this.finishUnpacking();
    });
  }

  /** The parcel falls into the middle of the sheet; once unpacked, the thing rides to its row at `to`. */
  private unpack(pack: PackSpec, to: Point): void {
    const { parcels, audio, scene } = this.deps;
    const parcel = new Parcel(scene, this.root, parcels.art, parcels.feel, audio, {
      kind: pack.kind,
      band: pack.band,
      // The anchor is a corner of the footprint: the middle of the picture is put on the sheet's middle.
      at: {
        x: this.at.parcel.x - parcels.art.packagingFrame(pack.kind).centreX * PARCEL.scale,
        y: this.at.parcel.y,
      },
      scale: PARCEL.scale,
      bubbles: parcels.config.bubbles,
    });
    this.parcel = parcel;
    parcel.start({
      onOpened: () => undefined,
      stowTo: to,
      onStowed: () => {
        audio.play('stowed');
        this.parcel = null;
        this.finishUnpacking();
      },
    });
  }

  private finishUnpacking(): void {
    this.busy = false;
    this.veil.setVisible(false);
    this.refresh();
  }

  private render(): void {
    const { scene, kit, t, view: describe, audio, world } = this.deps;
    const view = describe(this.focus);
    const at = this.at;
    const { selected } = view;
    this.focus = selected.styleId;
    this.rows.removeAll(true);
    const items: Phaser.GameObjects.GameObject[] = [];

    items.push(
      kit.image('coin', at.coin.x, at.coin.y),
      kit
        .text(at.coinsText.x, at.coinsText.y, String(view.coins), {
          fontSize: '15px',
          fontStyle: 'bold',
        })
        .setOrigin(0, 0.5),
    );

    if (world && at.sections) {
      (['styles', 'world'] as const).forEach((section, i) => {
        const on = this.section === section;
        const place = at.sections?.[i];
        if (!place) return;
        const tab = kit.button({
          id: on ? 'tab-on' : 'tab-off',
          x: place.x,
          y: place.y,
          width: place.w,
          label: t(keyOf(section === 'styles' ? 'catalog.tabStyles' : 'catalog.tabWorld')),
          fontSize: at.sectionFont,
          color: on ? '#ffffff' : INK,
          hit: { ...TAB_HIT, trimX: 1 },
        });
        tab.setEnabled(true);
        onTap(tab.background, () => {
          if (on) return;
          audio.play('tap');
          this.section = section;
          this.refresh();
        });
        items.push(tab.container);
      });
    }

    const close = this.button(
      at.close.x,
      at.close.y,
      at.close.w,
      t(keyOf('catalog.close')),
      { primary: at.close.primary, enabled: true, fontSize: 14 },
      () => this.close(),
    );

    if (world && this.section === 'world') {
      const th = at.themes;
      if (th.caption) {
        items.push(
          kit.text(th.caption.x, th.caption.y, t(keyOf('catalog.worldCaption')), {
            fontSize: '12px',
            color: CAPTION_COLOR,
            align: 'center',
            wordWrap: { width: at.style(0, 1).w },
          }),
        );
      }
      view.themes.forEach((theme, i) => {
        const y = th.first + i * th.step;
        if (th.bands) items.push(this.band(th.bands.left, th.bands.right, y, th.bands.h, i));
        items.push(
          scene.add
            .circle(th.circle, y, 13, world.swatch(theme.themeId))
            .setStrokeStyle(2, 0x3a2f55),
          kit
            .text(th.name, y, t(keyOf(`theme.${theme.themeId}`)), {
              fontSize: '15px',
              fontStyle: 'bold',
            })
            .setOrigin(0, 0.5),
        );
        if (theme.selected) {
          items.push(
            kit
              .text(th.button.x, y, t(keyOf('catalog.selected')), { fontSize: '12px' })
              .setOrigin(0.5),
          );
        } else if (theme.owned) {
          items.push(
            this.button(
              th.button.x,
              y,
              th.button.w,
              t(keyOf('catalog.select')),
              { primary: false, enabled: true },
              () => this.selectTheme(theme.themeId),
            ),
          );
        } else {
          items.push(
            this.button(
              th.button.x,
              y,
              th.button.w,
              t(keyOf('catalog.buyTheme'), { price: theme.price }),
              { primary: true, enabled: theme.affordable },
              () => this.buyTheme(theme.themeId),
            ),
          );
        }
      });
      items.push(close);
      this.rows.add(items);
      return;
    }

    view.styles.forEach((style, i) => {
      const on = style.styleId === selected.styleId;
      const place = at.style(i, view.styles.length);
      const tab = kit.button({
        id: on ? 'tab-on' : 'tab-off',
        x: place.x,
        y: place.y,
        width: place.w,
        label: t(keyOf(`style.${style.styleId}`)),
        fontSize: at.styleFont,
        color: on ? '#ffffff' : INK,
        hit: { ...TAB_HIT, trimX: 1 },
      });
      tab.setEnabled(true);
      onTap(tab.background, () => {
        if (on) return;
        audio.play('tap');
        this.focus = style.styleId;
        this.roomIndex = 0;
        this.refresh();
      });
      items.push(tab.container);
    });

    if (!selected.canBuy) {
      items.push(
        kit.text(at.owned.x, at.owned.y, t(keyOf('catalog.owned')), {
          fontSize: '14px',
          fontStyle: 'bold',
        }),
      );
    } else {
      const hint = selected.state === 'trial' ? 'catalog.trial' : 'catalog.closed';
      const buy = at.buyStyle;
      items.push(
        kit
          .text(at.hint.x, at.hint.y, t(keyOf(hint)), { fontSize: '11px' })
          .setOrigin(at.hintAlign === 'left' ? 0 : 0.5, 0.5),
        this.button(
          buy.x,
          buy.y,
          buy.w,
          t(keyOf('catalog.buyStyle'), { price: selected.price }),
          // A main button: its picture (50 px) is the touch area, 8 px off the tabs above and below.
          { primary: true, enabled: selected.affordable },
          () =>
            this.buy(
              () => this.deps.onBuyStyle(selected.styleId),
              { kind: this.deps.parcels.config.styleKind, band: null },
              { x: buy.x, y: buy.y },
            ),
        ),
      );
    }

    const room = view.rooms[Math.min(this.roomIndex, view.rooms.length - 1)];
    if (room) {
      view.rooms.forEach((entry, i) => {
        const on = entry === room;
        const place = at.room(i, view.rooms.length);
        const tab = kit.button({
          id: on ? 'tab-on' : 'tab-off',
          x: place.x,
          y: place.y,
          width: place.w,
          label: t(keyOf(`room.${entry.roomTypeId}`)),
          fontSize: at.roomFont,
          color: on ? '#ffffff' : INK,
          hit: { ...TAB_HIT, trimX: at.roomTrim },
        });
        tab.setEnabled(true);
        onTap(tab.background, () => {
          if (on) return;
          audio.play('tap');
          this.roomIndex = i;
          this.refresh();
        });
        items.push(tab.container);
      });
      const rows = at.rows;
      const swatches = rows.swatches === null ? [] : (this.deps.swatches?.(selected.styleId) ?? []);
      room.variants.forEach((variant, i) => {
        const y = rows.first + i * rows.step;
        if (rows.bands) items.push(this.band(rows.left, rows.right, y, ROW_BAND.h, i));
        items.push(
          kit
            .text(rows.name, y, t(keyOf(`zone.${variant.zoneId}`)), {
              fontSize: '13px',
              fontStyle: 'bold',
            })
            .setOrigin(0, 0.5),
        );
        if (rows.swatches !== null && swatches.length > 0)
          items.push(this.swatches(rows.swatches, y, swatches));
        if (variant.owned || selected.state === 'owned') {
          const right = rows.bought.align === 'right';
          items.push(
            kit
              .text(rows.bought.x, y, t(keyOf('catalog.bought')), {
                fontSize: '12px',
                ...(right ? { color: BOUGHT_COLOR, fontStyle: 'bold' } : {}),
              })
              .setOrigin(right ? 1 : 0.5, 0.5),
          );
          return;
        }
        const button = rows.button;
        if (rows.price) {
          items.push(
            this.scaled(kit.image('coin', rows.price.coin, y), PRICE_COIN_SCALE),
            kit
              .text(rows.price.text, y, String(variant.price), {
                fontSize: '13px',
                fontStyle: 'bold',
              })
              .setOrigin(0, 0.5),
          );
        }
        const label = rows.price
          ? t(keyOf('catalog.buy'))
          : t(keyOf('catalog.buyVariant'), { price: variant.price });
        items.push(
          this.button(
            button.x,
            y,
            button.w,
            label,
            // The whole row (the zone's name and the button) is the target, 44 tall: rows touch.
            {
              primary: button.primary,
              enabled: variant.affordable,
              // 46 px of picture on a 44 px row: drawn a little smaller, so the buttons do not touch.
              scale: ROW_BUTTON_SCALE,
              hit: {
                minW: rows.right - rows.left,
                ...TAB_HIT,
                shiftX: (rows.left + rows.right) / 2 - button.x,
              },
            },
            () =>
              this.buy(
                () => this.deps.onBuyVariant(variant.variantId),
                {
                  // Floor and walls have no item of their own: in the catalog they come in the
                  // long box too (STYLE §19.1), as a gift does; the rest by their zone.
                  kind:
                    parcelKindOf(this.deps.parcels.config, variant.zoneId, true) ??
                    this.deps.parcels.config.styleKind,
                  band: bandOf(this.deps.parcels.config, variant.zoneId),
                },
                { x: button.x, y },
              ),
          ),
        );
      });
    }

    items.push(close);
    this.rows.add(items);
  }

  /** `image` drawn at `k` of its own size (the kit already scales it to base px). */
  private scaled(image: Phaser.GameObjects.Image, k: number): Phaser.GameObjects.Image {
    return image.setScale(image.scaleX * k, image.scaleY * k);
  }

  /** A code-drawn band under a row (landscape, STYLE §21.8): every other one a little darker. */
  private band(left: number, right: number, y: number, h: number, index: number) {
    return this.deps.scene.add
      .graphics()
      .fillStyle(0x2f1f4d, ROW_BAND.alpha[index % 2] ?? 0)
      .fillRoundedRect(left, y - h / 2, right - left, h, ROW_BAND.radius);
  }

  /** Three colour samples of the style (STYLE §21.8), from `left`. */
  private swatches(left: number, y: number, colours: readonly number[]) {
    const g = this.deps.scene.add.graphics();
    colours.slice(0, 3).forEach((colour, i) => {
      const x = left + i * (SWATCH.size + SWATCH.gap);
      const top = y - SWATCH.size / 2;
      g.fillStyle(colour, 1).fillRoundedRect(x, top, SWATCH.size, SWATCH.size, SWATCH.radius);
      g.lineStyle(SWATCH.line, 0x2f1f4d, SWATCH.lineAlpha).strokeRoundedRect(
        x,
        top,
        SWATCH.size,
        SWATCH.size,
        SWATCH.radius,
      );
    });
    return g;
  }
}
