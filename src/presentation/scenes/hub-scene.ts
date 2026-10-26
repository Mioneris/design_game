import Phaser from 'phaser';
import type { HubView } from '../../application/hub-view';
import { Animator } from '../animate';
import { Effects } from '../effects';
import type { GameContext } from '../game-context';
import { HubBar } from '../hub-bar';
import { BACKGROUND_TILE_WIDTH, hubDisplayOf, planHub } from '../hub-plan';
import { HubBackdrop, HubHouse } from '../hub-world';
import { BASE_HEIGHT, BASE_WIDTH, HUB_SCREEN, RENDER_ZOOM } from '../layout';
import { OrderCard } from '../order-card';
import { SceneKey } from '../scene-keys';
import type { HubArrival, HubSceneData, RoomSceneData } from '../scene-data';
import { Sfx } from '../sfx';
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

/**
 * The hub: the house of the order seen from the street (TZ, «Мир и уровни»). It draws what the
 * session says (`hubView`) and sends one command, "start the order"; the camera then rides into the
 * window of the room and the room scene takes over. No game rules here.
 */
export class HubScene extends Phaser.Scene {
  private arrival: HubArrival = 'cold';
  private finishedHouse: HubSceneData['finishedHouse'];
  private busy = false;

  private animator!: Animator;
  private sfx!: Sfx;
  private effects!: Effects;
  private stage!: Phaser.GameObjects.Container;
  private backdrop!: HubBackdrop;
  private houses: HubHouse[] = [];
  /** The house the order card is about: the one whose window the zoom rides into. */
  private current!: HubHouse;
  private view!: HubView;
  private bar!: HubBar;
  private card!: OrderCard;
  private veil!: Phaser.GameObjects.Rectangle;

  constructor(private readonly context: GameContext) {
    super(SceneKey.Hub);
  }

  init(data?: Partial<HubSceneData>): void {
    this.arrival = data?.arrival ?? 'cold';
    this.finishedHouse = data?.finishedHouse;
    this.busy = false;
    this.houses = [];
  }

