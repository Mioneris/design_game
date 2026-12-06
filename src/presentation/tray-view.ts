import Phaser from 'phaser';
import type { FeelSettings } from '../application/feel';
import { keyOf, type Translate } from '../application/i18n';
import type { OptionKind, OptionView, RoomView, ZoneView } from '../application/room-view';
import type { GameContent } from '../domain/content';
import { buildItem } from './assemble';
import type { ArtManifest } from './art-manifest';
import { cardCentre, type CardsGrid, type TrayGrid } from './room-grid';
import { fitInto, itemBox, lookKeyOf, planVariant, type LookKey } from './room-plan';
import { panelBelow } from './frame-bleed';
import { onTap, type UiKit } from './ui-kit';

/** Which piece of the UI kit a card is drawn on. */
const CARD_PIECE: Record<OptionKind, string> = {
  open: 'card-normal',
  trial: 'card-trial',
  locked: 'card-lock',
  'premium-ad': 'card-premium',
  'premium-gift': 'card-premium',
  'premium-ready': 'card-normal',
};
/** Cards that show a miniature of the variant: the closed and the unpaid ones do not give it away. */
const SHOWS_MINIATURE: ReadonlySet<OptionKind> = new Set(['open', 'trial', 'premium-ready']);
const CARD_PRESS_SCALE = 0.95;
const GIFT_BREATH_MS = 700;
const LABEL_FONT_PX = 9;
/** The gift card pops out of the ad card from this size. */
const GIFT_POP_FROM = 0.5;
const GIFT_POP_TO = 1.2;
const GIFT_GLOW = 0xfff0a0;
const GIFT_GLOW_PULSE = { from: 0.12, to: 0.4, scale: 1.08 };
const GIFT_FLASH = { alpha: 0.9, scale: 1.6 };
const SPARK_STEP_MS = 110;
/** Label centre against the card centre: the reference puts its bottom edge 30 px below it. */
const LABEL_Y = 25;

export interface TrayDeps {
  readonly manifest: ArtManifest;
  readonly content: GameContent;
  readonly onPick: (option: OptionView) => void;
  readonly feel: FeelSettings;
  /** Sparks over the cards at a point (base px). */
  readonly sparkle: (x: number, y: number) => void;
  /** Where the tray and its cards stand (the room grid's). */
  readonly tray: TrayGrid;
  readonly cards: CardsGrid;
}

/**
 * The tray at the bottom: the variants of the active zone as cards (STYLE §12). A card is the
 * kit's piece for its kind, a miniature of the variant built by the same assembler as the room,
 * and a label; the chosen card wears the ring. Until the room is clean the tray is empty (the
 * scene keeps it out of sight).
 */
