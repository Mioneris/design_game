import Phaser from 'phaser';
import { showAd } from '../../application/ad-outcome';
import type { HubView } from '../../application/hub-view';
import { keyOf } from '../../application/i18n';
import type { SlotId } from '../../domain/ids';
import { Animator } from '../animate';
import { atlasFor, atlasTextureKey } from '../art-manifest';
import { AssetLoader, queueAtlas } from '../asset-loader';
import { Effects } from '../effects';
import { LightWave } from '../light-wave';
import { ThemeGift } from '../theme-gift';
import type { GameContext } from '../game-context';
import { HubBar } from '../hub-bar';
import {
  BACKGROUND_TILE_WIDTH,
  giftPoint,
  HUB_ROOM,
  hubDisplayOf,
  planHub,
  scenePaletteOf,
  themeColors,
} from '../hub-plan';
import { HubBackdrop, HubHouse } from '../hub-world';
import type { ThemeId } from '../../domain/ids';
import { LOADING } from '../layout';
import { hubBackdropTiles, worldToFrame, type HubGrid } from '../hub-grid';
import type { Size } from '../viewport-math';
import { Note } from '../note';
import { bindSaveAlert } from '../save-alert';
import { OrderCard } from '../order-card';
import { orderAtlasKeys, roomAtlasKeys } from '../room-plan';
import { markLoad } from '../load-marks';
import { FrameCamera } from '../frame-camera';
import { FRAME_BLEED, bleedRect } from '../frame-bleed';
import { SceneKey } from '../scene-keys';
import { CatalogSheet } from '../catalog-sheet';
import { styleSwatches } from '../style-swatches';
import { catalogParcels } from '../parcel-art';
import { SettingsPanel } from '../settings-panel';
import type { HubArrival, HubSceneData, RoomSceneData } from '../scene-data';
import {
  focusTransform,
  IDENTITY,
  lerpTransform,
  uiAlpha,
  veilAlpha,
  type Transform,
} from '../transition';
import { UiKit, onTap } from '../ui-kit';

/** The next house stands one background tile to the right: the camera slides one tile along the street. */
const PAN_DX = BACKGROUND_TILE_WIDTH;

const VEIL_DEPTH = 1000;

const hex = (css: string): number => Phaser.Display.Color.HexStringToColor(css).color;

/** The scene of the hub in one theme: the ground, the backdrop and the house (or two, while the street pans). */
interface HubWorld {
  readonly theme: ThemeId;
  readonly root: Phaser.GameObjects.Container;
  readonly backdrop: HubBackdrop;
  readonly houses: HubHouse[];
}

/**
 * The hub: the house of the order seen from the street (TZ, «Мир и уровни»). It draws what the
 * session says (`hubView`) and sends one command, "start the order"; the camera then rides into the
 * window of the room and the room scene takes over. No game rules here.
 */
export class HubScene extends Phaser.Scene {
  private arrival: HubArrival = 'cold';
  private finishedHouse: HubSceneData['finishedHouse'];
  /** Р7: "Next order" on the result: the hub rides on into the next order's window by itself. */
  private nextOrder = false;
  private closedSlot: SlotId | undefined;
  private busy = false;
  /** The interstitial before a new order is on (Р7): the hub waits for it (audits tell it apart). */
  private adBusy = false;
  /** The room of the card has been asked for (once per showing of the hub). */
  private prefetched = false;

