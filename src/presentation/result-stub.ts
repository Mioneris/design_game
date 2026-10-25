import type Phaser from 'phaser';
import type { Translate } from '../application/i18n';
import type { OrderResult } from '../domain/order-session';
import { BASE_HEIGHT, BASE_WIDTH } from './layout';
import { onTap, sinkOnPress, type UiKit } from './ui-kit';

const STAR_GAP = 34;
const PANEL = { w: 250, h: 214, y: 300 };

/**
 * Placeholder result of Ф5 (the real screen with the curtain is Ф7): stars, payout and a button
 * for the next order. Covers the screen so nothing underneath can be tapped.
 */
export class ResultStub {
  private readonly root: Phaser.GameObjects.Container;

  constructor(
    scene: Phaser.Scene,
    kit: UiKit,
    result: OrderResult,
    t: Translate,
    onNext: () => void,
  ) {
    const dim = scene.add
      .rectangle(0, 0, BASE_WIDTH, BASE_HEIGHT, 0x2f1f4d, 0.6)
      .setOrigin(0, 0)
      .setInteractive();
    const cx = BASE_WIDTH / 2;
    const top = PANEL.y - PANEL.h / 2;
    const panel = kit.stretch('wish-bubble', cx, PANEL.y, PANEL.w, PANEL.h);
    const title = kit.text(cx, top + 38, t('result.title'), {
      fontSize: '18px',
      fontStyle: 'bold',
    });
    const stars = [0, 1, 2].map((i) =>
      kit.image(result.stars > i ? 'star-full' : 'star-empty', cx + (i - 1) * STAR_GAP, top + 82),
    );
    const coin = kit.image('coin', cx - 28, top + 124);
    const payout = kit.text(cx + 8, top + 124, t('result.payout', { coins: result.payout }), {
      fontSize: '16px',
      fontStyle: 'bold',
    });
    const next = kit.button({
      id: 'btn-primary',
      x: cx,
      y: top + 172,
      width: 150,
      label: t('result.next'),
      fontSize: 14,
      shadow: true,
      ledge: 4,
    });
    onTap(next.background, onNext, sinkOnPress(next.container));
    next.setEnabled(true);
    this.root = scene.add.container(0, 0, [
      dim,
      panel,
      title,
      ...stars,
      coin,
      payout,
      next.container,
    ]);
    this.root.setDepth(100);
  }

  destroy(): void {
    this.root.destroy();
  }
}
