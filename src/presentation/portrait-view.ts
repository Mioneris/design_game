import type Phaser from 'phaser';
import type { FeelSettings } from '../application/feel';
import { keyOf, wishText, type Translate } from '../application/i18n';
import type { RoomView } from '../application/room-view';
import type { Emotion } from '../domain/ids';
import { buildPortrait } from './assemble';
import type { ArtManifest } from './art-manifest';
import { FONT_FAMILY, INK, RENDER_ZOOM, SCREEN } from './layout';
import { planPortrait } from './portrait-plan';
import type { UiKit } from './ui-kit';

/** The client: portrait with an emotion, a wish bubble beside it (STYLE §12). */
export class PortraitView {
  private readonly holder: Phaser.GameObjects.Container;
  private readonly text: Phaser.GameObjects.Text;
  private inner: Phaser.GameObjects.Container | null = null;
  private pop: Phaser.Tweens.Tween | null = null;
  private shown: Emotion | null = null;
  private replyText: Phaser.GameObjects.Text | null = null;
  private hopTween: Phaser.Tweens.Tween | null = null;

  constructor(
    private readonly scene: Phaser.Scene,
    kit: UiKit,
    private readonly manifest: ArtManifest,
    private readonly feel: FeelSettings,
  ) {
    const { portrait, bubble } = SCREEN;
    this.holder = scene.add.container(portrait.x, portrait.y).setScale(portrait.scale);
    kit.stretch('wish-bubble', bubble.x, bubble.y, bubble.w, bubble.h);
    kit.image('wish-tail', bubble.tail.x, bubble.tail.y).setAngle(90);
    this.text = scene.add
      .text(bubble.text.x, bubble.y, '', {
        fontFamily: FONT_FAMILY,
        fontSize: '12px',
        color: INK,
        resolution: RENDER_ZOOM,
        wordWrap: { width: bubble.text.w },
        lineSpacing: 1,
      })
      .setOrigin(0, 0.5);
  }

  /** Shows the client with `emotion`; `react` plays the pop (a reaction to a pick). */
  render(view: RoomView, emotion: Emotion, t: Translate, react: boolean): void {
    const wish = wishText(t, view.wishKey, view.wishStyleId, view.orderRoomTypeIds);
    this.text.setText(t('order.bubble', { name: t(keyOf(view.clientNameKey)), wish }));
    if (emotion !== this.shown || !this.inner) {
      this.inner?.destroy();
      const plan = planPortrait(this.manifest, view.portrait, emotion);
      this.inner = buildPortrait(this.scene, plan, 0, 0);
      this.holder.add(this.inner);
      this.shown = emotion;
    }
    if (react) this.react();
  }

  /**
   * The result: the face changes now, and after `delayMs` the bubble's wish gives way to the
   * client's reply, "Name: «reply»" like the wish (cross-fade over `fadeMs`).
   */
  reply(
    view: RoomView,
    emotion: Emotion,
    line: string,
    t: Translate,
    delayMs: number,
    fadeMs: number,
  ): void {
    this.render(view, emotion, t, false);
    const { bubble } = SCREEN;
    this.replyText?.destroy();
    const text = this.scene.add
      .text(
        bubble.text.x,
        bubble.y,
        t('order.bubble', { name: t(keyOf(view.clientNameKey)), wish: line }),
        {
          fontFamily: FONT_FAMILY,
          fontSize: '12.5px',
          fontStyle: '600',
          color: INK,
          resolution: RENDER_ZOOM,
          wordWrap: { width: bubble.text.w },
          lineSpacing: 1,
        },
      )
      .setOrigin(0, 0.5)
      .setAlpha(0);
    this.replyText = text;
    this.scene.tweens.add({ targets: this.text, alpha: 0, delay: delayMs, duration: fadeMs });
    this.scene.tweens.add({ targets: text, alpha: 1, delay: delayMs, duration: fadeMs });
  }

  /** The portrait jumps up by `px` and comes back (a lit star of the result). */
  hop(px: number, ms: number): void {
    const rest = SCREEN.portrait.y;
    this.hopTween?.stop();
    this.holder.setY(rest);
    this.hopTween = this.scene.tweens.add({
      targets: this.holder,
      y: rest - px,
      duration: ms / 2,
      yoyo: true,
      ease: 'Sine.easeOut',
      onComplete: () => this.holder.setY(rest),
    });
  }

  private react(): void {
    const rest = SCREEN.portrait.scale;
    this.pop?.stop();
    this.holder.setScale(rest);
    this.pop = this.scene.tweens.add({
      targets: this.holder,
      scale: rest * this.feel.get('reactScale'),
      duration: this.feel.get('reactDurationMs') / 2,
      yoyo: true,
      ease: 'Sine.easeOut',
      onComplete: () => this.holder.setScale(rest),
    });
  }

  destroy(): void {
    this.pop?.stop();
    this.hopTween?.stop();
    this.replyText?.destroy();
  }
}
