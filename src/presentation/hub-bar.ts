import type Phaser from 'phaser';
import { keyOf, type Translate } from '../application/i18n';
import type { GoalView } from '../application/goal';
import type { HubView } from '../application/hub-view';
import { defaultPaletteOf, type ArtManifest } from './art-manifest';
import { imageOf } from './assemble';
import { HUB_ROOM } from './hub-plan';
import { spriteOf } from './item-plan';
import { HUB_SCREEN, INK } from './layout';
import { onTap, sinkOnPress, type UiKit } from './ui-kit';

/** The catalog button hangs under the coin counter. */
const CATALOG_DY = 38;
/** The rooms of the house, one dot each, hang under the street counter. */
const PIPS_DY = 25;
const PIP_RADIUS = 5;
const PIP_GAP = 6;
const PIP_DONE = 0xffc93c;
const PIP_OPEN = 0xffffff;
/** The goal strip hangs under the catalog button: text over a progress bar (TZ, «Полоска цели»). */
const GOAL = { x: 6, y: 86, minW: 120, h: 34, bar: { dy: 22, h: 7, pad: 8 } };
/** Space between the number and the coin after it. */
const COIN_GAP = 4;
const GOAL_FILL = 0xffc93c;
const GOAL_DONE = 0x6fd16f;
const INK_HEX = 0x3a2f55;

/** The top bar of the hub: the coins, how far along the street the player is, and the gear of the settings. */
export class HubBar {
  readonly root: Phaser.GameObjects.Container;
  private readonly coins: Phaser.GameObjects.Text;
  private readonly street: Phaser.GameObjects.Text;
  private readonly pips: Phaser.GameObjects.Graphics;
  private readonly goalBar: Phaser.GameObjects.Graphics;
  private readonly goalText: Phaser.GameObjects.Text;
  /** The coin after the number of coins still missing. */
  private readonly goalCoin: Phaser.GameObjects.Image;

  constructor(
    scene: Phaser.Scene,
    kit: UiKit,
    manifest: ArtManifest,
    onSettings: () => void,
    onCatalog: () => void,
    t: Translate,
  ) {
    const { coins, street, settings } = HUB_SCREEN;
    const pill = (x: number, y: number, width: number) =>
      kit.button({ id: 'counter-pill', x, y, width, label: '', color: INK, ledge: 2 });
    const label = (x: number, y: number) =>
      kit.text(x, y - 1, '', { fontSize: '14px', fontStyle: 'bold' });

    this.coins = label(coins.x + 10, coins.y);
    this.street = label(street.x + 10, street.y);

    const icon = manifest.rooms[HUB_ROOM]?.assets['icon-house'];
    if (!icon) throw new Error('hub: no icon-house');
    const iconImage = imageOf(
      scene,
      spriteOf(manifest, HUB_ROOM, 'icon-house', icon, defaultPaletteOf(manifest, HUB_ROOM)),
    ).setPosition(street.x - street.w / 2 + 18, street.y - 1);
    scene.add.existing(iconImage);

    // The picture is 30 px; the touch area is a finger wide.
    const hit = scene.add.zone(settings.x, settings.y, settings.hit, settings.hit).setInteractive();
    onTap(hit, onSettings);

    const catalog = kit.button({
      id: 'btn-secondary',
      x: coins.x,
      y: coins.y + CATALOG_DY,
      width: coins.w,
      label: t(keyOf('hub.catalog')),
      fontSize: 12,
      color: INK,
      ledge: 4,
    });
    catalog.setEnabled(true);
    onTap(catalog.background, onCatalog, sinkOnPress(catalog.container));

    this.pips = scene.add.graphics();
    this.goalBar = scene.add.graphics();
    this.goalCoin = kit.image('coin', 0, GOAL.y + 10).setDisplaySize(15, 15);
    this.goalText = kit
      .text(GOAL.x + GOAL.bar.pad, GOAL.y + 10, '', { fontSize: '11px', fontStyle: 'bold' })
      .setOrigin(0, 0.5);

    this.root = scene.add.container(0, 0, [
      catalog.container,
      pill(coins.x, coins.y, coins.w).container,
      kit.image('coin', coins.x - coins.w / 2 + 16, coins.y),
      this.coins,
      pill(street.x, street.y, street.w).container,
      iconImage,
      this.street,
      this.pips,
      this.goalBar,
      this.goalText,
      this.goalCoin,
      kit.image('gear', settings.x, settings.y),
      hit,
    ]);
  }

