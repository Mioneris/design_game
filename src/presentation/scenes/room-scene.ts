import { showAd, verdictOf } from '../../application/ad-outcome';
import { keyOf, type TranslationKey } from '../../application/i18n';
import Phaser from 'phaser';
import { ClientFace } from '../../application/client-face';
import {
  nextEmptyZone,
  type OptionView,
  type RoomView,
  type ZoneView,
} from '../../application/room-view';
import type { GameEvent } from '../../application/game-events';
import { DomainError } from '../../domain/errors';
import type { OrderResult } from '../../domain/order-session';
import type { HouseId } from '../../domain/ids';
import type { SlotId, StyleId, VariantId, ZoneId } from '../../domain/ids';
import { Animator } from '../animate';
import { atlasFor, atlasTextureKey } from '../art-manifest';
import { afterSnapshotKey, BeforeSnapshot, beforeSnapshotKey } from '../before-snapshot';
import { AssetLoader } from '../asset-loader';
import { DeliveryZone } from '../delivery-zone';
import { DirtController } from '../dirt-controller';
import { CleanFx, FX_ATLAS_ROOMS } from '../clean-fx';
import { Effects } from '../effects';
import { GiftSheet } from '../gift-sheet';
import { Note } from '../note';
import { bindSaveAlert } from '../save-alert';
import { staleRoomAtlases } from '../texture-budget';
import { bandOf, parcelKindOf, type ParcelKind } from '../../application/parcel-kind';
import { holdModeFor, isSurfaceZone } from '../parcel-hold';
import { Parcel } from '../parcel';
import { catalogParcels, ParcelArt } from '../parcel-art';
import { parcelAnchor, parcelScale } from '../parcel-math';
import type { GameContext } from '../game-context';
import { HudView } from '../hud-view';
import { project, ROOM_BOUNDS } from '../iso';
import { FONT_FAMILY, LOADING, RENDER_ZOOM } from '../layout';
import type { RoomGrid } from '../room-grid';
import { PortraitView } from '../portrait-view';
import { Curtain } from '../curtain';
import { CatalogSheet } from '../catalog-sheet';
import { styleSwatches } from '../style-swatches';
import { ResultView } from '../result-view';
import { planResultWipes, type ResultWipe } from '../result-sequence';
import { atlasKeysOf, lookKeyOf, planVariant, roomAtlasKeys, zoneBox } from '../room-plan';
import { RoomCamera } from '../room-camera';
import { RoomWorld } from '../room-world';
import { themeColors } from '../hub-plan';
import { FrameCamera } from '../frame-camera';
import { bleedRect, touchInFrame } from '../frame-bleed';
import { SceneKey } from '../scene-keys';
import { untilSceneRuns } from '../scene-running';
import { markLoad } from '../load-marks';
import type { HubSceneData, RoomSceneData } from '../scene-data';
import type { SessionGift } from '../../domain/session-gift';
import { TrayView } from '../tray-view';
import { TutorialHint } from '../tutorial-hint';
import { mechanicOf } from '../../application/dirt-mechanics';
import { gestureStep, tutorialStep, type HintStep } from '../../application/tutorial';
import { UiKit } from '../ui-kit';
import { SettingsPanel } from '../settings-panel';
import { ZoneStrip } from '../zone-strip';
import { AutoCleanButton } from '../auto-clean-button';
import { autoCleanVisible } from '../../application/auto-clean';

const YARD_COLOR = 0x6fa86a;
const VEIL_DEPTH = 1000;
/** Sparks of one burst over a card that has just turned into a gift. */
const SPARKS_OVER_CARD = 14;
/** The pause on a picture before a curtain starts (and before the veil of a dip takes it away). */
const WIPE_LEAD_MS = 350;
/** The order whose first auto-clean button showed its caption (once per order, across rooms and restarts). */
let labelledOrder: string | null = null;
const hexOf = (css: string): number => Phaser.Display.Color.HexStringToColor(css).color;
// The room is created first, so the UI that follows is drawn over it (display-list order).

/**
 * The room screen. It draws what the session says (`roomView`) and sends the player's taps to the
 * session as commands; the only state it keeps is which zone's tray is open. No game rules here.
 */
export class RoomScene extends Phaser.Scene {
  private slot!: SlotId;
  /** The camera on the frame in the middle of the window (Р8a). */
  private frameCamera!: FrameCamera;
  /** Where everything of the room and its result stands in the current mode (Р8c). */
  private grid!: RoomGrid;
  /** The window's mode asked for another layout while an ad or the gift's choice was open (Р8c). */
  private rebuildPending = false;
  private activeZone: ZoneId | null = null;
  /** Which face the client wears now: the held reaction or the mood (the rule is in application). */
  private face!: ClientFace;
  /** Redraws the portrait when the reaction has been held long enough. */
  private faceTimer: Phaser.Time.TimerEvent | null = null;
  private finished = false;
  /** Events are heeded once the first frame of the room is built. */
  private ready = false;
  private adBusy = false;
  /** The next `refresh` shows the gift card as just turned from an ad. */
  private revealGift = false;
  /** The tray is on screen (the room is clean); false while it is hidden for the cleaning. */
  private trayShown = false;
  /** The tray was hidden for the cleaning: its coming is a slide; a reloaded clean room has it at once. */
  private trayWasHidden = false;
  /** How the scene was entered: through the window of the hub, or straight (a reload, a language change). */
  private from: RoomSceneData['from'] = 'cold';
  private fromLoading = false;
  private leaving = false;
  /** Veil of the window's colour: covers the room while the hub's camera is still in the window. */
  private veil: Phaser.GameObjects.Rectangle | null = null;
  private advance: Phaser.Time.TimerEvent | null = null;
  /** The rooms of the order closed before this one: their pictures wait for the result's wipes. */
  private closedBefore: readonly SlotId[] = [];

  private assets!: AssetLoader;
  private animator!: Animator;
  private world!: RoomWorld;
  private roomCamera!: RoomCamera;
  private autoClean!: AutoCleanButton;
  /** Scene clock when this room's cleaning began: the button waits `autoCleanShowMs` from it. */
  private cleaningFrom = 0;
  private autoCleanTimer: Phaser.Time.TimerEvent | null = null;
  /** False until the room's first drawn frame (`armAutoClean`): `syncAutoClean` waits for it. */
  private autoCleanArmed = false;
  private portrait!: PortraitView;
  private strip!: ZoneStrip;
  private tray!: TrayView;
  private hud!: HudView;
  private effects!: Effects;
  private fx!: CleanFx;
  private parcelArt!: ParcelArt;
  /** Parcels that have not been opened yet: the player's next move opens them at once (`skipParcels`). */
  private readonly parcels = new Set<Parcel>();
  private deliveryZone!: DeliveryZone;
  private dirt!: DirtController;
  private snapshot!: BeforeSnapshot;
  private stage!: Phaser.GameObjects.Container;
  private result: ResultView | null = null;
  private catalogSheet: CatalogSheet | null = null;
  /** The settings over the room (Р3, rule 3.3.3); a new language restarts the scene, which closes it. */
  private settingsPanel: SettingsPanel | null = null;
  /** The choice of a gift (an ad was watched); null while none is open. */
  private giftSheet: GiftSheet | null = null;
  /** Looks just chosen from a gift: their first arrival in the zone comes as a golden parcel. */
  private readonly giftArrivals = new Set<VariantId>();
  /** The note about an ad that did not pay out. */
  private note!: Note;
  /** The finger of a new action (Р7: each once, in any order). */
  private hint: TutorialHint | null = null;
  /** What `refresh` saw last, to tell a change from the first look (null/undefined: not seen yet). */
  private lastCanFinish: boolean | null = null;
  private lastStep: HintStep | null = null;