  private animator!: Animator;
  private effects!: Effects;
  private stage!: Phaser.GameObjects.Container;
  private world!: HubWorld;
  private overlay!: Phaser.GameObjects.Container;
  /** A theme is arriving (gift, ring of light): the hub takes no taps meanwhile. */
  private themeBusy = false;
  private gift: ThemeGift | null = null;
  /** The house the order card is about: the one whose window the zoom rides into. */
  private current!: HubHouse;
  private view!: HubView;
  private bar!: HubBar;
  private card!: OrderCard;
  private settingsPanel: SettingsPanel | null = null;
  private catalogSheet: CatalogSheet | null = null;
  private reopenSettings = false;
  private fromLoading = false;
  private veil!: Phaser.GameObjects.Rectangle;
  private note!: Note;
  /** The camera on the frame in the middle of the window (Р8a). */
  private frameCamera!: FrameCamera;
  /** The hub's grid and frame in the screen's mode (Р8b). */
  private grid!: HubGrid;
  private frame!: Size;
  /** The window changed mode while the hub was busy: it is rebuilt once it is idle (Р8b). */
  private rebuildPending = false;

  constructor(private readonly context: GameContext) {
    super(SceneKey.Hub);
  }

  init(data?: Partial<HubSceneData>): void {
    this.arrival = data?.arrival ?? 'cold';
    this.finishedHouse = data?.finishedHouse;
    this.nextOrder = data?.nextOrder ?? false;
    this.closedSlot = data?.closedSlot;
    this.reopenSettings = data?.settingsOpen ?? false;
    this.fromLoading = data?.fromLoading ?? false;
    this.settingsPanel = null;
    this.catalogSheet = null;
    this.busy = false;
    this.adBusy = false;
    this.prefetched = false;
    this.themeBusy = false;
    this.gift = null;
    this.rebuildPending = false;
  }

  /**
   * The facade parts of a house are built in its palette, and every palette but the first house's
   * is a lazy atlas (STYLE §14.7): the hub loads those of the houses it is about to show.
   */
  preload(): void {
    const { session, manifest, root, hubLayout } = this.context;
    const palettes = new Set([session.hubView().facadePalette]);
    if (this.arrival === 'result' && this.finishedHouse) {
      palettes.add(session.hubView(this.finishedHouse).facadePalette);
    }
    // In a world theme the whole scene is the theme's atlas of that facade palette (STYLE §17).
    for (const facade of palettes) {
      const palette = scenePaletteOf(manifest, hubLayout, session.theme, facade);
      const atlas = atlasFor(manifest, HUB_ROOM, palette, 'facade');
      if (atlas && !this.textures.exists(atlasTextureKey(atlas.key))) {
        queueAtlas(this.load, atlas, root);
      }
    }
  }