  /** One dot per room of the shown house, gold for the rooms that are done. */
  private drawPips(done: number, total: number): void {
    const { street } = HUB_SCREEN;
    const width = total * 2 * PIP_RADIUS + (total - 1) * PIP_GAP;
    const left = street.x - width / 2 + PIP_RADIUS;
    this.pips.clear();
    for (let i = 0; i < total; i++) {
      const x = left + i * (2 * PIP_RADIUS + PIP_GAP);
      const y = street.y + PIPS_DY;
      this.pips
        .fillStyle(i < done ? PIP_DONE : PIP_OPEN, 1)
        .fillCircle(x, y, PIP_RADIUS)
        .lineStyle(2, 0x3a2f55, 1)
        .strokeCircle(x, y, PIP_RADIUS);
    }
  }

  /** The strip of the goal: how far the coins are from the nearest purchase; nothing when all is bought. */
  private drawGoal(goal: GoalView | null, t: Translate): void {
    const g = this.goalBar;
    g.clear();
    this.goalText.setVisible(goal !== null);
    this.goalCoin.setVisible(false);
    if (!goal) return;
    const name = t(keyOf(`goal.${goal.kind}`), { name: goalName(goal, t) });
    this.goalText.setText(
      goal.affordable
        ? t(keyOf('hub.goalReady'), { name })
        : t(keyOf('hub.goal'), { n: goal.remaining }),
    );
    // The strip is as wide as its line (text, and the coin after the number), whatever the font gives.
    const coin = goal.affordable ? 0 : COIN_GAP + this.goalCoin.displayWidth;
    const w = Math.max(GOAL.minW, 2 * GOAL.bar.pad + this.goalText.width + coin);
    this.goalCoin
      .setVisible(!goal.affordable)
      .setX(this.goalText.x + this.goalText.width + COIN_GAP + this.goalCoin.displayWidth / 2);
    g.fillStyle(0xffffff, 0.88)
      .fillRoundedRect(GOAL.x, GOAL.y, w, GOAL.h, 10)
      .lineStyle(2, INK_HEX, 1)
      .strokeRoundedRect(GOAL.x, GOAL.y, w, GOAL.h, 10);
    const left = GOAL.x + GOAL.bar.pad;
    const width = w - 2 * GOAL.bar.pad;
    const top = GOAL.y + GOAL.bar.dy;
    g.fillStyle(0xe4dff0, 1).fillRoundedRect(left, top, width, GOAL.bar.h, 3.5);
    if (goal.progress > 0) {
      g.fillStyle(goal.affordable ? GOAL_DONE : GOAL_FILL, 1).fillRoundedRect(
        left,
        top,
        Math.max(GOAL.bar.h, width * goal.progress),
        GOAL.bar.h,
        3.5,
      );
    }
    g.lineStyle(1.5, INK_HEX, 1).strokeRoundedRect(left, top, width, GOAL.bar.h, 3.5);
  }

  update(view: HubView, t: Translate, goal: GoalView | null = null): void {
    this.drawGoal(goal, t);
    this.drawPips(view.roomsDone, view.roomsTotal);
    this.coins.setText(String(view.coins));
    // A street with no end counts houses; a finite one shows how far along it the player is.
    this.street.setText(
      view.houseCount === null
        ? t(keyOf('hub.houseNumber'), { n: view.houseNumber })
        : t(keyOf('hub.houseProgress'), { n: view.houseNumber, total: view.houseCount }),
    );
  }

  destroy(): void {
    this.root.destroy();
  }
}

/** What the goal is called: the style or the theme by name. */
function goalName(goal: GoalView, t: Translate): string {
  if (goal.kind === 'variant') return goal.id;
  return t(keyOf(`${goal.kind === 'style' ? 'style' : 'theme'}.${goal.id}`));
}