  constructor(private readonly context: GameContext) {
    super(SceneKey.Room);
  }

  init(data?: Partial<RoomSceneData>): void {
    this.from = data?.from ?? 'cold';
    this.fromLoading = data?.fromLoading ?? false;
  }

  create(): void {
    markLoad('room-create');
    const { session, manifest, root, feel, runtime } = this.context;
    this.finished = false;
    this.leaving = false;
    this.veil = null;
    this.ready = false;
    this.adBusy = false;
    this.revealGift = false;
    this.trayShown = false;
    this.trayWasHidden = false;
    this.face = new ClientFace(() => feel.get('reactHoldMs'));
    this.result = null;
    this.catalogSheet = null;
    this.giftSheet = null;
    this.settingsPanel = null;
    this.giftArrivals.clear();
    this.hint = null;
    this.lastCanFinish = null;
    this.lastStep = null;

    // Р8a: the camera on the frame in the middle of the window. A change of mode that changes the
    // room's layout rebuilds the scene from the session, like a change of language.
    this.rebuildPending = false;
    this.frameCamera = new FrameCamera(this, this.context.viewport, 'room', () =>
      this.onLayoutChange(),
    );
    this.grid = this.frameCamera.layout.room;
    const { grid } = this;
    const camera = this.cameras.main;
    // Beside the room the yard shows: the world theme's ground (the day keeps the loading green).
    const { hubLayout } = this.context;
    camera.setBackgroundColor(
      session.theme === hubLayout.themes.free
        ? YARD_COLOR
        : hexOf(themeColors(manifest, hubLayout, session.theme).field),
    );
    if (this.from === 'hub') this.covered(1);
    if (this.fromLoading) camera.fadeIn(LOADING.fadeMs, ...LOADING.rgb);

    const order = session.startOrder();
    const active = session.activeOrder;
    if (!order || !active) {
      this.add
        .text(
          grid.frame.width / 2,
          grid.frame.height / 2,
          this.context.translate()('room.noOrder'),
          {
            fontFamily: FONT_FAMILY,
            fontSize: '16px',
            color: '#ffffff',
            resolution: RENDER_ZOOM,
          },
        )
        .setOrigin(0.5);
      return;
    }
    // The room being played: the first of the order, or the next one after a "Done" (Ф10.4).
    this.slot = active.activeSlot;

    this.assets = new AssetLoader(this, manifest, root);
    this.parcelArt = new ParcelArt(this, manifest);
    this.parcels.clear();
    this.animator = new Animator(this, feel);
    const kit = new UiKit(this, manifest);
    const t = this.context.translate();
    const view = session.roomView(this.slot);
    this.activeZone =
      view.zones.find((z) => z.selectedVariantId === null)?.zoneId ?? view.zones[0]?.zoneId ?? null;

    // The world is one container the camera moves and scales; the UI below it stays put.
    const stage = this.add.container(0, 0);
    this.stage = stage;
    this.world = new RoomWorld(this, {
      manifest,
      content: this.context.content,
      animator: this.animator,
      feel,
      stage,
    });
    this.roomCamera = new RoomCamera(
      this,
      stage,
      feel,
      grid.roomWindow,
      view.trayVisible ? grid.anchor.furnish : grid.anchor.clean,
    );
    // The hands of the cleaning lie over the room and under the UI: the delivery area, the sparks.
    this.effects = new Effects(this, feel);
    // The drawn effects of the tearing fly over the room, inside the stage so the camera moves them.
    this.fx = new CleanFx(this, manifest, feel);
    stage.add(this.fx.root);
    this.deliveryZone = new DeliveryZone(this, grid.deliveryWindow, feel, this.animator);
    this.dirt = new DirtController({
      scene: this,
      stage,
      world: this.world,
      session,
      slot: this.slot,
      feel,
      effects: this.effects,
      fx: this.fx,
      audio: this.context.audio,
      zone: this.deliveryZone,
      window: grid.deliveryWindow,
      frame: grid.frame,
      passThrough: [this.roomCamera.surface],
      onFirstBreak: () => {
        if (session.learnedGestures.has('break')) return;
        session.learnGesture('break');
        this.refresh(false);
      },
    });
    this.snapshot = new BeforeSnapshot(this, manifest, feel, this.context.content);
    this.portrait = new PortraitView(this, kit, manifest, feel, grid.client);
    // The tray's backdrop first: the zone tabs stand on it.
    this.tray = new TrayView(this, kit, {
      manifest,
      content: this.context.content,
      onPick: (option) => this.pick(option),
      feel,
      sparkle: (x, y) => this.effects.burstOverUi(x, y, SPARKS_OVER_CARD),
      tray: grid.tray,
      cards: grid.cards,
    });
    this.strip = new ZoneStrip(
      this,
      kit,
      (zone) => this.selectZone(zone),
      grid.zoneTabs,
      grid.frame.width,
    );
    this.hud = new HudView(
      this,
      kit,
      {
        rooms: order.rooms.map((r) => r.roomTypeId),
        tabs: view.roomTabs,
        animator: this.animator,
        feel,
        onDone: () => this.finish(),
        onBack: () => this.leaveToHub(),
        onSettings: () => this.openSettings(),
        grid,
      },
      t,
    );

    this.syncTray(view);
    this.note = new Note(this, kit, grid.note.x, grid.note.y);
    const unsubscribeSaveAlert = bindSaveAlert(session, this.note, this.context.translate);
    // The finger shows each new action once (Р7): drag, wipe, pull, break, pick.
    this.hint = new TutorialHint(this, kit, { feel, stage, world: this.world, grid });
    this.autoClean = new AutoCleanButton(
      this,
      kit,
      { feel, onTap: () => void this.watchForAutoClean(), spot: grid.autoClean },
      t('room.autoClean'),
    );
    // Its clock starts after the room's first drawn frame (`armAutoClean`): loading must not eat the caption's time.
    this.autoCleanTimer = null;
    this.autoCleanArmed = false;

    const unsubscribe = session.subscribe((event) => this.onEvent(event));
    // A new language rebuilds the room; once the order is finished there is no room to rebuild.
    let language = runtime.current.language;
    const unsubscribeRuntime = runtime.subscribe((state) => {
      if (state.language === language) return;
      language = state.language;
      this.rebuild();
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      unsubscribe();
      unsubscribeRuntime();
      unsubscribeSaveAlert();
      this.catalogSheet?.destroy();
      this.giftSheet?.destroy();
      this.settingsPanel?.destroy();
      this.note.destroy();
      this.advance?.remove();
      this.faceTimer?.remove();
      this.dirt.destroy();
      this.deliveryZone.destroy();
      this.effects.destroy();
      this.fx.destroy();
      this.snapshot.destroy();
      this.roomCamera.destroy();
      this.autoClean.destroy();
      this.autoCleanTimer?.remove();
      this.animator.destroy();
      this.strip.destroy();
      this.hint?.destroy();
      this.parcels.forEach((parcel) => parcel.destroy());
      this.parcels.clear();
      // The result listens to the scene's update: the emitter outlives a restart, the screen must not.
      this.result?.destroy();
      this.result = null;
    });

    void this.begin(view);
  }