  create(): void {
    const { session, manifest, feel, runtime, hubLayout, platform } = this.context;
    const camera = this.cameras.main;
    camera.setZoom(RENDER_ZOOM).centerOn(BASE_WIDTH / 2, BASE_HEIGHT / 2);
    camera.setBackgroundColor(hubLayout.fieldColor);
    // From the result the hub comes up out of a fade to white (the room's last picture was faded out).
    if (this.arrival === 'result') camera.fadeIn(300, 255, 255, 255);

    this.animator = new Animator(this, feel);
    this.sfx = new Sfx(this);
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
    const planShown = planHub(manifest, hubLayout, hubDisplayOf(shown));
    this.backdrop = new HubBackdrop(
      this,
      planShown.behind,
      panning ? [-1, 0, 1, 2] : [-1, 0, 1],
      feel,
    );
    this.stage.add(this.backdrop.container);
    const first = new HubHouse(this, planShown, 0, this.animator, feel);
    this.stage.add(first.container);
    this.houses.push(first);
    let next: HubHouse | null = null;
    if (panning) {
      const plan = planHub(manifest, hubLayout, hubDisplayOf(this.view));
      next = new HubHouse(this, plan, PAN_DX, this.animator, feel);
      this.stage.add(next.container);
      this.houses.push(next);
    }
    this.current = next ?? first;

    this.bar = new HubBar(this, kit, manifest);
    this.bar.update(this.view, t);
    this.card = new OrderCard(this, kit, manifest, () => this.start());
    this.card.render(this.view, t);
    this.bindMark();

    this.veil = this.add
      .rectangle(0, 0, BASE_WIDTH, BASE_HEIGHT, hex(hubLayout.veilColor))
      .setOrigin(0, 0)
      .setAlpha(0)
      .setDepth(VEIL_DEPTH);

    const unsubscribeRuntime = runtime.subscribe(() => this.scene.restart({ arrival: 'cold' }));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      unsubscribeRuntime();
      this.animator.destroy();
      this.effects.destroy();
      this.backdrop.destroy();
      for (const house of this.houses) house.destroy();
      this.houses = [];
    });

    this.enter(shown, next !== null);
    // Same as the room: the platform learns the game can be tapped once the first frame is drawn.
    // The first launch flies on into the room, which says it itself.
    if (this.arrival !== 'intro') {
      this.game.events.once(Phaser.Core.Events.POST_RENDER, () => platform.gameReady());
    }
  }

  override update(_time: number, delta: number): void {
    this.backdrop?.update(delta);
    for (const house of this.houses) house.update(delta);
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
    const house = this.houses[0] as HubHouse;
    const done = shown.windows.flatMap((w, slot) => (w.state === 'done' ? [slot] : []));
    this.sfx.play(shown.windows.every((w) => w.state === 'done') ? 'houseDone' : 'coin');
    done.forEach((slot, index) =>
      this.time.delayedCall(index * 120, () => {
        const at = house.windowCenters[slot];
        if (at) this.effects.burst(at.x, at.y);
        house.popWindow(slot);
      }),
    );
    this.time.delayedCall(feel.get('hubFinishedHoldMs'), () => {
      if (panning) this.pan();
      else this.fadeUiIn();
    });
  }

  private pan(): void {
    this.sfx.play('zoom');
    this.tween(0, 1, this.context.feel.get('hubPanMs'), 'Cubic.easeInOut', (p) => {
      this.stage.x = -PAN_DX * p;
    }).then(() => this.scene.restart({ arrival: 'panned' }));
  }

  // --- the window of the order ---

  /** Where the camera ends up when the window of the order fills the middle of the screen. */
  private windowTransform(): Transform {
    const slot = this.view.markSlot ?? 0;
    const center = this.current.windowCenters[slot] ?? {
      x: BASE_WIDTH / 2,
      y: BASE_HEIGHT / 2,
    };
    return focusTransform(center, HUB_SCREEN.focus, this.context.feel.get('hubZoomScale'));
  }

  /** Rides into the window; `withUi` says whether there is a card to fade out. */
  private zoomIn(withUi: boolean): void {
    const { feel } = this.context;
    const target = this.windowTransform();
    this.busy = true;
    this.sfx.play('zoom');
    void this.tween(0, 1, feel.get('hubZoomMs'), 'Sine.easeInOut', (p) =>
      this.applyZoom(target, p, withUi),
    ).then(() => {
      const data: RoomSceneData = { from: 'hub' };
      this.scene.start(SceneKey.Room, data);
    });
  }

  /** Comes out of the window: the reverse of `zoomIn`, starting under the veil. */
  private zoomOut(): void {
    const { feel } = this.context;
    const target = this.windowTransform();
    this.applyZoom(target, 1, true);
    this.sfx.play('zoom');
    void this.tween(1, 0, feel.get('hubZoomMs'), 'Sine.easeInOut', (p) =>
      this.applyZoom(target, p, true),
    ).then(() => {
      this.busy = false;
    });
  }

  private applyZoom(target: Transform, progress: number, withUi: boolean): void {
    const at = lerpTransform(IDENTITY, target, progress);
    this.stage.setPosition(at.x, at.y).setScale(at.scale);
    this.veil.setAlpha(veilAlpha(progress, this.context.feel.get('hubVeilFrom')));
    this.setUiAlpha(withUi ? uiAlpha(progress) : 0);
  }

  // --- commands and bits ---

  private start(): void {
    if (this.busy) return;
    const order = this.context.session.startOrder();
    if (!order) return;
    this.zoomIn(true);
  }

  private bindMark(): void {
    const { mark } = this.current;
    if (mark) onTap(mark, () => this.start());
  }

  private setUiAlpha(alpha: number): void {
    this.bar.root.setAlpha(alpha);
    this.card.root.setAlpha(alpha);
  }

  private fadeUiIn(): void {
    const ms = this.context.feel.get('hubUiFadeMs');
    this.tween(0, 1, ms, 'Sine.easeOut', (a) => this.setUiAlpha(a)).then(() => {
      this.busy = false;
    });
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
