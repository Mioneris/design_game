import type Phaser from 'phaser';
import { bandOf, parcelKindOf, type ParcelKind } from '../application/parcel-kind';
import { keyOf, type Translate } from '../application/i18n';
import type { CatalogView } from '../application/catalog-view';
import type { StyleId, ThemeId, VariantId } from '../domain/ids';
import type { AudioService } from './audio';
import type { Point } from './camera-math';
import { catalogLayout, type CatalogLayout } from './catalog-layout';
import { BASE_WIDTH, INK } from './layout';
import { bleedRect, touchInFrame } from './frame-bleed';
import { IN_PLACE, type OverlayPlace } from './overlay-place';
import type { Size } from './viewport-math';
import { Parcel } from './parcel';
import type { CatalogParcels } from './parcel-art';
import { onTap, sinkOnPress, type HitSpec, type UiKit } from './ui-kit';

const DEPTH = 1000;
/** The middle of the panel across: the rows hang off it. */
const MID_X = BASE_WIDTH / 2;
/** The themes of the «Мир» tab: a main button 50 tall per row and 6 px between them. */
const THEME_ROWS = { top: 176, step: 56 };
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

/** A parcel in the sheet: where it lands, how big, and how much the panel is dimmed while it is open. */
const PARCEL = { x: MID_X, y: 340, scale: 1.7, veil: 0.4 };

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
  /** Where the rows stand: the «Мир» tab (only in the hub) takes a row of its own. */
  private readonly at: CatalogLayout;

  constructor(
    private readonly deps: CatalogSheetDeps,
    focus?: StyleId,
  ) {
    const { scene, kit, t } = deps;
    this.focus = focus;
    this.at = catalogLayout(deps.world !== undefined);
    const PANEL = this.at.panel;
    const dim = touchInFrame(bleedRect(scene, 0x000000, DIM_ALPHA, deps.frame, deps.place));
    onTap(dim, () => this.close());
    const panel = kit.stretch('wish-bubble', PANEL.x, PANEL.y, PANEL.w, PANEL.h).setInteractive();
    const title = kit.text(PANEL.x - 70, this.at.title, t(keyOf('catalog.title')), {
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
        x: PARCEL.x - parcels.art.packagingFrame(pack.kind).centreX * PARCEL.scale,
        y: PARCEL.y,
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
    const PANEL = at.panel;
    const { selected } = view;
    this.focus = selected.styleId;
    this.rows.removeAll(true);
    const items: Phaser.GameObjects.GameObject[] = [];

    items.push(
      kit.image('coin', PANEL.x + 46, at.title),
      kit
        .text(PANEL.x + 62, at.title - 1, String(view.coins), {
          fontSize: '15px',
          fontStyle: 'bold',
        })
        .setOrigin(0, 0.5),
    );

    if (world) {
      (['styles', 'world'] as const).forEach((section, i) => {
        const on = this.section === section;
        const tab = kit.button({
          id: on ? 'tab-on' : 'tab-off',
          x: PANEL.x + (i - 0.5) * 108,
          y: at.section ?? 0,
          width: 102,
          label: t(keyOf(section === 'styles' ? 'catalog.tabStyles' : 'catalog.tabWorld')),
          fontSize: 13,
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

    if (world && this.section === 'world') {
      view.themes.forEach((theme, i) => {
        const y = THEME_ROWS.top + i * THEME_ROWS.step;
        items.push(
          scene.add
            .circle(PANEL.x - 128, y, 13, world.swatch(theme.themeId))
            .setStrokeStyle(2, 0x3a2f55),
          kit
            .text(PANEL.x - 104, y, t(keyOf(`theme.${theme.themeId}`)), {
              fontSize: '15px',
              fontStyle: 'bold',
            })
            .setOrigin(0, 0.5),
        );
        if (theme.selected) {
          items.push(
            kit
              .text(PANEL.x + 100, y, t(keyOf('catalog.selected')), { fontSize: '12px' })
              .setOrigin(0.5),
          );
        } else if (theme.owned) {
          items.push(
            this.button(
              PANEL.x + 100,
              y,
              104,
              t(keyOf('catalog.select')),
              { primary: false, enabled: true },
              () => this.selectTheme(theme.themeId),
            ),
          );
        } else {
          items.push(
            this.button(
              PANEL.x + 100,
              y,
              104,
              t(keyOf('catalog.buyTheme'), { price: theme.price }),
              { primary: true, enabled: theme.affordable },
              () => this.buyTheme(theme.themeId),
            ),
          );
        }
      });
      items.push(
        this.button(
          PANEL.x,
          at.close,
          120,
          t(keyOf('catalog.close')),
          { primary: true, enabled: true, fontSize: 14 },
          () => this.close(),
        ),
      );
      this.rows.add(items);
      return;
    }

    const tabW = 96;
    view.styles.forEach((style, i) => {
      const on = style.styleId === selected.styleId;
      const tab = kit.button({
        id: on ? 'tab-on' : 'tab-off',
        x: PANEL.x + (i - (view.styles.length - 1) / 2) * (tabW + 6),
        y: at.styles,
        width: tabW,
        label: t(keyOf(`style.${style.styleId}`)),
        fontSize: 13,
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
        kit.text(PANEL.x, at.status, t(keyOf('catalog.owned')), {
          fontSize: '14px',
          fontStyle: 'bold',
        }),
      );
    } else {
      const hint = selected.state === 'trial' ? 'catalog.trial' : 'catalog.closed';
      items.push(
        kit.text(PANEL.x - 150, at.status, t(keyOf(hint)), { fontSize: '11px' }).setOrigin(0, 0.5),
        this.button(
          PANEL.x + 80,
          at.status,
          140,
          t(keyOf('catalog.buyStyle'), { price: selected.price }),
          // A main button: its picture (50 px) is the touch area, 8 px off the tabs above and below.
          { primary: true, enabled: selected.affordable },
          () =>
            this.buy(
              () => this.deps.onBuyStyle(selected.styleId),
              { kind: this.deps.parcels.config.styleKind, band: null },
              { x: PANEL.x + 80, y: at.status },
            ),
        ),
      );
    }

    const room = view.rooms[Math.min(this.roomIndex, view.rooms.length - 1)];
    if (room) {
      const roomW = 76;
      view.rooms.forEach((entry, i) => {
        const on = entry === room;
        const tab = kit.button({
          id: on ? 'tab-on' : 'tab-off',
          x: PANEL.x + (i - (view.rooms.length - 1) / 2) * (roomW + 4),
          y: at.rooms,
          width: roomW,
          label: t(keyOf(`room.${entry.roomTypeId}`)),
          fontSize: 11,
          color: on ? '#ffffff' : INK,
          hit: { ...TAB_HIT, trimX: 2 },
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
      room.variants.forEach((variant, i) => {
        const y = at.list + i * at.listStep;
        items.push(
          kit
            .text(PANEL.x - 140, y, t(keyOf(`zone.${variant.zoneId}`)), {
              fontSize: '13px',
              fontStyle: 'bold',
            })
            .setOrigin(0, 0.5),
        );
        if (variant.owned || selected.state === 'owned') {
          items.push(
            kit
              .text(PANEL.x + 110, y, t(keyOf('catalog.bought')), { fontSize: '12px' })
              .setOrigin(0.5),
          );
        } else {
          items.push(
            this.button(
              PANEL.x + 110,
              y,
              80,
              t(keyOf('catalog.buyVariant'), { price: variant.price }),
              // The whole row (the zone's name and the button) is the target, 44 tall: rows touch.
              {
                primary: false,
                enabled: variant.affordable,
                // 46 px of picture on a 44 px row: drawn a little smaller, so the buttons do not touch.
                scale: ROW_BUTTON_SCALE,
                hit: {
                  minW: at.rowRight - at.rowLeft,
                  ...TAB_HIT,
                  shiftX: (at.rowLeft + at.rowRight) / 2 - (PANEL.x + 110),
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
                  { x: PANEL.x + 110, y },
                ),
            ),
          );
        }
      });
    }

    items.push(
      this.button(
        PANEL.x,
        at.close,
        120,
        t(keyOf('catalog.close')),
        { primary: true, enabled: true, fontSize: 14 },
        () => this.close(),
      ),
    );
    this.rows.add(items);
  }
}
