import type Phaser from 'phaser';
import { keyOf, type Translate } from '../application/i18n';
import type { HubView } from '../application/hub-view';
import { defaultPaletteOf, type ArtManifest } from './art-manifest';
import { imageOf } from './assemble';
import { HUB_ROOM } from './hub-plan';
import { spriteOf } from './item-plan';
import { HUB_SCREEN, INK } from './layout';
import type { UiKit } from './ui-kit';

/** The top bar of the hub: the coins, and how far along the street the player is. */
export class HubBar {
  readonly root: Phaser.GameObjects.Container;
  private readonly coins: Phaser.GameObjects.Text;
  private readonly street: Phaser.GameObjects.Text;

  constructor(scene: Phaser.Scene, kit: UiKit, manifest: ArtManifest) {
    const { coins, street } = HUB_SCREEN;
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

    this.root = scene.add.container(0, 0, [
      pill(coins.x, coins.y, coins.w).container,
      kit.image('coin', coins.x - coins.w / 2 + 16, coins.y),
      this.coins,
      pill(street.x, street.y, street.w).container,
      iconImage,
      this.street,
    ]);
  }

  update(view: HubView, t: Translate): void {
    this.coins.setText(String(view.coins));
    this.street.setText(
      t(keyOf('hub.houseProgress'), { n: view.houseNumber, total: view.houseCount }),
    );
  }

  destroy(): void {
    this.root.destroy();
  }
}