  /**
   * One room in memory: the atlases of the rooms played before (their premium ones too) go once
   * this room's are loaded. A room atlas is ≈ 120 MB on the phone; four of them would not fit.
   */
  private releaseOtherRooms(keep: ReadonlySet<string>): void {
    const { manifest, content } = this.context;
    const stale = staleRoomAtlases(
      manifest,
      new Set(content.roomTypes.keys()),
      (key) => this.textures.exists(key),
      keep,
    );
    for (const key of stale) this.textures.remove(atlasTextureKey(key));
  }

  override update(_time: number, delta: number): void {
    this.roomCamera?.update(delta);
  }

  /** The first frame needs the lazy atlas too when a premium variant was already chosen (a saved order). */
  private async begin(view: RoomView): Promise<void> {
    const { manifest, content } = this.context;
    markLoad('room');
    const keys = roomAtlasKeys(manifest, content, view);
    // Parcels arrive with the first item of a zone: their atlas is small and lazy too.
    const packaging = this.parcelArt.atlasKey;
    if (packaging) keys.add(packaging);
    // The drawn effects of the cleaning: the shared atlas is small and lazy.
    for (const room of FX_ATLAS_ROOMS) {
      const atlas = atlasFor(manifest, room, manifest.defaultPalette);
      if (atlas) keys.add(atlas.key);
    }
    // Out before in: the peak is one room, not two.
    this.releaseOtherRooms(keys);
    try {
      await this.assets.ensure(keys);
    } catch (error) {
      console.error(error);
    }
    markLoad('room-assets');
    this.ready = true;
    this.snapshot.capture(view);
    this.refresh(false);
    this.game.events.once(Phaser.Core.Events.POST_RENDER, () => {
      this.context.platform.gameReady();
      // The room is on screen: its cleaning (or choosing) is timed from here (Р6c).
      if (this.scene.isActive() && !this.finished) this.context.progress.roomShown();
      // From the hub the veil is still over the room: the clock waits for it to clear (`uncover`).
      if (!(this.veil && this.from === 'hub')) this.armAutoClean();
    });
    this.uncover();
  }

  /**
   * The auto-clean button's clock starts once the room is on screen: after its first drawn frame (the
   * textures go to the GPU in it) and after the hub's veil has cleared; a caption timed from earlier
   * would run out behind the loading.
   */
  private armAutoClean(): void {
    if (this.autoCleanArmed || this.finished || !this.scene.isActive()) return;
    if (!this.ready || !this.context.session.activeOrder) return;
    this.autoCleanArmed = true;
    this.cleaningFrom = this.time.now;
    this.syncAutoClean(this.context.session.roomView(this.slot));
  }

  /** The colour of the lit window of the world theme the hub is in (hub.json for the day). */
  private veilColor(): string {
    const { session, manifest, hubLayout } = this.context;
    return themeColors(manifest, hubLayout, session.theme).veil;
  }

  /** The veil over the whole screen, in the colour of the lit window (hub.json). */
  private covered(alpha: number): Phaser.GameObjects.Rectangle {
    this.veil ??= touchInFrame(
      bleedRect(this, hexOf(this.veilColor()), 1, this.grid.frame),
    ).setDepth(VEIL_DEPTH);
    return this.veil.setAlpha(alpha);
  }

  /** Entered through the window: the veil clears and the room is there. */
  private uncover(): void {
    const veil = this.veil;
    if (!veil || this.from !== 'hub') return;
    this.tweens.add({
      targets: veil,
      alpha: 0,
      duration: this.context.feel.get('hubVeilMs'),
      ease: 'Sine.easeOut',
      onComplete: () => {
        veil.destroy();
        if (this.veil === veil) this.veil = null;
        this.armAutoClean();
      },
    });
  }

  /**
   * The room built again from the session (a new language, a new layout of the window): the order,
   * its cleaning and its choices are in the session, so nothing is lost. Once the order is
   * finished there is no room to rebuild: the hub comes up.
   */
  private rebuild(): void {
    if (!this.finished) {
      this.scene.restart();
      return;
    }
    const data: HubSceneData = { arrival: 'cold' };
    this.scene.start(SceneKey.Hub, data);
  }

  /**
   * Р8c: the window's mode asks for another layout of the room. The room is rebuilt from the session
   * (its cleaning and choices are there) at once, or once an ad or the gift's choice is over. The
   * result and a way out stay as they are, their frame fitted into the window: the hub that comes
   * next is built in the new mode (the result's ×2 is not lost to a turn).
   */
  private onLayoutChange(): void {
    if (this.finished || this.leaving) return;
    if (this.adBusy || this.giftSheet) {
      this.rebuildPending = true;
      return;
    }
    this.rebuild();
  }

  /** An ad or the gift's choice is over: a rebuild the window asked for meanwhile is due now. */
  private settleLayout(): void {
    if (!this.rebuildPending || this.adBusy || this.giftSheet) return;
    this.rebuildPending = false;
    if (this.frameCamera.stale) this.onLayoutChange();
  }

