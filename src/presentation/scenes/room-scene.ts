import Phaser from 'phaser';
import { ClientFace } from '../../application/client-face';
import { nextEmptyZone, type OptionView, type RoomView } from '../../application/room-view';
import type { GameEvent } from '../../application/game-events';
import { DomainError } from '../../domain/errors';
import { resultEmotion } from '../../domain/rules';
import type { OrderResult } from '../../domain/order-session';
import type { HouseId } from '../../domain/ids';
import type { SlotId, ZoneId } from '../../domain/ids';
import { Animator } from '../animate';
import { BeforeSnapshot } from '../before-snapshot';
import type { Point } from '../camera-math';
import { AssetLoader } from '../asset-loader';
import { DeliveryZone } from '../delivery-zone';
import { DirtController } from '../dirt-controller';
import { Effects } from '../effects';
import type { GameContext } from '../game-context';
import { HudView } from '../hud-view';
import { BASE_HEIGHT, BASE_WIDTH, FONT_FAMILY, LOADING, RENDER_ZOOM, SCREEN } from '../layout';
import { PortraitView } from '../portrait-view';
import { Curtain } from '../curtain';
import { ResultView } from '../result-view';
import { atlasKeysOf, lookKeyOf, planBefore, planRoom, planVariant, zoneBox } from '../room-plan';
import { RoomCamera } from '../room-camera';
import { RoomWorld } from '../room-world';
import { SceneKey } from '../scene-keys';
import type { HubSceneData, RoomSceneData } from '../scene-data';
import { TrayView } from '../tray-view';
import { TutorialHint } from '../tutorial-hint';
import { tutorialStep, type TutorialStep } from '../../application/tutorial';
import { UiKit } from '../ui-kit';
import { ZoneStrip } from '../zone-strip';
import { ZoomButtons } from '../zoom-buttons';

const YARD_COLOR = 0x6fa86a;
const VEIL_DEPTH = 1000;
const hexOf = (css: string): number => Phaser.Display.Color.HexStringToColor(css).color;
// The room is created first, so the UI that follows is drawn over it (display-list order).

/**
 * The room screen. It draws what the session says (`roomView`) and sends the player's taps to the
 * session as commands; the only state it keeps is which zone's tray is open. No game rules here.
 */
export class RoomScene extends Phaser.Scene {
  private slot!: SlotId;
  private activeZone: ZoneId | null = null;
  /** Which face the client wears now: the held reaction or the mood (the rule is in application). */
  private face!: ClientFace;
  /** Redraws the portrait when the reaction has been held long enough. */
  private faceTimer: Phaser.Time.TimerEvent | null = null;
  private finished = false;
  /** Events are heeded once the first frame of the room is built. */
  private ready = false;
  private adBusy = false;
  /** How the scene was entered: through the window of the hub, or straight (a reload, a language change). */
  private from: RoomSceneData['from'] = 'cold';
  private fromLoading = false;
  private leaving = false;
  /** Veil of the window's colour: covers the room while the hub's camera is still in the window. */
  private veil: Phaser.GameObjects.Rectangle | null = null;
  private advance: Phaser.Time.TimerEvent | null = null;

  private assets!: AssetLoader;
  private animator!: Animator;
  private world!: RoomWorld;
  private roomCamera!: RoomCamera;
  private zoom!: ZoomButtons;
  private portrait!: PortraitView;
  private strip!: ZoneStrip;
  private tray!: TrayView;
  private hud!: HudView;
  private effects!: Effects;
  private deliveryZone!: DeliveryZone;
  private dirt!: DirtController;
  private snapshot!: BeforeSnapshot;
  private stage!: Phaser.GameObjects.Container;
  private result: ResultView | null = null;
  /** The finger of the first order; null once the tutorial has been passed. */
  private hint: TutorialHint | null = null;
  /** What `refresh` saw last, to tell a change from the first look (null/undefined: not seen yet). */
  private lastCanFinish: boolean | null = null;
  private lastStep: TutorialStep | null = null;

  constructor(private readonly context: GameContext) {
    super(SceneKey.Room);
  }

  init(data?: Partial<RoomSceneData>): void {
    this.from = data?.from ?? 'cold';
    this.fromLoading = data?.fromLoading ?? false;
  }

