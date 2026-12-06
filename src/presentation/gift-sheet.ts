import type Phaser from 'phaser';
import { keyOf, type Translate } from '../application/i18n';
import type { GameContent } from '../domain/content';
import type { VariantId } from '../domain/ids';
import type { ArtManifest } from './art-manifest';
import { buildItem } from './assemble';
import type { AudioService } from './audio';
import { BASE_WIDTH, INK, SCREEN } from './layout';
import { bleedRect, touchInFrame } from './frame-bleed';
import { IN_PLACE, type OverlayPlace } from './overlay-place';
import type { Size } from './viewport-math';
import { fitInto, itemBox, planVariant, type LookKey } from './room-plan';
import { onTap, sinkOnPress, type UiKit } from './ui-kit';

const DEPTH = 900;
const DIM_ALPHA = 0.5;
const PANEL = { x: BASE_WIDTH / 2, y: 384, w: 336, h: 256 };
const CARD_SCALE = 1.4;
const CARD_GAP = 12;
const CARD_Y = 388;
const TITLE_Y = 288;
const HINT_Y = 312;
const CLOSE_Y = 472;
const PICK_FADE_MS = 220;
const PICK_POP = 1.15;

export interface GiftSheetDeps {
  readonly scene: Phaser.Scene;
  readonly kit: UiKit;
  readonly t: Translate;
  readonly audio: AudioService;
  readonly manifest: ArtManifest;
  readonly content: GameContent;
  /** How the room being furnished looks: the miniatures are built from its parts. */
  readonly look: LookKey;
  /** The premium looks to choose from; their atlases are loaded. */
  readonly options: readonly VariantId[];
  /** The sheet comes up this long, ms (`giftSheetMs`). */
  readonly appearMs: number;
  /** The player chose one: the others have gone. */
  readonly onPick: (variant: VariantId) => void;
  /** The sheet was put away without a choice: the gift stays in the tray. */
  readonly onClose: () => void;
  /**
   * Р8c: the scene's frame and where the sheet (drawn on the portrait grid) is put in it; by
   * default the portrait frame, in place. The dim under it still covers the whole window.
   */
  readonly frame?: Size;
  readonly place?: OverlayPlace;
}

/**
 * The choice of a gift (TZ, «Награда за ролик: подарок и выбор из трёх»): the premium looks of the
 * zone side by side over the dimmed room. One tap chooses; the others vanish. A modal that keeps no
 * game state: what was chosen goes back to the room scene, which tells the session.
 */
export class GiftSheet {
  readonly root: Phaser.GameObjects.Container;
  private readonly cards: { variant: VariantId; holder: Phaser.GameObjects.Container }[] = [];
  private done = false;

  constructor(private readonly deps: GiftSheetDeps) {
    const { scene, kit, t, options } = deps;
    const dim = touchInFrame(bleedRect(scene, 0x000000, DIM_ALPHA, deps.frame, deps.place));
    onTap(dim, () => this.close());
    const panel = kit.stretch('wish-bubble', PANEL.x, PANEL.y, PANEL.w, PANEL.h).setInteractive();
    const title = kit.text(BASE_WIDTH / 2, TITLE_Y, t(keyOf('gift.title')), {
      fontSize: '18px',
      fontStyle: 'bold',
    });
    const hint = kit.text(BASE_WIDTH / 2, HINT_Y, t(keyOf('gift.recipeHint')), {
      fontSize: '11px',
      color: '#6b5a4d',
    });
    const children: Phaser.GameObjects.GameObject[] = [dim, panel, title, hint];

    const card = kit.asset('card-normal');
    const width = card.size[0] * CARD_SCALE;
    const total = options.length * width + (options.length - 1) * CARD_GAP;
    options.forEach((variant, index) => {
      const x = (BASE_WIDTH - total) / 2 + width / 2 + index * (width + CARD_GAP);
      const holder = this.card(variant, x);
      this.cards.push({ variant, holder });
      children.push(holder);
    });

    const close = kit.button({
      id: 'btn-secondary',
      x: BASE_WIDTH / 2,
      y: CLOSE_Y,
      width: 110,
      label: t(keyOf('gift.close')),
      fontSize: 13,
      color: INK,
      ledge: 4,
    });
    close.setEnabled(true);
    onTap(close.background, () => this.close(), sinkOnPress(close.container));
    children.push(close.container);

    const place = deps.place ?? IN_PLACE;
    this.root = scene.add
      .container(place.x, place.y, children)
      .setScale(place.scale)
      .setDepth(DEPTH)
      .setAlpha(0);
    scene.tweens.add({ targets: this.root, alpha: 1, duration: Math.max(1, deps.appearMs) });
  }

  destroy(): void {
    this.root.destroy();
  }

  private card(variant: VariantId, x: number): Phaser.GameObjects.Container {
    const { kit, scene, manifest, content, look } = this.deps;
    const { window } = SCREEN.cards;
    const face = kit.image('card-normal', 0, 0);
    const holder = scene.add.container(x, CARD_Y, [face]).setScale(CARD_SCALE);
    const plan = { ...planVariant(manifest, content, variant, look).item, glow: null };
    const built = buildItem(scene, plan);
    const fit = fitInto(itemBox(plan, true), window.w, window.h);
    built.container
      .setScale(fit.scale)
      .setPosition(window.dx - window.w / 2 + fit.x, window.dy - window.h / 2 + fit.y);
    holder.add(built.container);
    face.setInteractive({ useHandCursor: true });
    onTap(
      face,
      () => this.choose(variant),
      (down) => !this.done && holder.setScale(down ? CARD_SCALE * 0.95 : CARD_SCALE),
    );
    return holder;
  }

  private choose(variant: VariantId): void {
    if (this.done) return;
    this.done = true;
    const { scene, audio } = this.deps;
    audio.play('confirm');
    for (const card of this.cards) {
      if (card.variant === variant) {
        scene.tweens.add({
          targets: card.holder,
          scale: CARD_SCALE * PICK_POP,
          duration: PICK_FADE_MS,
          ease: 'Back.easeOut',
        });
      } else {
        scene.tweens.add({ targets: card.holder, alpha: 0, duration: PICK_FADE_MS });
      }
    }
    scene.time.delayedCall(PICK_FADE_MS + 60, () => {
      this.deps.onPick(variant);
    });
  }

  private close(): void {
    if (this.done) return;
    this.done = true;
    this.deps.audio.play('tap');
    this.deps.scene.tweens.add({
      targets: this.root,
      alpha: 0,
      duration: Math.max(1, this.deps.appearMs / 2),
      onComplete: () => this.deps.onClose(),
    });
  }
}
