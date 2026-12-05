import Phaser from 'phaser';
import { atlasFor, type ArtAtlas, type ArtManifest } from '../art-manifest';
import { queueAtlas, startupAtlases } from '../asset-loader';
import { FX_ATLAS_ROOMS } from '../clean-fx';
import { PACKAGING_ROOM } from '../parcel-art';
import type { GameContext } from '../game-context';
import { BASE_HEIGHT, BASE_WIDTH, FONT_FAMILY, LOADING, RENDER_ZOOM } from '../layout';
import { markLoad } from '../load-marks';
import { FrameCamera } from '../frame-camera';
import { SceneKey } from '../scene-keys';
import type { HubSceneData, RoomSceneData } from '../scene-data';

const BAR = { x: BASE_WIDTH / 2, y: BASE_HEIGHT / 2 + 34, w: 160, h: 10 };
const TITLE_Y = BASE_HEIGHT / 2 - 14;

/**
 * Loads the atlases of the startup rooms (ui, portraits, hub) and, when the game opens into a room,
 * that room's atlas (Р7: the first launch opens into the bathroom of the first order); other atlases
 * come on demand, the sound after `game_ready` (SoundScene, Р6a).
 */
export class PreloadScene extends Phaser.Scene {
  constructor(private readonly context: GameContext) {
    super(SceneKey.Preload);
  }

  preload(): void {
    markLoad('preload-start');
    this.showProgress();
    const { manifest, root, session } = this.context;
    for (const atlas of startupAtlases(manifest)) queueAtlas(this.load, atlas, root);
    // The first scene leads into a room (see `create`): that room and what every room opens with
    // come now.
    const room = session.activeOrder
      ? session.activeOrder.activeRoom.roomType.id
      : session.ordersCompleted === 0
        ? (session.peekNextOrder()?.rooms[0]?.roomTypeId ?? null)
        : null;
    if (room !== null) {
      for (const atlas of roomOpeningAtlases(manifest, room)) queueAtlas(this.load, atlas, root);
    }
  }

  /**
   * Where the game opens. The very first launch flies from the house into the room (TZ: no tap
   * needed), an order in progress goes on in its room, anything else starts on the hub.
   */
  create(): void {
    markLoad('preload-done');
    const { session } = this.context;
    if (session.activeOrder) {
      const data: RoomSceneData = { from: 'cold', fromLoading: true };
      this.scene.start(SceneKey.Room, data);
      return;
    }
    const data: HubSceneData = {
      arrival: session.ordersCompleted === 0 ? 'intro' : 'cold',
      fromLoading: true,
    };
    this.scene.start(SceneKey.Hub, data);
  }

  /** The title and a bar that fills as the files come in; it takes over from the page's splash. */
  private showProgress(): void {
    // The loading screen is one colour: the camera's background is the backdrop beyond the frame.
    new FrameCamera(this, this.context.viewport, 'loading', () => undefined);
    this.cameras.main.setBackgroundColor(LOADING.color);
    this.add
      .text(BASE_WIDTH / 2, TITLE_Y, this.context.translate()('game.title'), {
        fontFamily: FONT_FAMILY,
        fontSize: '30px',
        fontStyle: 'bold',
        color: '#ffffff',
        shadow: { offsetX: 0, offsetY: 2, color: 'rgba(47,31,77,0.35)', fill: true },
        resolution: RENDER_ZOOM,
      })
      .setOrigin(0.5);
    const left = BAR.x - BAR.w / 2;
    const track = this.add.graphics();
    track
      .fillStyle(0x2f1f4d, 0.28)
      .fillRoundedRect(left, BAR.y - BAR.h / 2, BAR.w, BAR.h, BAR.h / 2);
    const fill = this.add.graphics();
    this.load.on(Phaser.Loader.Events.PROGRESS, (share: number) => {
      fill.clear();
      fill
        .fillStyle(0xffffff, 1)
        .fillRoundedRect(left, BAR.y - BAR.h / 2, Math.max(BAR.h, BAR.w * share), BAR.h, BAR.h / 2);
    });
    // The page's own splash goes once this scene has been drawn: no blank frame in between.
    this.game.events.once(Phaser.Core.Events.POST_RENDER, () => {
      document.getElementById('splash')?.remove();
    });
  }
}

/**
 * The lazy atlases a room asks for when it opens: its own, the drawn effects of the cleaning and the
 * packaging of the parcels. When the game opens straight into a room (the first launch flies there,
 * an order in progress goes on), the preload takes them too: the room is then ready the moment the
 * flight ends, not a round trip later (Р6a). Every room atlas is lazy since Р7 (the first order is
 * in the bathroom, a returning player may open on the hub).
 */
function roomOpeningAtlases(manifest: ArtManifest, room: string): ArtAtlas[] {
  return [room, ...FX_ATLAS_ROOMS, PACKAGING_ROOM].flatMap(
    (key) => atlasFor(manifest, key, manifest.defaultPalette) ?? [],
  );
}