  create(): void {
    const { session, manifest, root, feel, runtime } = this.context;
    this.finished = false;
    this.leaving = false;
    this.veil = null;
    this.ready = false;
    this.adBusy = false;
    this.face = new ClientFace(() => feel.get('reactHoldMs'));
    this.result = null;
    this.hint = null;
    this.lastCanFinish = null;
    this.lastStep = null;

    const camera = this.cameras.main;
    camera.setZoom(RENDER_ZOOM).centerOn(BASE_WIDTH / 2, BASE_HEIGHT / 2);
    camera.setBackgroundColor(YARD_COLOR);
    if (this.from === 'hub') this.covered(1);
    if (this.fromLoading) camera.fadeIn(LOADING.fadeMs, ...LOADING.rgb);

    const order = session.startOrder();
    const first = order?.rooms[0];
    if (!order || !first) {
      this.add
        .text(BASE_WIDTH / 2, BASE_HEIGHT / 2, this.context.translate()('room.noOrder'), {
          fontFamily: FONT_FAMILY,
          fontSize: '16px',
          color: '#ffffff',
          resolution: RENDER_ZOOM,
        })
        .setOrigin(0.5);
      return;
    }
    this.slot = first.id;

    this.assets = new AssetLoader(this, manifest, root);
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
    this.roomCamera = new RoomCamera(this, stage, feel);
    // The hands of the cleaning lie over the room and under the UI: the delivery area, the sparks.
    this.effects = new Effects(this, feel);
    this.deliveryZone = new DeliveryZone(this, SCREEN.deliveryWindow, feel, this.animator);
    this.dirt = new DirtController({
      scene: this,
      stage,
      world: this.world,
      session,
      slot: this.slot,
      feel,
      effects: this.effects,
      audio: this.context.audio,
      zone: this.deliveryZone,
      passThrough: [this.roomCamera.surface],
    });
    this.snapshot = new BeforeSnapshot(this, manifest, feel);
    this.portrait = new PortraitView(this, kit, manifest, feel);
    // The tray's backdrop first: the zone tabs stand on it.
    this.tray = new TrayView(this, kit, {
      manifest,
      content: this.context.content,
      onPick: (option) => this.pick(option),
    });
    this.strip = new ZoneStrip(this, kit, (zone) => this.selectZone(zone));
    this.hud = new HudView(
      this,
      kit,
      {
        rooms: order.rooms.map((r) => r.roomTypeId),
        current: 0,
        animator: this.animator,
        feel,
        onDone: () => this.finish(),
        onBack: () => this.leaveToHub(),
      },
      t,
    );

    this.zoom = new ZoomButtons(this, kit, {
      onZoomIn: () => {
        this.context.audio.play('zoomClick');
        this.roomCamera.zoomIn(this.zoneCenter(this.activeZone));
      },
      onZoomOut: () => {
        this.context.audio.play('zoomClick');
        this.roomCamera.zoomOut();
      },
    });
    if (session.tutorialActive)
      this.hint = new TutorialHint(this, kit, { feel, stage, world: this.world });
    const unsubscribeCamera = this.roomCamera.onChange((state) => this.zoom.update(state));
    this.zoom.update(this.roomCamera.state);

    const unsubscribe = session.subscribe((event) => this.onEvent(event));
    // A new language rebuilds the room; once the order is finished there is no room to rebuild.
    let language = runtime.current.language;
    const unsubscribeRuntime = runtime.subscribe((state) => {
      if (state.language === language) return;
      language = state.language;
      if (!this.finished) return this.scene.restart();
      const data: HubSceneData = { arrival: 'cold' };
      this.scene.start(SceneKey.Hub, data);
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      unsubscribe();
      unsubscribeRuntime();
      unsubscribeCamera();
      this.advance?.remove();
      this.faceTimer?.remove();
      this.dirt.destroy();
      this.deliveryZone.destroy();
      this.effects.destroy();
      this.snapshot.destroy();
      this.roomCamera.destroy();
      this.zoom.destroy();
      this.animator.destroy();
      this.strip.destroy();
      this.hint?.destroy();
    });

    void this.begin(view);
  }

  override update(_time: number, delta: number): void {
    this.roomCamera?.update(delta);
  }

