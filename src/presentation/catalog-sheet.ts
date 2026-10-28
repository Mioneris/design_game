import type Phaser from 'phaser';
import { keyOf, type Translate } from '../application/i18n';
import type { CatalogView } from '../application/catalog-view';
import type { StyleId, VariantId } from '../domain/ids';
import type { AudioService } from './audio';
import { BASE_HEIGHT, BASE_WIDTH, INK } from './layout';
import { onTap, sinkOnPress, type UiKit } from './ui-kit';

const DEPTH = 1000;
const PANEL = { x: BASE_WIDTH / 2, y: 330, w: 336, h: 548 };
const ROWS = { title: 82, styles: 124, status: 164, rooms: 204, list: 244, close: 578 };
const LIST_STEP = 38;
const DIM_ALPHA = 0.55;
const FADE_MS = 150;

export interface CatalogSheetDeps {
  readonly scene: Phaser.Scene;
  readonly kit: UiKit;
  readonly t: Translate;
  readonly audio: AudioService;
  /** The screen model; `focus` is the style whose variants are listed. */
  readonly view: (focus?: StyleId) => CatalogView;
  /** Buy commands of the session: they throw when the wallet cannot pay (the sheet says "nope"). */
  readonly onBuyStyle: (id: StyleId) => void;
  readonly onBuyVariant: (id: VariantId) => void;
  /** Something was bought: the caller refreshes what shows coins, locks or the offer. */
  readonly onChange: () => void;
  readonly onClose: () => void;
}

/**
 * The catalog (TZ, «Каталог»): styles on top, below them the variants of the chosen closed style by
 * room. A purchase is applied at once (the parcel and its unpacking come in F11b). A modal: the
 * dimmed screen takes the touches. It keeps no game state, only the style and the room it shows.
 */
export class CatalogSheet {
  readonly root: Phaser.GameObjects.Container;
  private readonly rows: Phaser.GameObjects.Container;
  private focus: StyleId | undefined;
  private roomIndex = 0;
  private closing = false;

  constructor(
    private readonly deps: CatalogSheetDeps,
    focus?: StyleId,
  ) {
    const { scene, kit, t } = deps;
    this.focus = focus;
    const dim = scene.add
      .rectangle(0, 0, BASE_WIDTH, BASE_HEIGHT, 0x000000, DIM_ALPHA)
      .setOrigin(0, 0)
      .setInteractive();
    onTap(dim, () => this.close());
    const panel = kit.stretch('wish-bubble', PANEL.x, PANEL.y, PANEL.w, PANEL.h).setInteractive();
    const title = kit.text(PANEL.x - 70, ROWS.title, t(keyOf('catalog.title')), {
      fontSize: '18px',
      fontStyle: 'bold',
    });
    this.rows = scene.add.container(0, 0);
    this.root = scene.add.container(0, 0, [dim, panel, title, this.rows]).setDepth(DEPTH);
    this.render();
    this.root.setAlpha(0);
    scene.tweens.add({ targets: this.root, alpha: 1, duration: FADE_MS });
  }

  destroy(): void {
    this.root.destroy();
  }

  private close(): void {
    if (this.closing) return;
    this.closing = true;
    this.deps.audio.play('tap');
    this.deps.scene.tweens.add({
      targets: this.root,
      alpha: 0,
      duration: FADE_MS,
      onComplete: () => this.deps.onClose(),
    });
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
    spec: { primary: boolean; enabled: boolean; fontSize?: number },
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
    });
    button.setEnabled(spec.enabled);
    onTap(
      button.background,
      () => (spec.enabled ? run() : this.deps.audio.play('nope')),
      sinkOnPress(button.container),
    );
    // A disabled button takes no input (setEnabled), so a tap on it cannot answer "nope" itself.
    return button.container;
  }

  /** Pays through the session; an unaffordable or repeated purchase only gets the "nope" sound. */
  private buy(run: () => void): void {
    try {
      run();
    } catch {
      this.deps.audio.play('nope');
      return;
    }
    this.deps.audio.play('tap');
    this.deps.onChange();
    this.refresh();
  }

  private render(): void {
    const { kit, t, view: describe, audio } = this.deps;
    const view = describe(this.focus);
    const { selected } = view;
    this.focus = selected.styleId;
    this.rows.removeAll(true);
    const items: Phaser.GameObjects.GameObject[] = [];

    items.push(
      kit.image('coin', PANEL.x + 46, ROWS.title),
      kit
        .text(PANEL.x + 62, ROWS.title - 1, String(view.coins), {
          fontSize: '15px',
          fontStyle: 'bold',
        })
        .setOrigin(0, 0.5),
    );

    const tabW = 96;
    view.styles.forEach((style, i) => {
      const on = style.styleId === selected.styleId;
      const tab = kit.button({
        id: on ? 'tab-on' : 'tab-off',
        x: PANEL.x + (i - (view.styles.length - 1) / 2) * (tabW + 6),
        y: ROWS.styles,
        width: tabW,
        label: t(keyOf(`style.${style.styleId}`)),
        fontSize: 13,
        color: on ? '#ffffff' : INK,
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
        kit.text(PANEL.x, ROWS.status, t(keyOf('catalog.owned')), {
          fontSize: '14px',
          fontStyle: 'bold',
        }),
      );
    } else {
      const hint = selected.state === 'trial' ? 'catalog.trial' : 'catalog.closed';
      items.push(
        kit
          .text(PANEL.x - 150, ROWS.status, t(keyOf(hint)), { fontSize: '11px' })
          .setOrigin(0, 0.5),
        this.button(
          PANEL.x + 80,
          ROWS.status,
          140,
          t(keyOf('catalog.buyStyle'), { price: selected.price }),
          { primary: true, enabled: selected.affordable },
          () => this.buy(() => this.deps.onBuyStyle(selected.styleId)),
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
          y: ROWS.rooms,
          width: roomW,
          label: t(keyOf(`room.${entry.roomTypeId}`)),
          fontSize: 11,
          color: on ? '#ffffff' : INK,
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
        const y = ROWS.list + i * LIST_STEP;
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
              { primary: false, enabled: variant.affordable },
              () => this.buy(() => this.deps.onBuyVariant(variant.variantId)),
            ),
          );
        }
      });
    }

    items.push(
      this.button(
        PANEL.x,
        ROWS.close,
        120,
        t(keyOf('catalog.close')),
        { primary: true, enabled: true, fontSize: 14 },
        () => this.close(),
      ),
    );
    this.rows.add(items);
  }
}