  create(): void {
    markLoad('hub');
    const { session, manifest, feel, runtime, hubLayout, platform } = this.context;
    this.frameCamera = new FrameCamera(this, this.context.viewport, 'hub', () =>
      this.requestRebuild(),
    );
    this.grid = this.frameCamera.layout.hub;
    this.frame = this.frameCamera.layout.frame;
    const camera = this.cameras.main;
    const colors = themeColors(manifest, hubLayout, session.theme);
    camera.setBackgroundColor(colors.field);
    // From the result the hub comes up out of a fade to white (the room's last picture was faded out).
    if (this.arrival === 'result') camera.fadeIn(300, 255, 255, 255);
    if (this.fromLoading) camera.fadeIn(LOADING.fadeMs, ...LOADING.rgb);

    this.animator = new Animator(this, feel);
    this.effects = new Effects(this, feel);
    const kit = new UiKit(this, manifest);
    const t = this.context.translate();

    this.view = session.hubView();
    const shown =
      this.arrival === 'result' && this.finishedHouse
        ? session.hubView(this.finishedHouse)
        : this.view;
    // The street moves on when the house just finished is not the one the street is at now.
    const panning = this.arrival === 'result' && shown.houseId !== this.view.houseId;

    this.stage = this.add.container(0, 0);
    this.world = this.buildWorld(shown, panning ? this.view : null, session.theme);
    this.stage.add(this.world.root);
    this.overlay = this.add.container(0, 0);
    this.stage.add(this.overlay);
    const next = panning ? (this.world.houses[1] ?? null) : null;
    this.current = next ?? (this.world.houses[0] as HubHouse);

    this.bar = new HubBar(
      this,
      kit,
      manifest,
      () => this.openSettings(),
      () => this.openCatalog(),
      t,
      this.grid,
    );
    this.bar.update(this.view, t, session.goalView());
    this.card = new OrderCard(this, kit, manifest, () => void this.start(), this.grid);
    this.card.render(this.view, t);
    this.bindMark();

    this.note = new Note(this, kit, this.grid.note.x, this.grid.note.y);
    const unsubscribeSaveAlert = bindSaveAlert(session, this.note, this.context.translate);
    this.veil = bleedRect(this, hex(colors.veil), 1, this.frame).setAlpha(0).setDepth(VEIL_DEPTH);

    // A new language rebuilds the hub, with the settings panel still open if it was.
    let language = runtime.current.language;
    const unsubscribeRuntime = runtime.subscribe((state) => {
      if (state.language === language) return;
      language = state.language;
      this.scene.restart({ arrival: 'cold', settingsOpen: this.settingsPanel !== null });
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      unsubscribeRuntime();
      unsubscribeSaveAlert();
      this.settingsPanel?.destroy();
      this.catalogSheet?.destroy();
      this.animator.destroy();
      this.effects.destroy();
      this.gift?.destroy();
      this.destroyWorld(this.world);
    });

    this.enter(shown, next !== null);
    if (this.reopenSettings) this.openSettings();
    this.reportOpened();
    // The room of the order on the card loads while the player looks at the hub (Р7: every room
    // atlas is lazy), so the tap rides straight in: once the hub is idle (`settled`), so that the
    // decoding does not stretch its own moves. On the way to the next order and between two rooms
    // the ride itself loads it (`zoomIn`, `flyBetween`); the first launch's preload has it already.
    // One loader (this scene's) for all of it: an atlas is never asked for twice at once.
    if (this.arrival === 'cold') this.settled();
    // Same as the room: the platform learns the game can be tapped once the first frame is drawn.
    // The first launch flies on into the room, which says it itself.
    if (this.arrival !== 'intro') {
      this.game.events.once(Phaser.Core.Events.POST_RENDER, () => platform.gameReady());
    }
  }

  override update(_time: number, delta: number): void {
    if (!this.world) return;
    if (this.rebuildPending && !this.busy && !this.themeBusy) {
      this.rebuildPending = false;
      if (this.frameCamera.stale) this.rebuild();
      return;
    }
    this.world.backdrop.update(delta);
    for (const house of this.world.houses) house.update(delta);
  }

  // --- the world in a theme ---

  /**
   * The ground, the sky with its decor and the house (and, while the street pans, the next house
   * beside it) drawn in `theme`. A world is one container, so the ring of light can lay a second
   * one over it and show it through a mask.
   */
  private buildWorld(shown: HubView, next: HubView | null, theme: ThemeId): HubWorld {
    const { manifest, feel, hubLayout } = this.context;
    const display = (view: HubView) => ({ ...hubDisplayOf(view), theme });
    const planShown = planHub(manifest, hubLayout, display(shown));
    const { dx, dy } = this.grid.world;
    const tiles = hubBackdropTiles(
      this.frame,
      dx,
      BACKGROUND_TILE_WIDTH,
      FRAME_BLEED,
      next !== null,
    );
    const backdrop = new HubBackdrop(this, planShown.behind, tiles, feel);
    // The field under everything, out to the bleed on both sides and down (Р8a: the whole window).
    const ground = this.add
      .rectangle(
        -FRAME_BLEED - dx,
        0,
        this.frame.width + PAN_DX + 2 * FRAME_BLEED,
        this.frame.height - dy + FRAME_BLEED,
        hex(themeColors(manifest, hubLayout, theme).field),
      )
      .setOrigin(0, 0);
    const houses = [new HubHouse(this, planShown, 0, this.animator, feel)];
    if (next) {
      houses.push(
        new HubHouse(
          this,
          planHub(manifest, hubLayout, display(next)),
          PAN_DX,
          this.animator,
          feel,
        ),
      );
    }
    // The world is drawn on portrait's plan and moved as a whole by the grid (Р8b: +84, +8).
    const root = this.add.container(dx, dy, [
      ground,
      backdrop.container,
      ...houses.map((h) => h.container),
    ]);
    return { theme, root, backdrop, houses };
  }

