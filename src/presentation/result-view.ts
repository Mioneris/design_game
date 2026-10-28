import type Phaser from 'phaser';
import type { FeelSettings } from '../application/feel';
import type { Translate } from '../application/i18n';
import type { Coins } from '../domain/ids';
import type { OrderResult } from '../domain/order-session';
import type { AudioService } from './audio';
import type { Effects } from './effects';
import { BASE_WIDTH, INK, RESULT_SCREEN } from './layout';
import { onTap, sinkOnPress, type Button, type UiKit } from './ui-kit';

/** Most coins that fly for one payout: more would only be a smear. */
const MAX_FLYING_COINS = 12;
const COIN_STAGGER_MS = 55;
/** Pitch of the three star notes, cents above the base sound. */
const STAR_NOTES = [0, 300, 600];

export interface ResultDeps {
  readonly scene: Phaser.Scene;
  readonly kit: UiKit;
  readonly t: Translate;
  readonly audio: AudioService;
  readonly effects: Effects;
  readonly feel: FeelSettings;
  readonly result: OrderResult;
  /** Coins in the wallet before the payout, so that the counter can count up to the balance. */
  readonly balanceBefore: Coins;
  /** What the rewarded ad would add on top; null when there is no offer. */
  readonly bonusOffer: Coins | null;
  /** Label of the invitation to buy the style the order tried for free; null when there is none. */
  readonly offerLabel: string | null;
  /** The invitation was tapped: the caller opens the catalog on that style. */
  readonly onOffer: () => void;
  /** Shows the ad and pays the bonus: the coins paid, or null when the ad was not watched. */
  readonly onDouble: () => Promise<Coins | null>;
  /** "Next": the caller shows the interstitial if one is due and leaves for the hub. */
  readonly onNext: () => Promise<void>;
}

/**
 * The result screen over the finished room: stars one by one, the payout flying into the coin
 * counter, the rewarded ×2 and the way on to the hub. The numbers come from the order's result;
 * what the buttons do is the caller's (the session commands and the Ads port are not touched here).
 */
export class ResultView {
  readonly root: Phaser.GameObjects.Container;
  private readonly counter: Phaser.GameObjects.Text;
  private readonly payout: Phaser.GameObjects.Text;
  private readonly payoutCoin: Phaser.GameObjects.Image;
  private double: Button | null = null;
  private offer: Button | null = null;
  private readonly next: Button;
  private shown: number;
  private busy = false;

  constructor(private readonly deps: ResultDeps) {
    const { scene, kit, t, result } = deps;
    const at = RESULT_SCREEN;
    this.shown = deps.balanceBefore;

    const panel = kit.image('tray-bg', BASE_WIDTH / 2, at.top + at.h / 2);
    panel.setDisplaySize(BASE_WIDTH, at.h);
    const title = kit.text(at.title.x, at.title.y, t('result.title'), {
      fontSize: '18px',
      fontStyle: 'bold',
    });
    this.payout = kit
      .text(at.payout.textX, at.payout.y, '', { fontSize: '18px', fontStyle: 'bold' })
      .setOrigin(0, 0.5);
    this.payoutCoin = kit.image('coin', at.payout.coinX, at.payout.y);
    this.payout.setText(t('result.payout', { coins: result.payout }));

    const pill = kit.button({
      id: 'counter-pill',
      x: at.counter.x,
      y: at.counter.y,
      width: at.counter.w,
      label: '',
      color: INK,
      ledge: 2,
    });
    const counterCoin = kit.image('coin', at.counter.x - at.counter.w / 2 + 16, at.counter.y);
    this.counter = kit.text(at.counter.x + 10, at.counter.y - 1, String(this.shown), {
      fontSize: '14px',
      fontStyle: 'bold',
    });

    this.next = kit.button({
      id: 'btn-primary',
      x: at.buttons.next.x,
      y: at.buttons.y,
      width: at.buttons.next.w,
      label: t('result.next'),
      fontSize: 15,
      shadow: true,
      ledge: 4,
    });
    onTap(this.next.background, () => void this.goNext(), sinkOnPress(this.next.container));

    const children: Phaser.GameObjects.GameObject[] = [
      panel,
      title,
      this.payoutCoin,
      this.payout,
      pill.container,
      counterCoin,
      this.counter,
      this.next.container,
    ];
    if (deps.bonusOffer !== null) {
      const double = kit.button({
        id: 'btn-secondary',
        x: at.buttons.double.x,
        y: at.buttons.y,
        width: at.buttons.double.w,
        label: t('result.double', { coins: deps.bonusOffer }),
        fontSize: 14,
        color: INK,
        ledge: 4,
      });
      onTap(double.background, () => void this.goDouble(), sinkOnPress(double.container));
      children.push(double.container);
      this.double = double;
    }
    if (deps.offerLabel !== null) {
      const offer = kit.button({
        id: 'btn-primary',
        x: at.offer.x,
        y: at.offer.y,
        width: at.offer.w,
        label: deps.offerLabel,
        fontSize: 12,
        shadow: true,
        ledge: 4,
      });
      onTap(offer.background, () => this.deps.onOffer(), sinkOnPress(offer.container));
      children.push(offer.container);
      this.offer = offer;
    }
    this.root = scene.add.container(0, 0, children).setAlpha(0);
    // The payout and the buttons appear when their turn comes (`play`).
    for (const hidden of [
      this.payoutCoin,
      this.payout,
      this.next.container,
      this.double?.container,
      this.offer?.container,
    ]) {
      hidden?.setAlpha(0);
    }
    this.next.setEnabled(false);
    this.double?.setEnabled(false);
    this.offer?.setEnabled(false);
  }

