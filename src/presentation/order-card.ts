import { roomMark } from './room-mark';
import type Phaser from 'phaser';
import { keyOf, wishText, type Translate } from '../application/i18n';
import type { HubView } from '../application/hub-view';
import { buildPortrait } from './assemble';
import type { ArtManifest } from './art-manifest';
import { BASE_WIDTH, FONT_FAMILY, HUB_SCREEN, INK, RENDER_ZOOM } from './layout';
import { planPortrait } from './portrait-plan';
import { panelBelow } from './frame-bleed';
import { onTap, sinkOnPress, type UiKit } from './ui-kit';

/**
 * The order card at the bottom of the hub (TZ, «UI/UX → Хаб»): the client, what they wish, the
 * rooms, the reward and the button. At the end of the street it only says so.
 */
export class OrderCard {
  readonly root: Phaser.GameObjects.Container;
  private readonly body: Phaser.GameObjects.Container;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly kit: UiKit,
    private readonly manifest: ArtManifest,
    private readonly onStart: () => void,
  ) {
    const { card } = HUB_SCREEN;
    const background = kit.image('tray-bg', BASE_WIDTH / 2, card.top + card.h / 2);
    background.setDisplaySize(BASE_WIDTH, card.h);
    this.body = scene.add.container(0, 0);
    this.root = scene.add.container(0, 0, [
      background,
      // Over the panel's bottom outline: the cream goes on down a tall phone (Р8a).
      panelBelow(scene, background, card.top + card.h),
      this.body,
    ]);
  }

  render(view: HubView, t: Translate): void {
    this.body.removeAll(true);
    const { card: at } = HUB_SCREEN;
    const { card } = view;
    if (!card) {
      this.body.add(
        this.kit.text(at.message.x, at.message.y, t('hub.streetDone'), {
          fontSize: '17px',
          fontStyle: 'bold',
        }),
      );
      return;
    }
    const { kit, scene } = this;

    this.body.add(
      buildPortrait(
        scene,
        planPortrait(this.manifest, card.portrait, 'neutral'),
        at.portrait.x,
        at.portrait.y,
      ).setScale(at.portrait.scale),
    );
    this.body.add(
      kit
        .text(at.name.x, at.name.y, t(keyOf(card.clientNameKey)), {
          fontSize: '15px',
          fontStyle: 'bold',
        })
        .setOrigin(0, 0.5),
    );
    const wish = wishText(t, card.wishKey, card.wishStyleId, card.wishRoomTypeIds);
    this.body.add(
      scene.add
        .text(at.wish.x, at.wish.y, wish, {
          fontFamily: FONT_FAMILY,
          fontSize: '12px',
          color: INK,
          resolution: RENDER_ZOOM,
          wordWrap: { width: at.wish.w },
          lineSpacing: 1,
        })
        .setOrigin(0, 0.5),
    );

    let left = at.chips.left;
    for (const [index, roomTypeId] of card.roomTypeIds.entries()) {
      const state = card.roomStates[index] ?? 'next';
      const chip = kit.button({
        id: 'tab-off',
        x: left + at.chips.roomW / 2,
        y: at.chips.y,
        width: at.chips.roomW,
        label: t(keyOf(`room.${roomTypeId}`)),
        color: INK,
        fontSize: 11,
        ledge: 3,
      });
      if (card.roomTypeIds.length > 1) {
        if (state === 'next') chip.container.setAlpha(0.6);
        this.body.add(chip.container);
        this.body.add(roomMark(scene, state, left + 6, at.chips.y - 9));
      } else {
        this.body.add(chip.container);
      }
      left += at.chips.roomW + at.chips.gap;
    }
    if (card.trial) {
      const chip = kit.button({
        id: 'tab-on',
        x: left + at.chips.trialW / 2,
        y: at.chips.y,
        width: at.chips.trialW,
        label: t('hub.trial'),
        fontSize: 11,
        shadow: true,
      });
      this.body.add(chip.container);
    }

    this.body.add(kit.image('coin', at.reward.x - 16, at.reward.y));
    this.body.add(
      kit
        .text(at.reward.x + 4, at.reward.y, String(card.reward), {
          fontSize: '15px',
          fontStyle: 'bold',
        })
        .setOrigin(0, 0.5),
    );

    const start = kit.button({
      id: 'btn-primary',
      x: at.start.x,
      y: at.start.y,
      width: at.start.w,
      label: t(card.resume ? 'hub.continue' : 'hub.start'),
      fontSize: 15,
      shadow: true,
      ledge: 4,
    });
    onTap(start.background, this.onStart, sinkOnPress(start.container));
    start.setEnabled(true);
    this.body.add(start.container);
  }

  destroy(): void {
    this.root.destroy();
  }
}