  private destroyWorld(world: HubWorld): void {
    world.backdrop.destroy();
    for (const house of world.houses) house.destroy();
    world.root.destroy();
  }

  // --- a theme arrives (Ф11d) ---

  /** The atlas the scene of a theme is drawn from, and the effects it borrows from the cleaning. */
  private async loadTheme(theme: ThemeId): Promise<void> {
    const { manifest, hubLayout, root } = this.context;
    const palette = scenePaletteOf(manifest, hubLayout, theme, this.view.facadePalette);
    const atlas = atlasFor(manifest, HUB_ROOM, palette, 'facade');
    const loader = new AssetLoader(this, manifest, root);
    if (atlas) await loader.ensure([atlas.key]);
    // The «пуф» of the gift comes from the cleaning's atlas; the gift goes on without it.
    await loader.ensure(['clean']).catch(() => undefined);
  }

  /** The atlas of a theme the hub has left is freed (the day's own atlases stay: they are the start). */
  private releaseTheme(theme: ThemeId): void {
    const { manifest, hubLayout } = this.context;
    if (!manifest.rooms[HUB_ROOM]?.themes?.[theme]) return;
    const palette = scenePaletteOf(manifest, hubLayout, theme, this.view.facadePalette);
    const atlas = atlasFor(manifest, HUB_ROOM, palette, 'facade');
    const key = atlas && atlasTextureKey(atlas.key);
    if (key && this.textures.exists(key)) this.textures.remove(key);
  }

  /**
   * The catalog is closed on a theme: a bought one comes as a gift (falls, is unpacked, the ring of
   * light turns the world), one the player already has only gets the ring.
   */
  private async receiveTheme(theme: ThemeId, how: 'bought' | 'switched'): Promise<void> {
    if (this.themeBusy || theme === this.world.theme) return;
    this.themeBusy = true;
    this.busy = true;
    const { feel } = this.context;
    try {
      await this.loadTheme(theme);
      if (how === 'switched') {
        await this.lightWave(theme, feel.get('themeSwitchMs'));
      } else {
        await this.unwrapGift(theme);
      }
    } catch (error) {
      // The theme's atlas did not come: the scene starts again and asks for it itself.
      console.error(error);
      this.scene.restart({ arrival: 'cold' });
      return;
    }
    this.themeBusy = false;
    this.busy = false;
  }

  private unwrapGift(theme: ThemeId): Promise<void> {
    const { manifest, hubLayout, feel, audio } = this.context;
    const palette = scenePaletteOf(manifest, hubLayout, theme, this.view.facadePalette);
    return new Promise((resolve) => {
      const gift = new ThemeGift(this, this.overlay, {
        manifest,
        palette,
        feel,
        audio,
        at: this.toFrame(giftPoint(hubLayout)),
        burst: (x, y) => this.effects.burst(x, y),
      });
      this.gift = gift;
      gift.start({
        onOpened: () => {
          void this.lightWave(theme, feel.get('themeWaveMs')).then(() =>
            gift.vanish(() => {
              this.gift = null;
              resolve();
            }),
          );
        },
      });
    });
  }