export class TrayView {
  readonly root: Phaser.GameObjects.Container;
  private readonly cards: Phaser.GameObjects.Container;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly kit: UiKit,
    private readonly deps: TrayDeps,
  ) {
    const { panel } = deps.tray;
    this.cards = scene.add.container(0, 0);
    if (deps.tray.kind === 'panel') {
      // Р8c: the landscape tray is a panel on the right (STYLE §21.6), clear of the frame's edges.
      const background = kit.stretch('wish-bubble', panel.x, panel.y, panel.w, panel.h);
      this.root = scene.add.container(0, 0, [background, this.cards]);
      return;
    }
    const background = kit.image('tray-bg', panel.x, panel.y);
    background.setDisplaySize(panel.w, panel.h);
    this.root = scene.add.container(0, 0, [
      background,
      // Over the panel's bottom outline: the cream goes on down a tall phone (Р8a).
      panelBelow(scene, background, panel.y + panel.h / 2),
      this.cards,
    ]);
  }

  /**
   * `revealGift`: a card that is a gift turns into one in front of the player (the ad was just
   * watched) instead of simply standing there.
   */
  render(view: RoomView, zone: ZoneView | undefined, t: Translate, revealGift = false): void {
    this.reveal = revealGift;
    this.look = lookKeyOf(view);
    this.cards.removeAll(true);
    // While the room is being cleaned the tray is hidden by the scene and holds no cards.
    if (!view.trayVisible) return;
    if (!zone) return;
    zone.options.forEach((option, index) => {
      const card = this.card(option, index, t);
      if (card) this.cards.add(card);
    });
  }

  destroy(): void {
    this.root.destroy();
  }

  private look: LookKey | null = null;
  private reveal = false;

  /** The card of `option` in slot `index`; null past the grid's last slot (a zone offers 4 at most). */
  private card(
    option: OptionView,
    index: number,
    t: Translate,
  ): Phaser.GameObjects.Container | null {
    const piece = CARD_PIECE[option.kind];
    const asset = this.kit.asset(piece);
    const centre = cardCentre(this.deps.cards, index, asset.size[1]);
    if (!centre) return null;
    const cx = centre.x;
    const cy = centre.y;
    const holder = this.scene.add.container(cx, cy);
    const face = this.kit.image(piece, 0, 0);
    holder.add(face);

    if (SHOWS_MINIATURE.has(option.kind)) holder.add(this.miniature(option));
    holder.add(
      this.kit.text(0, LABEL_Y, this.label(option, t), {
        fontSize: `${LABEL_FONT_PX}px`,
        fontStyle: 'bold',
        color: option.kind === 'open' || option.kind === 'premium-ready' ? '#6b5a4d' : '#ffffff',
      }),
    );
    if (option.selected) holder.add(this.kit.image('card-ring', 0, 0));
    // The gift waits to be opened: it breathes, so that it is not taken for the closed ad card.
    if (option.kind === 'premium-gift') this.animateGift(holder, cx, cy, asset.size);

    // A closed card takes taps too: the room answers it with the "not for you" sound.
    face.setInteractive({ useHandCursor: true });
    onTap(
      face,
      () => this.deps.onPick(option),
      (down) => holder.setScale(down ? CARD_PRESS_SCALE : 1),
    );
    return holder;
  }

  /**
   * A gift card glows and breathes. Just revealed it first pops out (squash to a bigger size and
   * back), hops, flashes its glow and throws sparks; then it settles into the breathing.
   */
  private animateGift(
    holder: Phaser.GameObjects.Container,
    cx: number,
    cy: number,
    size: readonly [number, number],
  ): void {
    const { scene } = this;
    const { feel } = this.deps;
    const tweens: Phaser.Tweens.Tween[] = [];
    const timers: Phaser.Time.TimerEvent[] = [];
    const [w, h] = size;
    const glow = scene.add
      .ellipse(0, 0, w + 14, h + 14, GIFT_GLOW, 0)
      .setBlendMode(Phaser.BlendModes.ADD);
    holder.addAt(glow, 0);
    holder.once('destroy', () => {
      tweens.forEach((tween) => tween.remove());
      timers.forEach((timer) => timer.remove());
    });
    const settle = (): void => {
      if (!holder.active) return;
      glow.setScale(1);
      tweens.push(
        scene.tweens.add({
          targets: holder,
          scale: 1.06,
          duration: GIFT_BREATH_MS,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut',
        }),
        scene.tweens.add({
          targets: glow,
          alpha: { from: GIFT_GLOW_PULSE.from, to: GIFT_GLOW_PULSE.to },
          scale: GIFT_GLOW_PULSE.scale,
          duration: GIFT_BREATH_MS,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut',
        }),
      );
    };
    if (!this.reveal) {
      glow.setAlpha(GIFT_GLOW_PULSE.from);
      settle();
      return;
    }

    const ms = feel.get('giftRevealMs');
    const hop = feel.get('giftHopHeight');
    holder.setScale(GIFT_POP_FROM);
    tweens.push(
      scene.tweens.add({
        targets: holder,
        scale: GIFT_POP_TO,
        duration: ms * 0.4,
        ease: 'Back.easeOut',
        onComplete: () => {
          if (!holder.active) return;
          tweens.push(
            scene.tweens.add({
              targets: holder,
              scale: 1,
              duration: ms * 0.2,
              ease: 'Sine.easeInOut',
            }),
          );
        },
      }),
      // Two hops: up and down, twice.
      scene.tweens.add({
        targets: holder,
        y: cy - hop,
        duration: ms / 8,
        yoyo: true,
        repeat: 1,
        ease: 'Quad.easeOut',
        onComplete: () => holder.setY(cy),
      }),
      scene.tweens.add({
        targets: glow,
        alpha: GIFT_FLASH.alpha,
        scale: GIFT_FLASH.scale,
        duration: feel.get('giftGlowMs') / 2,
        yoyo: true,
        ease: 'Sine.easeOut',
        onComplete: settle,
      }),
    );
    const bursts = feel.get('giftRevealBursts');
    for (let i = 0; i < bursts; i++) {
      timers.push(
        scene.time.delayedCall(i * SPARK_STEP_MS, () => {
          if (holder.active) this.deps.sparkle(cx + (i - (bursts - 1) / 2) * 16, cy - 8);
        }),
      );
    }
  }

  /** The variant's own pictures, fitted into the card's window; the lamp glow is left out. */
  private miniature(option: OptionView): Phaser.GameObjects.Container {
    const { window } = this.deps.cards;
    const look = this.look;
    if (option.variantId === null || look === null) throw new Error('tray: card without a look');
    const plan = {
      ...planVariant(this.deps.manifest, this.deps.content, option.variantId, look).item,
      glow: null,
    };
    const built = buildItem(this.scene, plan);
    const fit = fitInto(itemBox(plan, true), window.w, window.h);
    built.container
      .setScale(fit.scale)
      .setPosition(window.dx - window.w / 2 + fit.x, window.dy - window.h / 2 + fit.y);
    return built.container;
  }

  private label(option: OptionView, t: Translate): string {
    if (option.kind === 'trial') return t('variant.trial');
    if (option.kind === 'premium-ad') return t('variant.ad');
    if (option.kind === 'premium-gift') return t('variant.gift');
    if (option.kind === 'premium-ready') return t('variant.premium');
    return option.styleId ? t(keyOf(`style.${option.styleId}`)) : '';
  }
}
