import Phaser from 'phaser';
import { ClientFace } from '../../application/client-face';
import { nextEmptyZone, type OptionView, type RoomView } from '../../application/room-view';
import type { GameEvent } from '../../application/game-events';
import { DomainError } from '../../domain/errors';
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
import { BASE_HEIGHT, BASE_WIDTH, RENDER_ZOOM, SCREEN } from '../layout';
import { PortraitView } from '../portrait-view';
import { ResultStub } from '../result-stub';
import { atlasKeysOf, planBefore, planRoom, planVariant, zoneBox } from '../room-plan';
import { RoomCamera } from '../room-camera';
import { RoomWorld } from '../room-world';
import { SceneKey } from '../scene-keys';
import { Sfx } from '../sfx';
import { TrayView } from '../tray-view';
import { UiKit } from '../ui-kit';
import { ZoneStrip } from '../zone-strip';
import { ZoomButtons } from '../zoom-buttons';

const YARD_COLOR = 0x6fa86a;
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
  private sfx!: Sfx;
  private result: ResultStub | null = null;

  constructor(private readonly context: GameContext) {
    super(SceneKey.Room);
  }

  create(): void {
    const { session, manifest, root, feel, runtime } = this.context;
    this.finished = false;
    this.ready = false;
    this.adBusy = false;
    this.face = new ClientFace(() => feel.get('reactHoldMs'));
    this.result = null;

    const camera = this.cameras.main;
    camera.setZoom(RENDER_ZOOM).centerOn(BASE_WIDTH / 2, BASE_HEIGHT / 2);
    camera.setBackgroundColor(YARD_COLOR);

    const order = session.startOrder();
    const first = order?.rooms[0];
    if (!order || !first) {
      this.add
        .text(BASE_WIDTH / 2, BASE_HEIGHT / 2, this.context.translate()('room.noOrder'), {
          fontFamily: 'sans-serif',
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
    this.world = new RoomWorld(this, {
      manifest,
      content: this.context.content,
      animator: this.animator,
      feel,
      stage,
    });
    this.roomCamera = new RoomCamera(this, stage, feel);
    // The hands of the cleaning lie over the room and under the UI: the delivery area, the sparks.
    this.sfx = new Sfx(this);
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
      sfx: this.sfx,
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
      },
      t,
    );

    this.zoom = new ZoomButtons(this, kit, {
      onZoomIn: () => this.roomCamera.zoomIn(this.zoneCenter(this.activeZone)),
      onZoomOut: () => this.roomCamera.zoomOut(),
    });
    const unsubscribeCamera = this.roomCamera.onChange((state) => this.zoom.update(state));
    this.zoom.update(this.roomCamera.state);

    const unsubscribe = session.subscribe((event) => this.onEvent(event));
    const unsubscribeRuntime = runtime.subscribe(() => this.scene.restart());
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
        this.sfx.play('roomClean');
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
    if (option.kind === 'locked') return;
    if (option.kind === 'premium-ad') {
      void this.watchAndUnlock(option);
      return;
    }
    this.time.delayedCall(0, () => this.select(option));
  }

  private select(option: OptionView): void {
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
      const plan = planVariant(manifest, content, option.variantId);
      await this.assets.ensure(atlasKeysOf([plan.item, ...plan.companions]));
      session.grantPremiumVariant(option.variantId);
      this.select(option);
    } catch (error) {
      console.error(error);
    } finally {
      this.adBusy = false;
    }
  }

  private finish(): void {
    const { session } = this.context;
    const t = this.context.translate();
    this.time.delayedCall(0, () => {
      if (this.finished) return;
      try {
        const result = session.finishOrder();
        this.finished = true;
        this.advance?.remove();
        this.roomCamera.setMode('fixed');
        this.result = new ResultStub(this, new UiKit(this, this.context.manifest), result, t, () =>
          this.scene.restart(),
        );
      } catch (error) {
        if (!(error instanceof DomainError)) throw error;
        console.warn(`[room] finish refused: ${error.code} ${error.message}`);
      }
    });
  }
}