  /**
   * The ring of light: from the gift's place a circle spreads over the screen; inside it the world
   * is in the new theme, outside in the old (a mask on the new world, T20). Then the old world and
   * its atlas go.
   */
  private async lightWave(theme: ThemeId, ms: number): Promise<void> {
    const { manifest, hubLayout, audio } = this.context;
    const next = this.buildWorld(this.view, null, theme);
    this.stage.add(next.root);
    this.stage.bringToTop(this.overlay);
    const colors = themeColors(manifest, hubLayout, theme);
    const wave = new LightWave(
      this,
      next.root,
      this.overlay,
      this.toFrame(giftPoint(hubLayout)),
      hex(colors.veil),
      this.frameCamera.visible,
    );
    wave.begin();
    audio.play('houseDone');
    await this.tween(0, 1, ms, 'Sine.easeInOut', (p) => wave.setProgress(p));
    wave.end();

    const old = this.world;
    this.world = next;
    this.current = next.houses[0] as HubHouse;
    this.destroyWorld(old);
    this.releaseTheme(old.theme);
    this.cameras.main.setBackgroundColor(colors.field);
    this.veil.setFillStyle(hex(colors.veil));
    this.bindMark();
  }

  // --- how the scene is entered ---

  private enter(shown: HubView, panning: boolean): void {
    const { feel } = this.context;
    switch (this.arrival) {
      case 'intro':
        this.setUiAlpha(0);
        this.busy = true;
        this.time.delayedCall(feel.get('hubIntroHoldMs'), () => this.zoomIn(false));
        return;
      case 'room':
        this.busy = true;
        this.zoomOut();
        return;
      case 'between':
        this.busy = true;
        this.setUiAlpha(0);
        void this.flyBetween();
        return;
      case 'result':
        this.busy = true;
        this.setUiAlpha(0);
        this.celebrate(shown, panning);
        return;
      case 'panned':
        this.busy = true;
        this.setUiAlpha(0);
        this.fadeUiIn();
        return;
      default:
    }
  }

  /** The finished house shows its new window; if the street moves on, the camera follows it. */
  private celebrate(shown: HubView, panning: boolean): void {
    const { feel } = this.context;
    const house = this.world.houses[0] as HubHouse;
    const done = shown.windows.flatMap((w, slot) => (w.state === 'done' ? [slot] : []));
    this.context.audio.play(shown.windows.every((w) => w.state === 'done') ? 'houseDone' : 'coin');
    done.forEach((slot, index) =>
      this.time.delayedCall(index * 120, () => {
        const at = house.windowCenters[slot];
        if (at) this.burstAt(at);
        house.popWindow(slot);
      }),
    );
    // A finished house says so before the street moves on to the next one (TZ, «Мир и уровни»).
    const houseDone = shown.windows.every((w) => w.state === 'done');
    // On the way to the next order (Р7) the window is seen for as long as between two rooms.
    let hold = feel.get(this.nextOrder && !panning ? 'roomFlightHoldMs' : 'hubFinishedHoldMs');
    if (houseDone) {
      const t = this.context.translate();
      const lines = [t(keyOf('hub.houseDone'), { n: shown.houseNumber })];
      if (panning) lines.push(t(keyOf('hub.houseNext'), { next: shown.houseNumber + 1 }));
      this.note.show(lines, feel.get('houseBannerMs'));
      hold = Math.max(hold, feel.get('houseBannerMs'));
    }
    this.time.delayedCall(hold, () => {
      if (panning) this.pan();
      else if (this.nextOrder) this.beginNextOrder();
      else this.fadeUiIn();
    });
  }

  private pan(): void {
    this.context.audio.play('zoom');
    this.tween(0, 1, this.context.feel.get('hubPanMs'), 'Cubic.easeInOut', (p) => {
      this.stage.x = -PAN_DX * p;
    }).then(() => this.scene.restart({ arrival: 'panned' }));
  }

  // --- the window of the order ---

  /** Where the camera ends up when the window of a room fills the middle of the screen (default: the room being played). */
  private windowTransform(slot = this.view.markSlot ?? 0): Transform {
    const glass = this.current.windowCenters[slot];
    const center = glass
      ? this.toFrame(glass)
      : { x: this.frame.width / 2, y: this.frame.height / 2 };
    return focusTransform(center, this.grid.focus, this.context.feel.get('hubZoomScale'));
  }

