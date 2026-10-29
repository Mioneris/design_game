import type Phaser from 'phaser';
import { keyOf, type Translate } from '../application/i18n';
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

/** The top bar of the hub: the coins, how far along the street the player is, and the gear of the settings. */
export class HubBar {
  readonly root: Phaser.GameObjects.Container;
  private readonly coins: Phaser.GameObjects.Text;
  private readonly street: Phaser.GameObjects.Text;
  private readonly pips: Phaser.GameObjects.Graphics;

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

    this.root = scene.add.container(0, 0, [
      catalog.container,
      pill(coins.x, coins.y, coins.w).container,
      kit.image('coin', coins.x - coins.w / 2 + 16, coins.y),
      this.coins,
      pill(street.x, street.y, street.w).container,
      iconImage,
      this.street,
      this.pips,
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

  update(view: HubView, t: Translate): void {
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