  /** The first frame needs the lazy atlas too when a premium variant was already chosen (a saved order). */
  private async begin(view: RoomView): Promise<void> {
    const { manifest, content } = this.context;
    const keys = atlasKeysOf([
      ...planRoom(manifest, content, view).map((i) => i.plan),
      ...planBefore(manifest, view, true).map((i) => i.plan),
    ]);
    try {
      await this.assets.ensure(keys);
    } catch (error) {
      console.error(error);
    }
    this.ready = true;
    this.snapshot.capture(view);
    this.refresh(false);
    this.game.events.once(Phaser.Core.Events.POST_RENDER, () => this.context.platform.gameReady());
    this.uncover();
  }

  /** The veil over the whole screen, in the colour of the lit window (hub.json). */
  private covered(alpha: number): Phaser.GameObjects.Rectangle {
    this.veil ??= this.add
      .rectangle(0, 0, BASE_WIDTH, BASE_HEIGHT, hexOf(this.context.hubLayout.veilColor))
      .setOrigin(0, 0)
      .setDepth(VEIL_DEPTH)
      .setInteractive();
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
      },
    });
  }

  /** The back button: the veil comes over the room, then the hub's camera comes out of the window. */
  private leaveToHub(): void {
    if (this.leaving || this.finished || this.adBusy) return;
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
        this.face.react(event.emotion, this.time.now);
        this.refresh(true);
        if (event.previousVariantId === null) this.scheduleAdvance(event.zoneId);
        return;
      case 'RoomCleaned':
        if (event.slotId !== this.slot) return;
        this.refresh(false);
        return;
      case 'PremiumGranted':
      case 'CleaningTaskCompleted':
        this.refresh(false);
        return;
      default:
    }
  }

  private refresh(react: boolean): void {
    if (this.finished) return;
    const { session } = this.context;
    const view = session.roomView(this.slot);
    const t = this.context.translate();
    const zone = view.zones.find((z) => z.zoneId === this.activeZone);
    this.world.sync(view, this.activeZone);
    this.roomCamera.setMode(view.cameraMode);
    this.showFace(view, react);
    this.strip.render(view, this.activeZone, t);
    this.tray.render(view, zone, t);
    this.hud.update(view, t);
    this.cueProgress(view);
    this.hint?.set(
      tutorialStep(view),
      {
        view,
        pickIndex: zone?.options.findIndex((o) => o.kind === 'open' || o.kind === 'trial') ?? -1,
      },
      t,
    );
  }

  /** "Done" waking up and a step of the tutorial being met have a sound each; the first look has none. */
  private cueProgress(view: RoomView): void {
    const { audio } = this.context;
    if (this.lastCanFinish === false && view.canFinish) audio.play('ready');
    this.lastCanFinish = view.canFinish;
    if (!this.hint) return;
    const step = tutorialStep(view);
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
    this.faceTimer = this.time.delayedCall(left, () =>
      this.showFace(this.context.session.roomView(this.slot), false),
    );
  }

  /** The world point the camera rides to for a zone: the middle of its item (the highlight ring's). */
  private zoneCenter(zone: ZoneId | null): Point | null {
    if (!zone) return null;
    const { manifest, content, session } = this.context;
    const box = zoneBox(manifest, content, session.roomView(this.slot), zone);
    return box ? { x: box.x + box.w / 2, y: box.y + box.h / 2 } : null;
  }

  /** The active zone changed: the camera follows it (nothing happens while the camera is fixed). */
  private moveCameraTo(zone: ZoneId): void {
    const center = this.zoneCenter(zone);
    if (center) this.roomCamera.focusZone(center);
  }

  private selectZone(zone: ZoneId): void {
    this.context.audio.play('tap');
    this.advance?.remove();
    this.activeZone = zone;
    this.moveCameraTo(zone);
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
      this.activeZone = target;
      this.moveCameraTo(target);
      this.refresh(false);
    });
  }

  private pick(option: OptionView): void {
    if (option.kind === 'locked') {
      this.context.audio.play('nope');
      return;
    }
    if (option.kind === 'premium-ad') {
      void this.watchAndUnlock(option);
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
   * Premium card: a rewarded ad, then its atlas, then the unlock and the pick. Closed or failed
   * ads change nothing and the card stays closed.
   */
  private async watchAndUnlock(option: OptionView): Promise<void> {
    if (this.adBusy) return;
    this.adBusy = true;
    try {
      const result = await this.context.ads.showRewarded();
      if (result !== 'watched' || this.finished || !this.scene.isActive()) return;
      const { manifest, content, session } = this.context;
      // The ad decides the look: the same one every time for this order, room and zone.
      const view = session.roomView(this.slot);
      if (this.activeZone === null) return;
      const look = session.premiumPick(this.slot, this.activeZone);
      const plan = planVariant(manifest, content, look, lookKeyOf(view));
      await this.assets.ensure(atlasKeysOf([plan.item, ...plan.companions]));
      session.grantPremiumVariant(look);
      this.select({ ...option, variantId: look, kind: 'premium-ready' });
    } catch (error) {
      console.error(error);
    } finally {
      this.adBusy = false;
    }
  }

  private finish(): void {
    const { session } = this.context;
    this.time.delayedCall(0, () => {
      if (this.finished) return;
      try {
        // Once the order is finished the session has no room view; keep what the result needs.
        const view = session.roomView(this.slot);
        const houseId = session.street.currentHouse()?.id;
        const balanceBefore = session.balance;
        const result = session.finishOrder();
        this.finished = true;
        this.hint?.set(null, { view, pickIndex: -1 }, this.context.translate());
        this.advance?.remove();
        this.roomCamera.setMode('fixed');
        void this.showResult(result, view, balanceBefore, houseId);
      } catch (error) {
        if (!(error instanceof DomainError)) throw error;
        console.warn(`[room] finish refused: ${error.code} ${error.message}`);
      }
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
  ): Promise<void> {
    const { feel, session, ads, manifest } = this.context;
    const t = this.context.translate();
    const wait = (ms: number): Promise<void> =>
      new Promise((resolve) => this.time.delayedCall(ms, resolve));
    const alive = (): boolean => this.scene.isActive();

    this.faceTimer?.remove();
    this.portrait.render(view, resultEmotion(result.stars), t, true);
    const away = [this.strip.root, this.tray.root, this.hud.root, this.zoom.root];
    this.tweens.add({ targets: away, alpha: 0, duration: feel.get('resultFadeMs') });
    // The camera is on its way back to the overview, which is the picture of "before".
    await wait(Math.max(feel.get('resultFadeMs'), feel.get('cameraTravelMs')) + 80);
    if (!alive()) return;

    const curtain = new Curtain(this, this.stage);
    if (curtain.begin(this.slot)) {
      await wait(350);
      if (!alive()) return;
      this.context.audio.play('curtain');
      await new Promise<void>((resolve) =>
        this.tweens.addCounter({
          from: 0,
          to: 1,
          duration: feel.get('resultCurtainMs'),
          ease: 'Sine.easeInOut',
          onUpdate: (tween: Phaser.Tweens.Tween) => curtain.setProgress(tween.getValue() ?? 1),
          onComplete: () => resolve(),
        }),
      );
      curtain.end();
    }
    if (!alive()) return;

    this.result = new ResultView({
      scene: this,
      kit: new UiKit(this, manifest),
      t,
      audio: this.context.audio,
      effects: this.effects,
      feel,
      result,
      balanceBefore,
      bonusOffer: session.rewardOffer?.bonus ?? null,
      onDouble: async () => {
        const shown = await ads.showRewarded();
        if (shown !== 'watched' || !alive()) return null;
        return session.doubleLastPayout();
      },
      onNext: async () => {
        if (session.interstitialDue) {
          try {
            await ads.showInterstitial();
          } catch (error) {
            console.error(error);
          }
        }
        if (alive()) this.leaveToResultHub(houseId);
      },
    });
    await this.result.play();
  }

  /** From the result to the hub: a fade to white, the hub shows the house just finished. */
  private leaveToResultHub(houseId: HouseId | undefined): void {
    const camera = this.cameras.main;
    camera.fadeOut(300, 255, 255, 255);
    camera.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      const data: HubSceneData = { arrival: 'result', finishedHouse: houseId };
      this.scene.start(SceneKey.Hub, data);
    });
  }
}