  /** Rides into the window; `withUi` says whether there is a card to fade out. */
  private zoomIn(withUi: boolean): void {
    markLoad('hub-zoom');
    const { feel } = this.context;
    const target = this.windowTransform();
    this.busy = true;
    this.context.audio.play('zoom');
    // The room's atlases load during the ride (every room atlas is lazy since Р7).
    const loading = this.prepareNextRoom();
    void this.tween(0, 1, feel.get('hubZoomMs'), 'Sine.easeInOut', (p) =>
      this.applyZoom(target, p, withUi),
    ).then(async () => {
      await loading;
      const data: RoomSceneData = { from: 'hub' };
      this.scene.start(SceneKey.Room, data);
    });
  }

  /** Comes out of the window: the reverse of `zoomIn`, starting under the veil. */
  private zoomOut(): void {
    const { feel } = this.context;
    const target = this.windowTransform();
    this.applyZoom(target, 1, true);
    this.context.audio.play('zoom');
    void this.tween(1, 0, feel.get('hubZoomMs'), 'Sine.easeInOut', (p) =>
      this.applyZoom(target, p, true),
    ).then(() => {
      this.busy = false;
      this.settled();
    });
  }

  // --- between the rooms of an order (Ф10.4) ---

  /**
   * "Done" in the first room of two: the camera comes out of its window to the house, the window
   * takes the look of the finished room in plain view, then the camera rides into the window of the
   * next room. The atlases of that room load meanwhile (and, when the dev switch says so, those of
   * the closed room are freed: one room in memory).
   */
  private async flyBetween(): Promise<void> {
    const { feel, audio, session, manifest, hubLayout } = this.context;
    const house = this.world.houses[0] as HubHouse;
    const closed =
      session.street.currentHouse()?.slots.findIndex((s) => s.id === this.closedSlot) ?? -1;
    const next = this.view.markSlot ?? 0;
    const loading = this.prepareNextRoom();

    // The house is drawn with the finished window; until the cue the window still looks as it did.
    const finishedSprite = planHub(manifest, hubLayout, hubDisplayOf(this.view)).windows[closed];
    const waiting = planHub(manifest, hubLayout, {
      ...hubDisplayOf(this.view),
      windows: this.view.windows.map((w, i) => (i === closed ? { state: 'open', look: null } : w)),
    }).windows[closed];
    if (waiting) house.setWindow(closed, waiting);

    const from = this.windowTransform(closed);
    this.applyZoom(from, 1, false);
    audio.play('zoom');
    await this.tween(1, 0, feel.get('hubZoomMs'), 'Sine.easeInOut', (p) =>
      this.applyZoom(from, p, false),
    );

    if (finishedSprite) house.setWindow(closed, finishedSprite);
    const at = house.windowCenters[closed];
    if (at) this.burstAt(at);
    house.popWindow(closed);
    audio.play('coin');
    this.freeClosedRoom();
    await this.wait(feel.get('roomFlightHoldMs'));

    const target = this.windowTransform(next);
    audio.play('zoom');
    await this.tween(0, 1, feel.get('roomFlightRideMs'), 'Sine.easeInOut', (p) =>
      this.applyZoom(target, p, false),
    );
    await loading;
    const data: RoomSceneData = { from: 'hub' };
    this.scene.start(SceneKey.Room, data);
  }

  /**
   * The atlases of the room the card leads into: the order in progress (all it draws), or the next
   * one (its room in the default palette and in each style it can show: open, or its trial). A
   * failure is left to the room scene, which asks again.
   */
  private async prefetchNextRoom(): Promise<void> {
    const { session, manifest, content, root } = this.context;
    if (session.activeOrder) return this.prepareNextRoom();
    const order = session.peekNextOrder();
    if (!order) return;
    const keys = orderAtlasKeys(manifest, content, order, (s) =>
      session.catalog.isStyleUnlocked(s),
    );
    try {
      await new AssetLoader(this, manifest, root).ensure(keys);
    } catch (error) {
      console.error(error);
    }
  }