  /** The back button: the veil comes over the room, then the hub's camera comes out of the window. */
  private openSettings(): void {
    if (this.leaving || this.finished || this.adBusy) return;
    if (this.settingsPanel || this.catalogSheet || this.giftSheet) return;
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
      frame: this.grid.frame,
      place: this.grid.settingsPlace,
    });
  }

  private leaveToHub(): void {
    if (this.leaving || this.finished || this.adBusy) return;
    this.skipParcels();
    this.leaving = true;
    this.context.audio.play('tap');
    this.tweens.add({
      targets: this.covered(0),
      alpha: 1,
      duration: this.context.feel.get('hubVeilMs'),
      ease: 'Sine.easeIn',
      onComplete: () => {
        const data: HubSceneData = { arrival: 'room' };
        this.scene.start(SceneKey.Hub, data);
      },
    });
  }

  private onEvent(event: GameEvent): void {
    if (this.finished || !this.ready) return;
    switch (event.type) {
      case 'VariantSelected':
        if (event.slotId !== this.slot) return;
        {
          // The choice and its score are the domain's and are done; a parcel only delays the picture.
          const first = event.previousVariantId === null;
          // A look chosen from a gift comes in a golden parcel, wherever in the zone it is put.
          const gift = this.giftArrivals.delete(event.variantId);
          const kind = first || gift ? this.parcelKindFor(event.zoneId, gift) : null;
          this.context.session.learnGesture('pick');
          if (kind) {
            const surface = isSurfaceZone(this.context.parcels, event.zoneId);
            this.world.hold(event.zoneId, holdModeFor(surface, !first));
          }
          this.face.react(event.emotion, this.time.now);
          this.refresh(true);
          if (kind) this.deliver(event.zoneId, kind, gift);
          else {
            // No parcel: the thing shows now, and so does its sound.
            this.context.audio.playPlacement(event.zoneId);
            if (first) this.scheduleAdvance(event.zoneId);
          }
        }
        return;
      case 'RoomCleaned':
        if (event.slotId !== this.slot) return;
        this.refresh(false);
        this.playCleanWave();
        return;
      case 'CleaningProgressed': {
        // Pulling and breaking are learned with the first piece that comes off (Р7: the finger of
        // the tile goes once the player has struck it), not with the whole wall.
        const { session } = this.context;
        const learned = session.learnedGestures;
        // A stroke reports often: nothing is built while both gestures are known.
        if (learned.has('pull') && learned.has('break')) return;
        const room = session.activeOrder?.room(this.slot);
        const task = room?.task(event.taskId);
        if (!room || !task || (task.kind !== 'wallpaper' && task.kind !== 'floor')) return;
        const mechanic = mechanicOf(task.kind, room.roomType.tiled);
        if (learned.has(mechanic)) return;
        session.learnGesture(mechanic);
        this.refresh(false);
        return;
      }
      case 'CleaningTaskCompleted': {
        // A task done once is its gesture learned: its finger is not shown again (Р7).
        const { session } = this.context;
        session.learnGesture(mechanicOf(event.kind, session.roomView(this.slot).tiled));
        this.refresh(false);
        return;
      }
      case 'PremiumGiftOpened':
        // The card turns into a gift before the player's eyes (`TrayView`), not silently.
        this.revealGift = true;
        this.refresh(false);
        return;
      case 'PremiumGranted':
        // A chosen gift: `VariantSelected` follows at once and redraws; a refresh now would build
        // the item before the parcel holds it back (it would stand there under the closed parcel).
        if (this.giftArrivals.has(event.variantId)) return;
        this.refresh(false);
        return;
      default:
    }
  }

  /** The packaging of the first item of a zone; null when it stands at once (a surface, or the switch is off). */
  private parcelKindFor(zone: ZoneId, premium: boolean): ParcelKind | null {
    const { feel, parcels } = this.context;
    const atlas = this.parcelArt.atlasKey;
    if (!feel.get('parcelsInOrder') || !atlas || !this.assets.has(atlas)) return null;
    return parcelKindOf(parcels, zone, premium);
  }

  /**
   * The item of `zone` is held back and comes in a parcel; once it is open the item shows. A gift
   * (`gold`) comes in a golden parcel that waits for the player's tap; any other opens by itself.
   */
  private deliver(zone: ZoneId, kind: ParcelKind, gold: boolean): void {
    const { manifest, content, session, parcels, feel, audio } = this.context;
    const box = zoneBox(manifest, content, session.roomView(this.slot), zone);
    if (!box) {
      this.world.unhold(zone);
      audio.playPlacement(zone);
      this.scheduleAdvance(zone);
      return;
    }
    const frame = this.parcelArt.packagingFrame(kind);
    const scale = parcelScale(box, parcels.scale, frame);
    const parcel = new Parcel(this, this.stage, this.parcelArt, feel, audio, {
      kind,
      at: parcelAnchor(box, scale, frame),
      scale,
      band: bandOf(parcels, zone),
      bubbles: parcels.bubbles,
      ...(gold
        ? {
            gold: {
              bursts: feel.get('giftSparkBursts'),
              burst: (x: number, y: number) => this.effects.burst(x, y),
            },
          }
        : {}),
    });
    this.parcels.add(parcel);
    parcel.start({
      ...(gold ? {} : { autoOpenMs: feel.get('parcelAutoOpenMs') }),
      onOpened: () => {
        this.parcels.delete(parcel);
        this.world.unhold(zone);
        audio.playPlacement(zone);
        this.scheduleAdvance(zone);
      },
    });
  }

  /** Whatever the player does next, a parcel not yet open is opened at once: no waiting on a picture. */
  private skipParcels(): void {
    for (const parcel of [...this.parcels]) parcel.skip();
  }

  private refresh(react: boolean): void {
    if (this.finished) return;
    const { session } = this.context;
    const view = session.roomView(this.slot);
    const t = this.context.translate();
    const zone = this.withoutRewardedCard(view.zones.find((z) => z.zoneId === this.activeZone));
    this.world.sync(view, this.activeZone);
    this.roomCamera.setMode(view.cameraMode);
    // Р8c: in landscape the room moves left to make way for the tray (STYLE §21.4); in portrait the
    // anchors are one point and nothing moves.
    this.roomCamera.setAnchor(
      view.trayVisible ? this.grid.anchor.furnish : this.grid.anchor.clean,
      this.ready,
    );
    this.showFace(view, react);
    this.strip.render(view, this.activeZone, t);
    this.tray.render(view, zone, t, this.revealGift);
    this.revealGift = false;
    this.hud.update(view, t);
    this.syncTray(view);
    this.syncAutoClean(view);
    const step = gestureStep(view, session.learnedGestures);
    this.cueProgress(view, step);
    // The funnel of the first order (Р6c, Р7): the step it is at; the tracker sends each once.
    if (session.firstOrderActive) this.context.progress.tutorialStep(tutorialStep(view));
    this.hint?.set(
      step,
      {
        view,
        pickIndex: zone?.options.findIndex((o) => o.kind === 'open' || o.kind === 'trial') ?? -1,
      },
      t,
    );
  }

  /**
   * The tray, the zone tabs and the zone counter with "Done" are away while the room is cleaned:
   * the whole room and its near corner are free for the fingers. Once it is clean they slide up
   * from below (`trayRevealMs`) without taking the input; a reloaded clean room has them at once.
   */
  private syncTray(view: RoomView): void {
    const parts = [this.tray.root, this.strip.root, this.hud.bottom];
    if (!view.trayVisible) {
      this.trayShown = false;
      this.trayWasHidden = true;
      parts.forEach((part) => part.setVisible(false));
      return;
    }
    if (this.trayShown) return;
    this.trayShown = true;
    parts.forEach((part) => part.setVisible(true));
    const ms = this.context.feel.get('trayRevealMs');
    const slide = this.trayWasHidden && ms > 0;
    this.trayWasHidden = false;
    if (!slide) return;
    // From below in portrait, from the right in landscape (the tray's panel stands on the right).
    const { dx, dy } = this.grid.tray.reveal;
    parts.forEach((part) => part.setPosition(dx, dy));
    this.tweens.add({ targets: parts, x: 0, y: 0, duration: ms, ease: 'Cubic.easeOut' });
  }

  /**
   * The last task is done: glints (drawn four-ray stars) sweep across the room from the back corner
   * to the front while the rest of the old room fades (`cleanWaveMs`), so the room comes clean in
   * a wave, not at a stroke.
   */
  private playCleanWave(): void {
    const { feel } = this.context;
    const bursts = feel.get('cleanWaveBursts');
    const span = this.world.waveMs ?? feel.get('cleanWaveMs');
    for (let i = 0; i < bursts; i++) {
      const along = bursts === 1 ? 0.5 : i / (bursts - 1);
      this.time.delayedCall(span * along * 0.85, () => {
        if (this.finished || !this.scene.isActive()) return;
        // Along the diagonal of the floor, a little to the side and up: a wave front, not a line.
        for (let k = 0; k < 2; k++) {
          const side = Phaser.Math.FloatBetween(-1.2, 1.2);
          const at = project(along * 6 + side, along * 6 - side, Phaser.Math.Between(0, 40));
          this.fx.glint(at.x, at.y, (['a', 'b', 'c'] as const)[(i + k) % 3] ?? 'a', 1.1);
        }
      });
    }
  }

  /** "Done" waking up and a shown action being done have a sound each; the first look has none. */
  private cueProgress(view: RoomView, step: HintStep | null): void {
    const { audio } = this.context;
    if (this.lastCanFinish === false && view.canFinish) audio.play('ready');
    this.lastCanFinish = view.canFinish;
    if (!this.hint) return;
    if (this.lastStep && step !== this.lastStep) audio.play('tutorialStep');
    this.lastStep = step;
  }

  /** Draws the client's face and, while a reaction is held, sets the moment to redraw it as the mood. */
  private showFace(view: RoomView, react: boolean): void {
    const now = this.time.now;
    this.portrait.render(view, this.face.current(view.mood, now), this.context.translate(), react);
    this.faceTimer?.remove();
    this.faceTimer = null;
    const left = this.face.remainingMs(now);
    if (left <= 0) return;
    this.faceTimer = this.time.delayedCall(left, () => {
      // The order may have been finished from outside the scene (a script, the dev panel).
      if (this.context.session.activeOrder)
        this.showFace(this.context.session.roomView(this.slot), false);
    });
  }

  /**
   * Another zone is chosen. The camera stays where it is (Р7: no auto-approach); the golden
   * silhouette shows the zone instead (`RoomWorld`).
   */
  private selectZone(zone: ZoneId): void {
    this.skipParcels();
    this.context.audio.play('tap');
    this.advance?.remove();
    this.activeZone = zone;
    // Not inside the tap that caused it: the tab being tapped is rebuilt.
    this.time.delayedCall(0, () => this.refresh(false));
  }

  /**
   * After the first pick in an empty zone the tray moves on to the next empty one, after a pause
   * to see the item and the reaction. Picking again in a filled zone does not move it; with no
   * empty zone left "Done" is lit instead (the HUD does that on its own).
   */
  private scheduleAdvance(from: ZoneId): void {
    const { feel, session } = this.context;
    if (!feel.get('autoAdvance') || this.activeZone !== from) return;
    const target = nextEmptyZone(session.roomView(this.slot), from);
    if (!target) return;
    this.advance?.remove();
    this.advance = this.time.delayedCall(feel.get('autoAdvanceDelayMs'), () => {
      // The player went to another zone meanwhile: leave them there.
      if (this.activeZone !== from || this.finished) return;
      // The order was finished from outside the scene (a script, the dev panel): no room to move to.
      if (!this.context.session.activeOrder) return;
      this.activeZone = target;
      this.refresh(false);
    });
  }

  /** The catalog over the room (a lock of the tray, the offer of the result). Buying applies at once. */
  private openCatalog(source: 'tray_lock' | 'result_offer', focus?: StyleId): void {
    if (this.catalogSheet) return;
    const { session, audio, manifest } = this.context;
    this.context.progress.catalogOpened(source);
    this.catalogSheet = new CatalogSheet(
      {
        scene: this,
        kit: new UiKit(this, manifest),
        t: this.context.translate(),
        audio,
        parcels: catalogParcels(this, this.context),
        view: (style) => session.catalogView(style),
        onBuyStyle: (id) => session.purchaseStyle(id),
        onBuyVariant: (id) => session.purchaseVariant(id),
        onChange: () => {
          if (this.result) this.result.refreshWallet(session.balance, session.styleOffer !== null);
          else void this.refreshWithPictures();
        },
        onClose: () => {
          this.catalogSheet?.destroy();
          this.catalogSheet = null;
        },
        frame: this.grid.frame,
        place: this.grid.catalogPlace,
        landscape: this.grid.catalogLandscape,
        swatches: (style) => styleSwatches(this.context.manifest, style),
      },
      focus,
    );
  }

  /**
   * A purchase over the room opened new cards: their style's atlas comes first (Р7: each style is
   * an atlas of its own), then the tray is drawn.
   */
  private async refreshWithPictures(): Promise<void> {
    const { manifest, content, session } = this.context;
    if (this.finished || !session.activeOrder) return;
    try {
      await this.assets.ensure(roomAtlasKeys(manifest, content, session.roomView(this.slot)));
    } catch (error) {
      console.error(error);
    }
    if (!this.finished && this.scene.isActive()) this.refresh(false);
  }

  /** The premium card is an ad: where the platform cannot show one, the card is not offered. */
  private withoutRewardedCard(zone: ZoneView | undefined): ZoneView | undefined {
    if (!zone || this.context.ads.isRewardedSupported()) return zone;
    return { ...zone, options: zone.options.filter((o) => o.kind !== 'premium-ad') };
  }

  private pick(option: OptionView): void {
    this.skipParcels();
    if (option.kind === 'locked') {
      this.context.audio.play('nope');
      this.openCatalog('tray_lock', option.styleId ?? undefined);
      return;
    }
    if (option.kind === 'premium-ad') {
      void this.watchForGift();
      return;
    }
    if (option.kind === 'premium-gift') {
      void this.openGiftSheet();
      return;
    }
    this.time.delayedCall(0, () => this.select(option));
  }

  private select(option: OptionView): void {
    if (option.variantId === null) return;
    try {
      this.context.session.selectVariant(this.slot, option.variantId);
    } catch (error) {
      if (!(error instanceof DomainError)) throw error;
      console.warn(`[room] pick refused: ${error.code} ${error.message}`);
    }
  }

  /**
   * Premium card: a rewarded ad. Watched to the end, the card turns into a gift (the player opens
   * it with a tap); closed, failed or missing, the card stays as it was and a note says why.
   */
  private async watchForGift(): Promise<void> {
    if (this.adBusy) return;
    this.adBusy = true;
    try {
      const { session, ads, feel } = this.context;
      const zone = this.activeZone;
      const result = await showAd(() => ads.showRewarded('premium'));
      if (this.finished || !(await untilSceneRuns(this)) || this.finished) return;
      const verdict = verdictOf(result);
      if (!verdict.rewarded || zone === null) {
        if (verdict.noticeKey) this.notice(verdict.noticeKey, feel.get('adNoticeMs'));
        return;
      }
      session.openGift(this.slot, zone);
    } catch (error) {
      if (!(error instanceof DomainError)) throw error;
      console.warn(`[room] gift refused: ${error.code} ${error.message}`);
    } finally {
      this.adBusy = false;
      this.settleLayout();
    }
  }

  /**
   * The auto-clean button is on screen from `autoCleanShowMs` of cleaning until the room is clean
   * (the rule is `autoCleanVisible`); the first time in an order it carries a caption.
   */
  private syncAutoClean(view: RoomView): void {
    if (!this.autoCleanArmed) return;
    const { session, feel, ads } = this.context;
    if (!ads.isRewardedSupported()) {
      this.autoClean.hide();
      return;
    }
    const showMs = feel.get('autoCleanShowMs');
    const state = {
      tasksLeft: view.tasksTotal - view.tasksDone,
      elapsedMs: this.time.now - this.cleaningFrom,
    };
    if (autoCleanVisible(state, showMs)) {
      const orderId = session.activeOrder?.order.id ?? null;
      const first = orderId !== null && labelledOrder !== orderId;
      labelledOrder = orderId;
      this.autoClean.show(first, feel.get('adNoticeMs'));
      return;
    }
    this.autoClean.hide();
    // Not there yet: come back when the time is up.
    this.autoCleanTimer?.remove();
    this.autoCleanTimer = null;
    if (state.tasksLeft > 0 && state.elapsedMs < showMs) {
      this.autoCleanTimer = this.time.delayedCall(showMs - state.elapsedMs, () => {
        if (!this.finished) this.syncAutoClean(this.context.session.roomView(this.slot));
      });
    }
  }

  /**
   * The auto-clean button: a rewarded ad. Watched to the end, every open task of the room is done
   * at once and the old room goes in the final wave (`autoCleanWaveMs`); closed, failed or
   * missing, nothing changes, a note says why and the button stays.
   */
  private async watchForAutoClean(): Promise<void> {
    if (this.adBusy || this.leaving) return;
    this.adBusy = true;
    this.context.audio.play('tap');
    const { session, ads, feel } = this.context;
    try {
      const result = await showAd(() => ads.showRewarded('auto_clean'));
      if (this.finished || !(await untilSceneRuns(this)) || this.finished) return;
      const verdict = verdictOf(result);
      if (!verdict.rewarded) {
        if (verdict.noticeKey) this.notice(verdict.noticeKey, feel.get('adNoticeMs'));
        return;
      }
      this.world.waveMs = feel.get('autoCleanWaveMs');
      try {
        session.autoCleanRoom(this.slot);
      } finally {
        this.world.waveMs = null;
      }
    } catch (error) {
      if (!(error instanceof DomainError)) throw error;
      console.warn(`[room] auto-clean refused: ${error.code} ${error.message}`);
    } finally {
      this.adBusy = false;
      this.settleLayout();
    }
  }

  private notice(key: TranslationKey, ms: number): void {
    this.note.show([this.context.translate()(key)], ms);
  }

  /** The gift card was tapped: the premium looks of the zone, to choose one of. */
  private async openGiftSheet(): Promise<void> {
    if (this.giftSheet || this.adBusy) return;
    const { manifest, content, session, feel, audio } = this.context;
    const zone = this.activeZone;
    const gift = zone === null ? null : session.giftOf(this.slot, zone);
    if (zone === null || !gift) return;
    this.adBusy = true;
    try {
      const look = lookKeyOf(session.roomView(this.slot));
      const plans = gift.options.map((id) => planVariant(manifest, content, id, look));
      await this.assets.ensure(atlasKeysOf(plans.flatMap((p) => [p.item, ...p.companions])));
      if (this.finished || !this.scene.isActive()) return;
      this.skipParcels();
      this.giftSheet = new GiftSheet({
        scene: this,
        kit: new UiKit(this, manifest),
        t: this.context.translate(),
        audio,
        manifest,
        content,
        look,
        options: gift.options,
        appearMs: feel.get('giftSheetMs'),
        onPick: (variant) => {
          this.closeGiftSheet();
          this.giftArrivals.add(variant);
          try {
            session.chooseGift(this.slot, zone, variant);
          } catch (error) {
            this.giftArrivals.delete(variant);
            if (!(error instanceof DomainError)) throw error;
            console.warn(`[room] gift choice refused: ${error.code} ${error.message}`);
            this.refresh(false);
          }
        },
        onClose: () => this.closeGiftSheet(),
        frame: this.grid.frame,
        place: this.grid.giftPlace,
      });
    } catch (error) {
      console.error(error);
    } finally {
      this.adBusy = false;
      this.settleLayout();
    }
  }

  private closeGiftSheet(): void {
    this.giftSheet?.destroy();
    this.giftSheet = null;
    this.settleLayout();
  }

  /**
   * "Done". In the last room it ends the order (the result); in any other it closes the room for
   * good, and the camera flies through the facade to the next one.
   */
  private finish(): void {
    const { session } = this.context;
    this.time.delayedCall(0, () => {
      if (this.finished || this.leaving) return;
      this.skipParcels();
      try {
        // Once the order is finished the session has no room view; keep what the result needs.
        const view = session.roomView(this.slot);
        if (!view.isLastRoom) {
          this.closeRoom(view);
          return;
        }
        const houseId = session.street.currentHouse()?.id;
        const balanceBefore = session.balance;
        const rooms = session.activeOrder?.rooms ?? [];
        const closed = rooms
          .slice(0, session.activeOrder?.activeRoomIndex ?? 0)
          .map((r) => r.slotId);
        // The label of a wipe names the room; once the order is finished the session no longer does.
        const roomTypes = new Map<SlotId, string>(rooms.map((r) => [r.slotId, r.roomType.id]));
        const result = session.finishOrder();
        this.finished = true;
        this.hint?.set(null, { view, pickIndex: -1 }, this.context.translate());
        this.advance?.remove();
        this.roomCamera.setMode('fixed');
        void this.showResult(result, view, balanceBefore, houseId, closed, roomTypes);
      } catch (error) {
        if (!(error instanceof DomainError)) throw error;
        console.warn(`[room] finish refused: ${error.code} ${error.message}`);
      }
    });
  }

  /**
   * "Done" in a room with another to come: the room as it stands is kept as a picture (the result
   * wipes it in at the end), the room is closed in the session, and a veil of the glass colour
   * hands the scene to the hub, whose camera comes out of this room's window.
   */
  private closeRoom(view: RoomView): void {
    const { session, audio } = this.context;
    this.snapshot.captureAfter(view);
    session.finishRoom();
    this.leaving = true;
    this.hint?.set(null, { view, pickIndex: -1 }, this.context.translate());
    this.advance?.remove();
    this.roomCamera.setMode('fixed');
    audio.play('confirm');
    this.tweens.add({
      targets: this.covered(0),
      alpha: 1,
      duration: this.context.feel.get('hubVeilMs'),
      ease: 'Sine.easeIn',
      onComplete: () => {
        const data: HubSceneData = { arrival: 'between', closedSlot: view.slotId };
        this.scene.start(SceneKey.Hub, data);
      },
    });
  }

  /**
   * The end of the order: the UI steps aside, the room goes back to how it was and the curtain wipes
   * the finished one in; then stars, coins and the two ways on (rewarded ×2, next).
   */
  private async showResult(
    result: OrderResult,
    view: RoomView,
    balanceBefore: number,
    houseId: HouseId | undefined,
    closed: readonly SlotId[],
    roomTypes: ReadonlyMap<SlotId, string>,
  ): Promise<void> {
    const { feel, session, ads, manifest } = this.context;
    const t = this.context.translate();
    const wait = (ms: number): Promise<void> =>
      new Promise((resolve) => this.time.delayedCall(ms, resolve));
    const alive = (): boolean => this.scene.isActive();

    this.faceTimer?.remove();
    const away = [this.strip.root, this.tray.root, this.hud.root];
    // Р8c: the landscape result shows the client above its panel, not in the room's column: the
    // client steps aside with the rest and comes back there with the panel.
    const { grid } = this;
    const clientMoves = grid.resultClient !== grid.client;
    if (clientMoves) away.push(this.portrait.root);
    this.tweens.add({ targets: away, alpha: 0, duration: feel.get('resultFadeMs') });
    // The camera is on its way back to the overview, which is the picture of "before"; in landscape
    // the room rides left, to where the result keeps it (STYLE §21.7).
    this.roomCamera.setAnchor(grid.anchor.result, true);
    await wait(Math.max(feel.get('resultFadeMs'), feel.get('cameraTravelMs')) + 80);
    if (!alive()) return;
    if (clientMoves) this.portrait.moveTo(grid.resultClient);

    // A two-room order: the room closed first is wiped in first, then the one just finished.
    this.closedBefore = closed;
    let holder: Phaser.GameObjects.Container | null = null;
    const kit = new UiKit(this, manifest);
    const wipes = planResultWipes(closed, this.slot, (slot) => this.hasPictures(slot));
    for (const [index, wipe] of wipes.entries()) {
      // Only an order of several rooms names the room it wipes.
      const label =
        wipes.length > 1
          ? t('result.room', {
              room: t(keyOf(`room.${roomTypes.get(wipe.slot) ?? ''}`)),
              i: index + 1,
              n: wipes.length,
            })
          : null;
      holder = await this.playWipe(wipe, holder, wait, kit, label);
      if (!alive()) return;
    }
    holder?.destroy();
    if (!alive()) return;
    if (clientMoves) {
      this.tweens.add({
        targets: this.portrait.root,
        alpha: 1,
        duration: feel.get('resultPanelMs'),
      });
    }

    const offerLabel = session.styleOffer
      ? t('result.buyStyle', {
          style: t(keyOf(`style.${session.styleOffer.styleId}`)),
          price: session.styleOffer.price,
        })
      : null;
    const exits = session.resultExits(offerLabel !== null);
    const gift = session.takeSessionGift();
    const { progress } = this.context;
    this.result = new ResultView({
      scene: this,
      kit,
      t,
      audio: this.context.audio,
      effects: this.effects,
      feel,
      result,
      portrait: this.portrait,
      view,
      // The parcel's coins are in the wallet already: they fly into the counter when it opens.
      balanceBefore,
      bonusOffer: ads.isRewardedSupported() ? (session.rewardOffer?.bonus ?? null) : null,
      offerLabel,
      nextOrder: exits.nextOrder,
      grid: grid.result,
      streakLine:
        result.streak > 1 && result.streakBonus > 0
          ? t('result.streak', { n: result.streak, coins: result.streakBonus })
          : null,
      onOffer: () => this.openCatalog('result_offer', session.styleOffer?.styleId),
      onDouble: async () => {
        const shown = await showAd(() => ads.showRewarded('double_payout'));
        if (!(await untilSceneRuns(this))) return null;
        const verdict = verdictOf(shown);
        if (!verdict.rewarded) {
          if (verdict.noticeKey) this.notice(verdict.noticeKey, feel.get('adNoticeMs'));
          return null;
        }
        try {
          return session.doubleLastPayout();
        } catch (error) {
          if (!(error instanceof DomainError)) throw error;
          console.warn(`[room] double refused: ${error.code} ${error.message}`);
          return null;
        }
      },
      onNext: async () => {
        if (!exits.nextOrder) {
          progress.resultNext('hub');
          this.leaveToResultHub(houseId, false);
          return;
        }
        // Р7: the interstitial comes when the next order is asked for, before its room. Whatever
        // becomes of it, the order just finished is paid and saved and the next one starts.
        progress.resultNext('next_order');
        progress.nextOrderTapped();
        if (session.interstitialDue) await showAd(() => ads.showInterstitial());
        if (alive()) this.leaveToResultHub(houseId, true);
      },
      onHub: () => {
        progress.resultNext('hub');
        this.leaveToResultHub(houseId, false);
        return Promise.resolve();
      },
    });
    // Dev: the frames of the result can be stepped by hand (`roomFlip.result.seek(ms)`).
    if (__DEV_PANEL__)
      Object.assign((window as unknown as { roomFlip: object }).roomFlip, { result: this.result });
    const coins = this.result.play();
    if (gift) await this.presentGift(gift, kit);
    await coins;
  }

  /**
   * The parcel of every 3rd order of the run (Р7): a golden parcel falls over the room once the stars
   * are in, opens by itself and shows what it held; coins fly into the counter. The buttons wait for
   * it (fall and opening, under 1.2 s, docs/FEEL.md). Without the packaging art only the label shows.
   */
  private async presentGift(gift: SessionGift, kit: UiKit): Promise<void> {
    const result = this.result;
    if (!result) return;
    const { feel, audio, parcels, content } = this.context;
    const t = this.context.translate();
    const wait = (ms: number): Promise<void> =>
      new Promise((resolve) => this.time.delayedCall(ms, resolve));
    await wait(planResultSettleMs(feel));
    if (!this.scene.isActive() || this.result !== result) return;
    const at = this.grid.result.gift;
    const label = (): void => {
      const text =
        gift.kind === 'coins'
          ? t('result.gift.coins', { coins: gift.amount })
          : giftVariantLabel(t, content, gift.variantId);
      const chip = this.add
        .container(at.x, at.labelY, [
          kit.stretch('payout-plaque', 0, 0, at.labelW),
          kit.text(0, -1, text, { fontSize: '13px', fontStyle: 'bold', color: '#ffffff' }),
        ])
        .setDepth(VEIL_DEPTH + 2)
        .setAlpha(0);
      this.tweens.add({ targets: chip, alpha: 1, duration: feel.get('resultInfoMs') });
      // The label is a note: it goes after a banner's time, the room is seen whole again.
      this.tweens.add({
        targets: chip,
        alpha: 0,
        delay: feel.get('houseBannerMs') + feel.get('resultInfoMs'),
        duration: feel.get('resultInfoMs'),
        onComplete: () => chip.destroy(),
      });
      this.effects.burstOverUi(at.x, at.y - 20, SPARKS_OVER_CARD);
      if (gift.kind === 'coins') void result.addCoins(gift.amount, { x: at.x, y: at.y - 20 });
    };
    const atlas = this.parcelArt.atlasKey;
    if (!atlas || !this.assets.has(atlas)) {
      audio.play('coin');
      label();
      return;
    }
    const layer = this.add.container(0, 0).setDepth(VEIL_DEPTH + 1);
    const kind = parcels.styleKind;
    const opened = new Promise<void>((resolve) => {
      const parcel = new Parcel(this, layer, this.parcelArt, feel, audio, {
        kind,
        at: { x: at.x - this.parcelArt.packagingFrame(kind).centreX * at.scale, y: at.y },
        scale: at.scale,
        bubbles: parcels.bubbles,
        gold: {
          bursts: feel.get('giftSparkBursts'),
          burst: (x: number, y: number) => this.effects.burstOverUi(x, y, SPARKS_OVER_CARD),
        },
      });
      this.parcels.add(parcel);
      parcel.start({
        autoOpenMs: feel.get('parcelAutoOpenMs'),
        onOpened: () => {
          this.parcels.delete(parcel);
          label();
          resolve();
        },
      });
      // However the frames go, the buttons never wait longer than the parcel's own timing.
      this.time.delayedCall(giftHoldMs(feel), () => resolve());
    });
    await result.hold(opened);
    this.time.delayedCall(feel.get('parcelStowMs'), () => layer.destroy());
  }

  /** One wipe of a curtain, 0 to 1, with its sound. */
  private async wipe(curtain: Curtain): Promise<void> {
    this.context.audio.play('curtain');
    await new Promise<void>((resolve) =>
      this.tweens.addCounter({
        from: 0,
        to: 1,
        duration: this.context.feel.get('resultCurtainMs'),
        ease: 'Sine.easeInOut',
        onUpdate: (tween: Phaser.Tweens.Tween) => curtain.setProgress(tween.getValue() ?? 1),
        onComplete: () => resolve(),
      }),
    );
  }

  /** Both pictures of a room closed earlier in this order are still in memory. */
  private hasPictures(slot: SlotId): boolean {
    return (
      this.textures.exists(afterSnapshotKey(slot)) && this.textures.exists(beforeSnapshotKey(slot))
    );
  }

  /**
   * One wipe of the result. A room closed earlier is its two pictures (the room itself is gone);
   * the last one is the live room. The picture the previous wipe left (`previous`, the finished
   * room it ended on) stays until the veil of the dip covers the swap, so that the screen never
   * jumps from one room to another. Returns the picture this wipe leaves on screen, or null.
   */
  private async playWipe(
    wipe: ResultWipe<SlotId>,
    previous: Phaser.GameObjects.Container | null,
    wait: (ms: number) => Promise<void>,
    kit: UiKit,
    label: string | null,
  ): Promise<Phaser.GameObjects.Container | null> {
    const feel = this.context.feel;
    const alive = (): boolean => this.scene.isActive();
    let veil: Phaser.GameObjects.Rectangle | null = null;
    if (wipe.dip) {
      // The finished room is seen for a moment before the veil takes it away.
      await wait(WIPE_LEAD_MS);
      veil = bleedRect(this, hexOf(this.veilColor()), 1, this.grid.frame)
        .setDepth(VEIL_DEPTH - 1)
        .setAlpha(0);
      await this.fade(veil, 1, feel.get('resultSwapMs') / 2);
      if (!alive()) return null;
    }
    previous?.destroy();

    let holder: Phaser.GameObjects.Container | null = null;
    let curtain: Curtain;
    if (wipe.live) {
      this.stage.setVisible(true);
      curtain = new Curtain(this, this.stage);
    } else {
      this.stage.setVisible(false);
      // Where the live room rests on the result (the landscape result keeps it on the left).
      holder = this.add.container(this.stage.x, this.stage.y);
      holder.add(
        this.add
          .image(ROOM_BOUNDS.left, ROOM_BOUNDS.top, afterSnapshotKey(wipe.slot))
          .setOrigin(0, 0)
          .setScale(1 / RENDER_ZOOM),
      );
      // Over the room, under the portrait and the rest of the screen.
      this.children.moveAbove(holder, this.stage);
      curtain = new Curtain(this, holder);
    }
    const began = curtain.begin(wipe.slot);
    if (veil) {
      await this.fade(veil, 0, feel.get('resultSwapMs') / 2);
      veil.destroy();
    }
    if (began) {
      const chip = label ? this.roomChip(kit, label) : null;
      await wait(WIPE_LEAD_MS);
      if (alive()) {
        // The label thins out over the last stretch of the wipe, so it is gone when the wipe ends.
        const chipMs = feel.get('resultChipMs');
        if (chip) {
          this.time.delayedCall(Math.max(0, feel.get('resultCurtainMs') - chipMs), () =>
            this.tweens.add({ targets: chip, alpha: 0, duration: chipMs }),
          );
        }
        await this.wipe(curtain);
      }
      chip?.destroy();
      curtain.end();
    }
    return holder;
  }

  /** The room's name over a wipe of a several-room order (STYLE §18.2): fades in at once. */
  private roomChip(kit: UiKit, label: string): Phaser.GameObjects.Container {
    const at = this.grid.result.chip;
    const chip = this.add
      .container(at.x, at.y, [
        kit.stretch('payout-plaque', 0, 0, at.w),
        kit.text(0, 0, label, { fontSize: '13px', fontStyle: '600', color: '#ffffff' }),
      ])
      .setDepth(VEIL_DEPTH + 1)
      .setAlpha(0);
    this.tweens.add({ targets: chip, alpha: 1, duration: this.context.feel.get('resultChipMs') });
    return chip;
  }

  private fade(
    target: Phaser.GameObjects.Rectangle,
    alpha: number,
    duration: number,
  ): Promise<void> {
    return new Promise((resolve) =>
      this.tweens.add({ targets: target, alpha, duration, onComplete: () => resolve() }),
    );
  }

  /**
   * From the result to the hub: a fade to white, the hub shows the house just finished. With
   * `nextOrder` (Р7) the hub goes on into the window of the next order by itself.
   */
  private leaveToResultHub(houseId: HouseId | undefined, nextOrder: boolean): void {
    const camera = this.cameras.main;
    camera.fadeOut(300, 255, 255, 255);
    camera.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      // The pictures of the rooms closed earlier have been seen; they are not needed any more.
      for (const slot of this.closedBefore) {
        for (const key of [beforeSnapshotKey(slot), afterSnapshotKey(slot)]) {
          if (this.textures.exists(key)) this.textures.remove(key);
        }
      }
      const data: HubSceneData = { arrival: 'result', finishedHouse: houseId, nextOrder };
      this.scene.start(SceneKey.Hub, data);
    });
  }
}

/** When the stars of the result are in (its buttons wake): the parcel of a run falls then. */
function planResultSettleMs(feel: GameContext['feel']): number {
  return feel.get('resultStarsAtMs') + 3 * feel.get('resultStarMs');
}

/** The longest the result's buttons wait for the parcel: its fall, bounce and opening. */
function giftHoldMs(feel: GameContext['feel']): number {
  return Math.min(
    1200,
    feel.get('parcelFallMs') + feel.get('parcelBounceMs') + feel.get('parcelAutoOpenMs'),
  );
}

/** "Gift: Bath · Loft": the zone and the style of the variant the parcel held. */
function giftVariantLabel(
  t: ReturnType<GameContext['translate']>,
  content: GameContext['content'],
  id: VariantId,
): string {
  const variant = content.variants.get(id);
  if (!variant) return t('result.gift.coins', { coins: 0 });
  return t('result.gift.variant', {
    zone: t(keyOf(`zone.${variant.zoneId}`)),
    style: t(keyOf(`style.${variant.styleId}`)),
  });
}
