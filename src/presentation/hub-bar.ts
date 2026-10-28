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

/** The top bar of the hub: the coins, how far along the street the player is, and the gear of the settings. */
export class HubBar {
  readonly root: Phaser.GameObjects.Container;
  private readonly coins: Phaser.GameObjects.Text;
  private readonly street: Phaser.GameObjects.Text;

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

    this.root = scene.add.container(0, 0, [
      catalog.container,
      pill(coins.x, coins.y, coins.w).container,
      kit.image('coin', coins.x - coins.w / 2 + 16, coins.y),
      this.coins,
      pill(street.x, street.y, street.w).container,
      iconImage,
      this.street,
      kit.image('gear', settings.x, settings.y),
      hit,
    ]);
  }

  update(view: HubView, t: Translate): void {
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