  /** Loads the atlases of the room to come; a failure is left to the room scene, which asks again. */
  private async prepareNextRoom(): Promise<void> {
    const { session, manifest, content, root } = this.context;
    const active = session.activeOrder;
    if (!active) return;
    try {
      const view = session.roomView(active.activeSlot);
      await new AssetLoader(this, manifest, root).ensure(roomAtlasKeys(manifest, content, view));
    } catch (error) {
      console.error(error);
    }
  }

  /**
   * One room in memory: the atlases the closed room drew from go, except those the next room uses
   * too. Off by default (a dev switch): nobody has measured the phone yet.
   */
  private freeClosedRoom(): void {
    const { feel, session, manifest, content } = this.context;
    const active = session.activeOrder;
    if (!feel.get('unloadClosedRoom') || !active || !this.closedSlot) return;
    const keysOf = (slot: SlotId): Set<string> =>
      roomAtlasKeys(manifest, content, session.roomView(slot));
    const keep = keysOf(active.activeSlot);
    for (const key of keysOf(this.closedSlot)) {
      const texture = atlasTextureKey(key);
      if (!keep.has(key) && this.textures.exists(texture)) this.textures.remove(texture);
    }
  }

  private wait(ms: number): Promise<void> {
    return new Promise((resolve) => this.time.delayedCall(Math.max(1, ms), resolve));
  }

  private applyZoom(target: Transform, progress: number, withUi: boolean): void {
    const at = lerpTransform(IDENTITY, target, progress);
    this.stage.setPosition(at.x, at.y).setScale(at.scale);
    this.veil.setAlpha(veilAlpha(progress, this.context.feel.get('hubVeilFrom')));
    this.setUiAlpha(withUi ? uiAlpha(progress) : 0);
  }

  // --- commands and bits ---

  /** Analytics (Р6c): the hub as a step of the funnel; restarts and the street's moves are not. */
  private reportOpened(): void {
    const { progress } = this.context;
    // After "Next order" the hub is only passed through on the way to the next room (Р7).
    if (this.arrival === 'result' && !this.nextOrder) progress.hubOpened('result');
    else if (this.arrival === 'room') progress.hubOpened('back');
    else if (this.fromLoading) progress.hubOpened('start');
  }

  /**
   * The card or the mark was tapped: the order in progress goes on, or a new one starts. Before a new
   * one an interstitial is asked for (Р7: when the player has tapped to start, before the room; no
   * counter of ours, S7). The save is written before it (`SavingAds`); a failed ad changes nothing.
   */
  private async start(): Promise<void> {
    if (this.busy) return;
    const { session, ads, progress } = this.context;
    // Before the order starts: the tracker reports a new order, not the one in progress.
    progress.nextOrderTapped();
    if (session.interstitialDue) {
      this.busy = true;
      this.adBusy = true;
      await showAd(() => ads.showInterstitial());
      this.adBusy = false;
      this.busy = false;
      if (!this.scene.isActive()) return;
    }
    const order = session.startOrder();
    if (!order) return;
    this.zoomIn(true);
  }

  /** After "Next order" on the result (its ad is over): the next order starts, the camera rides in. */
  private beginNextOrder(): void {
    if (!this.context.session.startOrder()) {
      this.fadeUiIn();
      return;
    }
    this.zoomIn(false);
  }

  private openSettings(): void {
    if (this.busy || this.settingsPanel) return;
    const { audio, session, runtime } = this.context;
    audio.play('tap');
    this.settingsPanel = new SettingsPanel({
      scene: this,
      kit: new UiKit(this, this.context.manifest),
      t: this.context.translate(),
      audio,
      settings: () => session.settings,
      language: () => runtime.current.language,
      onChange: (patch) => session.updateSettings(patch),
      onClose: () => {
        this.settingsPanel?.destroy();
        this.settingsPanel = null;
      },
      frame: this.frame,
      place: this.grid.settingsPlace,
    });
  }