  /** The catalog was used over the screen: the counter shows the wallet, a bought style drops its offer. */
  refreshWallet(coins: Coins, offerOpen: boolean): void {
    this.shown = coins;
    this.counter.setText(String(coins));
    if (!offerOpen && this.offer) {
      this.offer.container.destroy();
      this.offer = null;
    }
  }

  /** The panel fades in, the stars strike one by one, the coins fly; the buttons wake up last. */
  async play(): Promise<void> {
    const { kit, feel, audio, result } = this.deps;
    const at = RESULT_SCREEN;
    await this.tween(this.root, { alpha: 1 }, feel.get('resultFadeMs'));

    const stars = [0, 1, 2].map((i) => {
      const star = kit.image(
        result.stars > i ? 'star-full' : 'star-empty',
        BASE_WIDTH / 2 + (i - 1) * at.stars.gap,
        at.stars.y,
      );
      const unit = star.scaleX * at.stars.scale;
      star.setScale(0);
      this.root.add(star);
      return { star, unit, lit: result.stars > i };
    });
    for (const [i, { star, unit, lit }] of stars.entries()) {
      audio.play(lit ? 'star' : 'put', lit ? (STAR_NOTES[i] ?? 0) : 0);
      await this.tween(
        star,
        { scaleX: unit, scaleY: unit },
        feel.get('resultStarMs'),
        lit ? 'Back.easeOut' : 'Sine.easeOut',
      );
    }

    this.payout.setAlpha(1);
    this.payoutCoin.setAlpha(1);
    // The buttons are live while the coins are still flying: nobody should wait for the counter.
    const flight = this.fly(result.payout, at.payout.coinX, at.payout.y);
    this.next.container.setAlpha(1);
    this.next.setEnabled(true);
    if (this.double) {
      this.double.container.setAlpha(1);
      this.double.setEnabled(true);
    }
    if (this.offer) {
      this.offer.container.setAlpha(1);
      this.offer.setEnabled(true);
    }
    await flight;
  }

  destroy(): void {
    this.root.destroy();
  }

  /** Coins fly from (x, y) into the counter and it counts up to the balance they make. */
  private async fly(amount: Coins, x: number, y: number): Promise<void> {
    const { scene, kit, audio, feel } = this.deps;
    const at = RESULT_SCREEN.counter;
    const target = { x: at.x - at.w / 2 + 16, y: at.y };
    const count = Math.max(1, Math.min(MAX_FLYING_COINS, amount));
    const per = amount / count;
    const flights: Promise<void>[] = [];
    for (let i = 0; i < count; i++) {
      const coin = kit.image('coin', x, y);
      const unit = coin.scaleX;
      coin.setScale(0);
      this.root.add(coin);
      flights.push(
        new Promise((resolve) => {
          scene.time.delayedCall(i * COIN_STAGGER_MS, () => {
            coin.setScale(unit);
            audio.play('coin', Math.min(i, 8) * 40);
            scene.tweens.add({
              targets: coin,
              x: target.x,
              y: target.y,
              scale: unit * 0.8,
              duration: feel.get('resultCoinMs'),
              ease: 'Cubic.easeIn',
              onComplete: () => {
                coin.destroy();
                this.shown += per;
                this.counter.setText(String(Math.round(this.shown)));
                resolve();
              },
            });
          });
        }),
      );
    }
    await Promise.all(flights);
    audio.play('coinEnd');
    this.shown = Math.round(this.shown);
    this.counter.setText(String(this.shown));
  }

  private async goDouble(): Promise<void> {
    if (this.busy || !this.double) return;
    this.busy = true;
    this.next.setEnabled(false);
    this.double.setEnabled(false);
    try {
      const paid = await this.deps.onDouble();
      if (paid === null) {
        // The ad was closed or failed: nothing was paid, the offer stays.
        this.double.setEnabled(true);
        return;
      }
      this.deps.effects.burst(this.double.container.x, this.double.container.y);
      await this.tween(this.double.container, { alpha: 0 }, this.deps.feel.get('resultFadeMs'));
      this.double.container.setVisible(false);
      await this.fly(paid, RESULT_SCREEN.buttons.double.x, RESULT_SCREEN.buttons.y);
    } finally {
      this.next.setEnabled(true);
      this.busy = false;
    }
  }

  private async goNext(): Promise<void> {
    this.deps.audio.play('tap');
    if (this.busy) return;
    this.busy = true;
    this.next.setEnabled(false);
    this.double?.setEnabled(false);
    try {
      await this.deps.onNext();
    } finally {
      // The scene normally changes under us; if it did not, the button works again.
      this.next.setEnabled(true);
      this.double?.setEnabled(this.double.container.visible);
      this.busy = false;
    }
  }

  private tween(
    target: object,
    props: Record<string, number>,
    duration: number,
    ease = 'Sine.easeOut',
  ): Promise<void> {
    return new Promise((resolve) => {
      this.deps.scene.tweens.add({
        targets: target,
        ...props,
        duration: Math.max(1, duration),
        ease,
        onComplete: () => resolve(),
      });
    });
  }
}
