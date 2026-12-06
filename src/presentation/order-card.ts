import { roomMark } from './room-mark';
import type Phaser from 'phaser';
import { keyOf, wishText, type Translate } from '../application/i18n';
import type { HubView } from '../application/hub-view';
import { buildPortrait } from './assemble';
import type { ArtManifest } from './art-manifest';
import { chipLefts, type HubGrid } from './hub-grid';
import { FONT_FAMILY, INK, RENDER_ZOOM } from './layout';
import { planPortrait } from './portrait-plan';
import { panelBelow } from './frame-bleed';
import { onTap, sinkOnPress, type UiKit } from './ui-kit';

/**
 * The order card of the hub (TZ, «UI/UX → Хаб»): the client, what they wish, the rooms, the reward
 * and the button. At the end of the street it only says so. Portrait: the bottom panel across the
 * frame; landscape (Р8b, STYLE §21.2): a panel on the right, its lines centred.
 */
export class OrderCard {
  readonly root: Phaser.GameObjects.Container;
  private readonly body: Phaser.GameObjects.Container;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly kit: UiKit,
    private readonly manifest: ArtManifest,
    private readonly onStart: () => void,
    private readonly grid: HubGrid,
  ) {
    const { panel } = grid.card;
    this.body = scene.add.container(0, 0);
    if (panel.kind === 'bubble') {
      const background = kit.stretch('wish-bubble', panel.x, panel.y, panel.w, panel.h);
      this.root = scene.add.container(0, 0, [background, this.body]);
      return;
    }
    const background = kit.image('tray-bg', panel.x, panel.y);
    background.setDisplaySize(panel.w, panel.h);
    this.root = scene.add.container(0, 0, [
      background,
      // Over the panel's bottom outline: the cream goes on down a tall phone (Р8a).
      panelBelow(scene, background, panel.y + panel.h / 2),
      this.body,
    ]);
  }

  render(view: HubView, t: Translate): void {
    this.body.removeAll(true);
    const at = this.grid.card;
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
        .setOrigin(at.name.align === 'left' ? 0 : 0.5, 0.5),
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
          align: at.wish.align,
        })
        .setOrigin(at.wish.align === 'left' ? 0 : 0.5, 0.5),
    );

    const widths = [
      ...card.roomTypeIds.map(() => at.chips.roomW),
      ...(card.trial ? [at.chips.trialW] : []),
    ];
    const lefts = chipLefts(at.chips, widths);
    for (const [index, roomTypeId] of card.roomTypeIds.entries()) {
      const left = lefts[index] ?? 0;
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
    }
    if (card.trial) {
      const left = lefts[card.roomTypeIds.length] ?? 0;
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