  private openCatalog(): void {
    if (this.busy || this.settingsPanel || this.catalogSheet) return;
    const { audio, session } = this.context;
    audio.play('tap');
    this.context.progress.catalogOpened('hub');
    this.catalogSheet = new CatalogSheet({
      scene: this,
      kit: new UiKit(this, this.context.manifest),
      t: this.context.translate(),
      audio,
      parcels: catalogParcels(this, this.context),
      view: (focus) => session.catalogView(focus),
      onBuyStyle: (id) => session.purchaseStyle(id),
      onBuyVariant: (id) => session.purchaseVariant(id),
      world: {
        onBuy: (id) => session.purchaseTheme(id),
        onSelect: (id) => session.selectTheme(id),
        onChosen: (id, how) => void this.receiveTheme(id, how),
        swatch: (id) => hex(themeColors(this.context.manifest, this.context.hubLayout, id).field),
      },
      onChange: () => this.refreshAfterPurchase(),
      onClose: () => {
        this.catalogSheet?.destroy();
        this.catalogSheet = null;
      },
      frame: this.frame,
      place: this.grid.catalogPlace,
      landscape: this.grid.catalogLandscape,
      swatches: (style) => styleSwatches(this.context.manifest, style),
    });
  }

  /** The coins went down and the next order may now be a different one (its style is open). */
  private refreshAfterPurchase(): void {
    const t = this.context.translate();
    this.view = this.context.session.hubView();
    this.bar.update(this.view, t, this.context.session.goalView());
    this.card.render(this.view, t);
  }

  /** A point of the world's plan on the screen: the world is moved by the grid (Р8b). */
  private toFrame(point: { x: number; y: number }): { x: number; y: number } {
    return worldToFrame(this.grid, point);
  }

  private burstAt(point: { x: number; y: number }): void {
    const at = this.toFrame(point);
    this.effects.burst(at.x, at.y);
  }

  /**
   * The window changed mode so that the hub's layout changes: the hub is rebuilt from the session
   * (like a change of language), with the settings still open if they were. Not in the middle of a
   * ride, a gift or an ad: then once the hub is idle again (`update`).
   */
  private requestRebuild(): void {
    if (this.busy || this.themeBusy) {
      this.rebuildPending = true;
      return;
    }
    this.rebuild();
  }

  private rebuild(): void {
    this.scene.restart({ arrival: 'cold', settingsOpen: this.settingsPanel !== null });
  }

  private bindMark(): void {
    const { mark } = this.current;
    if (!mark) return;
    // A mouse sees the badge as a button too (Р8b).
    if (mark.input) mark.input.cursor = 'pointer';
    onTap(mark, () => void this.start());
  }

  private setUiAlpha(alpha: number): void {
    this.bar.root.setAlpha(alpha);
    this.card.root.setAlpha(alpha);
  }

  private fadeUiIn(): void {
    const ms = this.context.feel.get('hubUiFadeMs');
    this.tween(0, 1, ms, 'Sine.easeOut', (a) => this.setUiAlpha(a)).then(() => {
      this.busy = false;
      this.settled();
    });
  }

  /** The hub waits for the player: the room of the card may load now (`prefetchNextRoom`). */
  private settled(): void {
    if (this.prefetched) return;
    this.prefetched = true;
    void this.prefetchNextRoom();
  }

  /** A counter tween as a promise: `apply` gets the value on the way from `from` to `to`. */
  private tween(
    from: number,
    to: number,
    duration: number,
    ease: string,
    apply: (value: number) => void,
  ): Promise<void> {
    return new Promise((resolve) => {
      this.tweens.addCounter({
        from,
        to,
        duration: Math.max(1, duration),
        ease,
        onUpdate: (self: Phaser.Tweens.Tween) => apply(self.getValue() ?? to),
        onComplete: () => {
          apply(to);
          resolve();
        },
      });
    });
  }
}
