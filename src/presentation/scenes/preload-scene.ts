import Phaser from 'phaser';
import { queueAtlas, startupAtlases } from '../asset-loader';
import type { GameContext } from '../game-context';
import { BASE_HEIGHT, BASE_WIDTH, FONT_FAMILY, LOADING, RENDER_ZOOM } from '../layout';
import { SceneKey } from '../scene-keys';
import type { HubSceneData, RoomSceneData } from '../scene-data';

const BAR = { x: BASE_WIDTH / 2, y: BASE_HEIGHT / 2 + 34, w: 160, h: 10 };
const TITLE_Y = BASE_HEIGHT / 2 - 14;

/** Loads the atlases of the startup rooms (ui, living, portraits, hub) and the sounds; lazy atlases come on demand. */
export class PreloadScene extends Phaser.Scene {
  constructor(private readonly context: GameContext) {
    super(SceneKey.Preload);
  }

  preload(): void {
    this.showProgress();
    const { manifest, root, audio } = this.context;
    for (const atlas of startupAtlases(manifest)) queueAtlas(this.load, atlas, root);
    audio.queue(this.load);
  }

  /**
   * Where the game opens. The very first launch flies from the house into the room (TZ: no tap
   * needed), an order in progress goes on in its room, anything else starts on the hub.
   */
  create(): void {
    const { session, audio } = this.context;
    audio.startMusic();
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
    this.cameras.main
      .setZoom(RENDER_ZOOM)
      .centerOn(BASE_WIDTH / 2, BASE_HEIGHT / 2)
      .setBackgroundColor(LOADING.color);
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
