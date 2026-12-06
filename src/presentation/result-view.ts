import type Phaser from 'phaser';
import type { FeelSettings } from '../application/feel';
import type { Translate, TranslationKey } from '../application/i18n';
import type { RoomView } from '../application/room-view';
import type { Coins } from '../domain/ids';
import type { OrderResult } from '../domain/order-session';
import { mulberry32 } from '../domain/rng';
import { resultEmotion } from '../domain/rules';
import type { AudioService } from './audio';
import type { Effects } from './effects';
import { INK } from './layout';
import type { ResultGrid } from './room-grid';
import { FRAME_BLEED } from './frame-bleed';
import type { PortraitView } from './portrait-view';
import {
  easeInCubic,
  easeOutBack,
  easeOutCubic,
  planResultTimeline,
  span,
  type ResultTimeline,
} from './result-sequence';
import { onTap, sinkOnPress, type Button, type UiKit } from './ui-kit';

/** Pitch of the three star notes, cents above the base sound. */
const STAR_NOTES = [0, 300, 600];
const TITLE_KEYS: readonly TranslationKey[] = [
  'result.title.0',
  'result.title.1',
  'result.title.2',
  'result.title.3',
];
const REPLY_KEYS: readonly TranslationKey[] = [
  'result.reply.0',
  'result.reply.1',
  'result.reply.2',
  'result.reply.3',
];
const CONFETTI = ['confetti-pink', 'confetti-teal', 'confetti-gold', 'confetti-green'];
/** Colours of the plaque's amount and of the zones line (STYLE §18.2). */
const GOLD_TOP = '#ffd15c';
const LINE_COLOR = '#7e6f84';
const CONFETTI_SEED = 7;
/** A frame longer than this is a stall (a hidden tab): the clock does not jump over it. */
const MAX_FRAME_MS = 64;
/** How far a coin arcs up on its way to the counter. */
const COIN_ARC = 34;
/** The counter hops by this share on each landing, for this long. */
const COUNTER_BUMP = 0.14;
const COUNTER_BUMP_MS = 140;
const SPARK_ORBIT = 18;
const SPARK_REACH = 22;

export interface ResultDeps {
  readonly scene: Phaser.Scene;
  readonly kit: UiKit;
  readonly t: Translate;
  readonly audio: AudioService;
  readonly effects: Effects;
  readonly feel: FeelSettings;
  readonly result: OrderResult;
  /** The client of the room: the face and the bubble answer to the stars, the portrait hops on them. */
  readonly portrait: PortraitView;
  readonly view: RoomView;
  /** Coins in the wallet before the payout, so that the counter can count up to the balance. */
  readonly balanceBefore: Coins;
  /** What the rewarded ad would add on top; null when there is no offer. */
  readonly bonusOffer: Coins | null;
  /** Label of the invitation to buy the style the order tried for free; null when there is none. */
  readonly offerLabel: string | null;
  /** The invitation was tapped: the caller opens the catalog on that style. */
  readonly onOffer: () => void;
  /** Shows the ad and pays the bonus: the coins paid, or null when the ad was not watched. */
  readonly onDouble: () => Promise<Coins | null>;
  /**
   * The main button. With `nextOrder` it is "Next order" (Р7: the caller shows the interstitial and
   * starts the next order) and the smaller "Hub" (`onHub`) stands beside it; without, it is "Next"
   * and leads to the hub.
   */
  readonly onNext: () => Promise<void>;
  readonly nextOrder: boolean;
  readonly onHub: () => Promise<void>;
  /** The streak line (Р7: which order in a row and what it added); null for the first of a run. */
  readonly streakLine: string | null;
  /** Where the panel and everything on it stand (STYLE §18.2; landscape §21.7). */
  readonly grid: ResultGrid;
}

/** A game object with a rest place and size; the frame moves it from there (`put`). */
interface Part {
  readonly obj:
    | Phaser.GameObjects.Image
    | Phaser.GameObjects.Container
    | Phaser.GameObjects.Text
    | Phaser.GameObjects.NineSlice;
  readonly x: number;
  readonly y: number;
  readonly unit: number;
}

/** A button wrapped for the entrance: the wrapper rises and grows, the button inside sinks on a press. */
interface Slot {
  readonly part: Part;
  readonly button: Button;
}

interface FlyingCoin {
  readonly image: Phaser.GameObjects.Image;
  readonly unit: number;
  readonly startMs: number;
  started: boolean;
  landed: boolean;
}

interface Flight {
  readonly coins: FlyingCoin[];
  per: number;
  readonly fromX: number;
  readonly fromY: number;
  landed: number;
  readonly resolve: () => void;
}

/**
 * The result screen over the finished room (STYLE §18): the panel, the ribbon, the stars one by
 * one, the payout flying into the coin counter, the rewarded ×2 and the way on to the hub. The
 * moments come from `planResultTimeline`; every frame is a pure function of the clock `t` (ms from
 * the end of the last wipe), so the screen can be seen at any moment. The numbers come from the
 * order's result; what the buttons do is the caller's.
 */
export class ResultView {
  readonly root: Phaser.GameObjects.Container;
  private readonly timeline: ResultTimeline;
  private readonly frames: ((t: number) => void)[] = [];
  private readonly counter: Phaser.GameObjects.Text;
  private readonly next: Slot;
  /** "Hub" beside "Next order" (Р7); null when the main button itself leads to the hub. */
  private readonly hub: Slot | null;
  private readonly double: Slot | null;
  /** The buttons wait for a parcel being unpacked over the screen (Р7). */
  private held = false;
  private offer: Slot | null;
  private readonly flights: Flight[] = [];
  private readonly counterTarget: { x: number; y: number };
  private shown: number;
  private clock = -1;
  private lastLandMs = -Infinity;
  private live = false;
  private busy = false;
  private frozen = false;
  private doubleGone = false;
  private destroyed = false;

  constructor(private readonly deps: ResultDeps) {
    const { scene, kit, t, result, feel } = deps;
    const at = this.deps.grid;
    this.shown = deps.balanceBefore;
    this.timeline = planResultTimeline(result.stars, result.payout, {
      starsAtMs: feel.get('resultStarsAtMs'),
      litStarMs: feel.get('resultStarMs'),
      emptyStarMs: feel.get('resultEmptyStarMs'),
      coinStepMs: feel.get('resultCoinStepMs'),
      coinMs: feel.get('resultCoinMs'),
      maxCoins: feel.get('resultMaxCoins'),
    });
    const line = this.timeline;
    const settle = line.settleMs;
    this.counterTarget = { x: at.counter.x - at.counter.w / 2 + 16, y: at.counter.y };
    const children: Phaser.GameObjects.GameObject[] = [];
    const add = <T extends Part['obj']>(obj: T): Part => {
      children.push(obj);
      return { obj, x: obj.x, y: obj.y, unit: obj.scaleX };
    };

    // Coin counter: the hub's own, it appears with the panel.
    const pill = add(
      kit.button({
        id: 'counter-pill',
        x: at.counter.x,
        y: at.counter.y,
        width: at.counter.w,
        label: '',
        color: INK,
        ledge: 2,
      }).container,
    );
    const counterCoin = add(kit.image('coin', this.counterTarget.x, at.counter.y));
    this.counter = kit.text(at.counter.x + 10, at.counter.y - 1, String(this.shown), {
      fontSize: '14px',
      fontStyle: 'bold',
    });
    children.push(this.counter);

    // The panel and the ribbon.
    // Р8a: the panel goes on down past the frame (one part with it, so it moves and fades along),
    // so a tall phone shows its cream under it, as under the card and the tray (decision 30.10.2026).
    // Over the panel's rounded bottom and its ledge: the panel simply has no bottom on a tall phone.
    // Р8c: the landscape panel ends inside the frame (STYLE §21.7), whole, with its bottom.
    const PANEL_OVERLAP = 26;
    const panel = add(
      scene.add.container(at.panel.x, at.panel.y, [
        kit.stretch('result-panel', 0, 0, at.panel.w),
        ...(at.panelBelow
          ? [
              kit.stretchBelow(
                'result-panel',
                0,
                at.panel.h / 2 - PANEL_OVERLAP,
                at.panel.w,
                FRAME_BLEED + PANEL_OVERLAP,
              ),
            ]
          : []),
      ]),
    );
    const ribbonArt = result.stars >= 2 ? 'result-ribbon' : 'result-ribbon-calm';
    const ribbon = add(
      scene.add.container(at.ribbon.x, at.ribbon.y, [
        kit.stretch(ribbonArt, 0, 0, at.ribbon.w),
        kit.text(0, -1, t(TITLE_KEYS[result.stars] ?? TITLE_KEYS[0]!), {
          fontSize: '18px',
          fontStyle: 'bold',
          color: '#ffffff',
          shadow: { offsetX: 0, offsetY: 2, color: 'rgba(47,31,77,0.55)', fill: true },
        }),
      ]),
    );
    this.frames.push((now) => {
      const v = easeOutCubic(span(now, 0, feel.get('resultPanelMs')));
      this.put(panel, 0, (1 - v) * 34, 1, 0, v);
      const fade = span(now, 0, feel.get('resultPanelMs'));
      this.put(pill, 0, 0, 1, 0, fade);
      this.put(counterCoin, 0, 0, 1, 0, fade);
      this.counter.setAlpha(fade);
      const w = easeOutBack(
        span(now, feel.get('resultRibbonDelayMs'), feel.get('resultRibbonMs')),
        1.5,
      );
      this.put(
        ribbon,
        0,
        (1 - Math.min(1.2, Math.max(0, w))) * -14,
        0.55 + 0.45 * w,
        0,
        span(now, feel.get('resultRibbonDelayMs'), 120),
      );
    });

    // The stars: socket, rays, star, ring and four sparks for a lit one; an unlit one only stands.
    const ribbonAt = children.indexOf(ribbon.obj);
    this.addStars(add);
    // The rays are the first pieces of the stars, right after the ribbon: the ribbon goes over them,
    // so a ray never crosses the title (STYLE §18.2: the light stays inside the panel).
    const rayCount = line.stars.filter((star) => star.lit).length;
    children.splice(ribbonAt, 1);
    children.splice(ribbonAt + rayCount, 0, ribbon.obj);

    // The zones line and the payout plaque.
    const withOffer = deps.offerLabel !== null;
    const px = withOffer ? at.payout.xWithOffer : at.payout.x;
    const zonesY = deps.streakLine ? at.streak.zonesY : at.zones.y;
    const zones = add(
      kit.text(at.zones.x, zonesY, t('result.zones', { n: result.matched, m: result.total }), {
        fontSize: '12px',
        fontStyle: '500',
        color: LINE_COLOR,
      }),
    );
    const payoutY = this.payoutY();
    const plaque = add(kit.stretch('payout-plaque', px, payoutY, at.payout.w));
    const plaqueCoin = add(kit.image('coin', px + at.payout.coinDx, payoutY - 1));
    const amount = kit
      .text(px + at.payout.textDx, payoutY - 1, t('result.payout', { coins: result.payout }), {
        fontSize: '18px',
        fontStyle: 'bold',
        color: GOLD_TOP,
      })
      .setOrigin(0, 0.5);
    const amountPart = add(amount);
    const streak = deps.streakLine
      ? add(
          // Beside the offer button the line stands over the plaque, clear of the button's edge.
          kit.text(
            deps.offerLabel !== null ? at.payout.xWithOffer : at.streak.x,
            at.streak.y,
            deps.streakLine,
            {
              fontSize: '11px',
              fontStyle: 'bold',
              color: LINE_COLOR,
            },
          ),
        )
      : null;
    this.frames.push((now) => {
      const u = span(now, settle, feel.get('resultPlaqueMs'));
      const v = easeOutBack(u, 1.6);
      const o = Math.min(1, u * 3);
      this.put(plaque, 0, 0, 0.5 + 0.5 * v, 0, o);
      this.put(plaqueCoin, 0, 0, (0.5 + 0.5 * v) * at.payout.coinScale, 0, o);
      this.put(amountPart, 0, 0, 0.5 + 0.5 * v, 0, o);
      const z = span(now, settle + feel.get('resultZonesDelayMs'), feel.get('resultInfoMs'));
      this.put(zones, 0, (1 - easeOutCubic(z)) * 6, 1, 0, z);
      if (streak) this.put(streak, 0, (1 - easeOutCubic(z)) * 6, 1, 0, z);
    });

    // The buttons: "Next order" and "Hub" (or the one "Next" to the hub), "×2" and the offer when
    // there are any.
    const plain = deps.bonusOffer === null;
    const pair = at.buttons.pair;
    const nextAt = deps.nextOrder
      ? { x: plain ? pair.next.xPlain : pair.next.x, w: plain ? pair.next.wPlain : pair.next.w }
      : {
          x: plain ? at.buttons.next.xPlain : at.buttons.next.x,
          w: plain ? at.buttons.next.wPlain : at.buttons.next.w,
        };
    this.next = this.slot(
      kit.button({
        id: 'btn-primary',
        x: 0,
        y: 0,
        width: nextAt.w,
        label: t(deps.nextOrder ? 'result.nextOrder' : 'result.next'),
        fontSize: deps.nextOrder ? 14 : 16,
        shadow: true,
        ledge: 4,
      }),
      nextAt.x,
      at.buttons.y,
      children,
    );
    onTap(
      this.next.button.background,
      () => void this.goNext(),
      sinkOnPress(this.next.button.container),
    );
    this.hub = null;
    if (deps.nextOrder) {
      const hub = this.slot(
        kit.button({
          id: 'btn-secondary',
          x: 0,
          y: 0,
          width: plain ? pair.hub.wPlain : pair.hub.w,
          label: t('result.hub'),
          fontSize: 13,
          color: INK,
          ledge: 4,
        }),
        plain ? pair.hub.xPlain : pair.hub.x,
        at.buttons.y,
        children,
      );
      onTap(hub.button.background, () => void this.goHub(), sinkOnPress(hub.button.container));
      this.hub = hub;
    }
    this.double = null;
    if (deps.bonusOffer !== null) {
      this.double = this.addDouble(
        deps.bonusOffer,
        children,
        deps.nextOrder ? pair.double : at.buttons.double,
      );
    }
    this.offer = null;
    if (deps.offerLabel !== null) {
      const offer = this.slot(
        kit.button({
          id: 'btn-secondary',
          x: 0,
          y: 0,
          width: at.offer.w,
          label: deps.offerLabel,
          fontSize: 14,
          color: INK,
          ledge: 4,
        }),
        at.offer.x,
        at.offer.y + (payoutY - at.payout.y),
        children,
      );
      onTap(
        offer.button.background,
        () => this.deps.onOffer(),
        sinkOnPress(offer.button.container),
      );
      this.offer = offer;
    }
    const rise = (slot: Slot, delay: number, lift: number, now: number): number => {
      const a = span(now, settle + delay, feel.get('resultInfoMs'));
      this.put(
        slot.part,
        0,
        (1 - easeOutCubic(a)) * lift,
        0.85 + 0.15 * easeOutBack(a, 1.4),
        0,
        Math.min(1, a * 3),
      );
      return a;
    };
    this.frames.push((now) => {
      rise(this.next, 0, 14, now);
      if (this.hub) rise(this.hub, feel.get('resultDoubleDelayMs'), 14, now);
      if (this.offer) rise(this.offer, feel.get('resultOfferDelayMs'), 10, now);
    });

    this.addConfetti(children);
    this.root = scene.add.container(0, 0, children);
    for (const slot of this.slots()) slot.button.setEnabled(false);
    this.apply(-1);
  }

  /**
   * A parcel is unpacked over the screen (Р7): the buttons wait for it, then come back as they were.
   * The caller keeps the wait within docs/FEEL.md (no more than 1.2 s of blocked input).
   */
  async hold(until: Promise<void>): Promise<void> {
    this.held = true;
    this.syncButtons();
    try {
      await until;
    } finally {
      this.held = false;
      if (!this.destroyed) this.syncButtons();
    }
  }

  /** Coins that came besides the payout (Р7: the parcel of a run) fly from `from` into the counter. */
  addCoins(amount: Coins, from: { x: number; y: number }): Promise<void> {
    if (this.destroyed || amount <= 0) return Promise.resolve();
    return this.launch(amount, from, Math.max(0, this.clock));
  }

  /** The catalog was used over the screen: the counter shows the wallet, a bought style drops its offer. */
  refreshWallet(coins: Coins, offerOpen: boolean): void {
    // The wallet already holds the coins still in the air: their landings must not count them twice.
    for (const flight of this.flights) flight.per = 0;
    this.shown = coins;
    this.counter.setText(String(coins));
    if (!offerOpen && this.offer) {
      this.offer.part.obj.destroy();
      this.offer = null;
    }
  }

  /**
   * Starts the clock: the panel comes in, the stars strike one by one, the coins fly; the buttons
   * are live from the moment the third star ends. Resolves when the last coin has landed.
   */
  play(): Promise<void> {
    this.deps.scene.events.on('update', this.onUpdate, this);
    this.clock = 0;
    const done = this.launch(
      this.deps.result.payout,
      this.plaqueCoinPoint(),
      this.timeline.settleMs,
    );
    this.reveal();
    return done;
  }

  /** The scene shuts down (or the screen goes): the clock stops and the flying coins are let go. */
  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.deps.scene.events.off('update', this.onUpdate, this);
    for (const flight of this.flights.splice(0)) flight.resolve();
    this.frames.length = 0;
    this.root.destroy();
  }

  /** The face and the bubble answer to the stars. */
  private reveal(): void {
    const { portrait, view, result, t, feel } = this.deps;
    portrait.reply(
      view,
      resultEmotion(result.stars),
      t(REPLY_KEYS[result.stars] ?? REPLY_KEYS[0]!),
      t,
      feel.get('resultBubbleDelayMs'),
      feel.get('resultBubbleMs'),
    );
  }

  /**
   * Dev: stops the clock and shows the screen at `ms` (forward only: landed coins do not come
   * back), the way the slider of prototypes/result.html does. For checking frames, not for the game.
   */
  seek(ms: number): void {
    this.frozen = true;
    this.clock = ms;
    this.apply(ms);
  }

  private readonly onUpdate = (_time: number, delta: number): void => {
    if (this.frozen || this.destroyed) return;
    this.clock += Math.min(MAX_FRAME_MS, delta);
    this.apply(this.clock);
  };

  private apply(now: number): void {
    for (const frame of this.frames) frame(now);
    if (now >= this.timeline.settleMs && !this.live) this.wake();
    this.moveFlights(now);
    const bump = Math.max(0, 1 - (now - this.lastLandMs) / COUNTER_BUMP_MS);
    this.counter.setScale(1 + COUNTER_BUMP * bump);
  }

  /** The third star has ended: the buttons are live at once, while the coins are still flying. */
  private wake(): void {
    this.live = true;
    this.syncButtons();
  }

  private slots(): Slot[] {
    return [this.next, this.hub, this.double, this.offer].filter((s): s is Slot => s !== null);
  }

  /** Every button as the state says: live once the stars are in, not while busy or held, ×2 once. */
  private syncButtons(): void {
    const on = this.live && !this.busy && !this.held;
    this.next.button.setEnabled(on);
    this.hub?.button.setEnabled(on);
    this.double?.button.setEnabled(on && !this.doubleGone);
    this.offer?.button.setEnabled(this.live && !this.held);
  }

  private put(
    part: Part,
    dx: number,
    dy: number,
    scale: number,
    angle: number,
    alpha: number,
  ): void {
    part.obj
      .setPosition(part.x + dx, part.y + dy)
      .setScale(part.unit * scale)
      .setAngle(angle)
      .setAlpha(alpha);
  }

  /** A button standing in a wrapper at (x, y), added to the screen's children. */
  private slot(
    button: Button,
    x: number,
    y: number,
    children: Phaser.GameObjects.GameObject[],
  ): Slot {
    const wrapper = this.deps.scene.add.container(x, y, [button.container]);
    children.push(wrapper);
    return { part: { obj: wrapper, x, y, unit: 1 }, button };
  }

  private addDouble(
    bonus: Coins,
    children: Phaser.GameObjects.GameObject[],
    place: { readonly x: number; readonly w: number },
  ): Slot {
    const { kit, t, feel } = this.deps;
    const at = this.deps.grid;
    const button = kit.button({
      id: 'btn-gold',
      x: 0,
      y: 0,
      width: place.w,
      label: t('result.double', { coins: bonus }),
      fontSize: 14,
      color: INK,
      ledge: 4,
    });
    // Icon and label as one group, centred on the button.
    const icon = kit.image('icon-ad', 0, 0);
    const gap = 5;
    const group = icon.displayWidth - 6 + gap + button.text.width;
    const left = -group / 2;
    icon.setPosition(left + 5, -3);
    button.text.setX(left + icon.displayWidth - 6 + gap + button.text.width / 2);
    button.container.add(icon);
    const slot = this.slot(button, place.x, at.buttons.y, children);
    onTap(button.background, () => void this.goDouble(), sinkOnPress(button.container));
    const glint = kit.image('fx-sparkle', place.x + place.w / 2 - 14, at.buttons.y - 24);
    children.push(glint);
    const glintPart: Part = { obj: glint, x: glint.x, y: glint.y, unit: glint.scaleX };
    this.frames.push((now) => {
      if (this.doubleGone) return;
      const settle = this.timeline.settleMs;
      const a = span(now, settle + feel.get('resultDoubleDelayMs'), feel.get('resultInfoMs'));
      const period = feel.get('resultPulsePeriodMs');
      const q =
        now > settle + feel.get('resultIdleDelayMs')
          ? ((((now - settle - feel.get('resultIdleDelayMs')) % period) + period) % period) / period
          : 1;
      const beat = q < 0.2 ? Math.sin((Math.PI * q) / 0.2) : 0;
      const spark = q < 0.26 ? Math.sin((Math.PI * q) / 0.26) : 0;
      const pulse = 1 + (feel.get('resultPulseScale') - 1) * beat;
      this.put(
        slot.part,
        0,
        (1 - easeOutCubic(a)) * 14,
        (0.85 + 0.15 * easeOutBack(a, 1.4)) * pulse,
        0,
        Math.min(1, a * 3),
      );
      this.put(glintPart, 0, 0, spark * 0.9, 0, spark > 0 ? 1 : 0);
    });
    return slot;
  }

  /** Sockets, rays, stars, rings and sparks (STYLE §18.2 and §18.4). */
  private addStars(add: <T extends Part['obj']>(obj: T) => Part): void {
    const { kit, feel, audio } = this.deps;
    const at = this.deps.grid;
    const line = this.timeline;
    // The rays lie under every socket (STYLE §18.2: light behind the stars).
    const rays = at.stars.map((s, i) =>
      line.stars[i]?.lit ? add(kit.image('result-rays', s.x, s.y - at.rays.lift)) : null,
    );
    const sockets = at.stars.map((s) => add(kit.image('star-socket', s.x, s.y)));
    const stars = at.stars.map((s, i) =>
      add(
        kit.image(line.stars[i]?.lit ? 'result-star' : 'result-star-empty', s.x, s.y - at.starLift),
      ),
    );
    const rings = at.stars.map((s, i) =>
      line.stars[i]?.lit ? add(kit.image('fx-ring', s.x, s.y)) : null,
    );
    const sparks = at.stars.map((s, i) =>
      line.stars[i]?.lit ? [0, 1, 2, 3].map(() => add(kit.image('fx-sparkle', s.x, s.y))) : [],
    );
    for (const [i, s] of at.stars.entries()) {
      const beat = line.stars[i]!;
      const socket = sockets[i]!;
      const star = stars[i]!;
      const ray = rays[i];
      const ring = rings[i];
      const burst = sparks[i]!;
      const wide = s.k > 1;
      this.once(beat.startMs, () => {
        audio.play(beat.lit ? 'star' : 'put', beat.lit ? (STAR_NOTES[i] ?? 0) : 0);
        if (beat.lit) this.deps.portrait.hop(feel.get('resultHopPx'), feel.get('resultHopMs'));
      });
      this.frames.push((now) => {
        const started = now >= beat.startMs;
        const u = span(now, beat.startMs, beat.ms);
        const pulse = beat.lit ? 1 + 0.07 * Math.sin(Math.PI * span(now, beat.startMs, 220)) : 1;
        this.put(socket, 0, 0, s.k * (started ? pulse : 1), s.angle, span(now, 200, 100));
        if (!beat.lit) {
          const grow = easeOutCubic(u);
          this.put(
            star,
            0,
            started ? (1 - grow) * -8 : 0,
            s.k * (0.84 + 0.28 * grow),
            s.angle * 0.5,
            started ? easeOutCubic(Math.min(1, u * 2)) : 0,
          );
          return;
        }
        const pop = started ? easeOutBack(u, feel.get('resultStarPop')) : 0;
        const wobble = started
          ? Math.sin(u * Math.PI * 2) * (1 - u) * feel.get('resultStarWobbleDeg')
          : 0;
        this.put(
          star,
          0,
          0,
          s.k * Math.max(0, pop) * at.starScale,
          s.angle * 0.6 + wobble,
          started ? 1 : 0,
        );
        if (ray) {
          const r = easeOutCubic(span(now, beat.startMs + 150, feel.get('resultRaysMs')));
          const sway =
            feel.get('resultRaysSwayDeg') *
            Math.sin((2 * Math.PI * now) / feel.get('resultRaysSwayMs') + i * 1.7);
          const share = wide ? at.rays.scaleMiddle : at.rays.scale;
          this.put(ray, 0, 0, s.k * (0.55 + 0.45 * r) * share, sway, r);
        }
        if (ring) {
          const g = span(now, beat.startMs + 90, feel.get('resultRingMs'));
          this.put(ring, 0, 0, 0.6 + 1.15 * easeOutCubic(g), 0, g > 0 && g < 1 ? (1 - g) ** 2 : 0);
        }
        for (const [j, spark] of burst.entries()) {
          const a = ((45 + j * 90) * Math.PI) / 180;
          const q = span(now, beat.startMs + 110 + j * 20, feel.get('resultSparkMs'));
          const d = (SPARK_ORBIT + SPARK_REACH * easeOutCubic(q)) * (wide ? 1.25 : 1);
          const live = q > 0 && q < 1;
          this.put(
            spark,
            Math.cos(a) * d,
            Math.sin(a) * d * 0.9,
            live ? Math.sin(Math.PI * q) * (j % 2 ? 0.8 : 1.05) : 0,
            0,
            live ? 1 : 0,
          );
        }
        // Rest: a lit star now and then glints, one after another.
        const first = burst[0];
        if (first && now > line.settleMs) {
          const period = feel.get('resultGlintPeriodMs');
          const idle = ((((now - line.settleMs - i * 520) % period) + period) % period) / period;
          if (idle < 0.16) {
            this.put(first, -9 * s.k, -10 * s.k, Math.sin((Math.PI * idle) / 0.16) * 0.9, 0, 1);
          }
        }
      });
    }
  }

  /** Confetti of three stars: they fall over the whole screen, nothing hangs in the rest. */
  private addConfetti(children: Phaser.GameObjects.GameObject[]): void {
    const { kit, feel, result } = this.deps;
    if (result.stars < 3) return;
    const rnd = mulberry32(CONFETTI_SEED);
    const fromMs = (this.timeline.stars[2]?.startMs ?? 0) + 120;
    for (let i = 0; i < feel.get('resultConfettiCount'); i++) {
      const piece = kit.image(CONFETTI[i % CONFETTI.length]!, 0, 0);
      children.push(piece);
      const unit = piece.scaleX;
      // Over the panel, 16 px in from its sides (portrait: 24-336 across the screen).
      const x0 = this.deps.grid.panel.left + 16 + rnd() * (this.deps.grid.panel.w - 32);
      const start = fromMs + rnd() * feel.get('resultConfettiSpreadMs');
      const fall = 130 + rnd() * 90;
      const spin = (rnd() - 0.5) * 720;
      const drift = (rnd() - 0.5) * 50;
      this.frames.push((now) => {
        const u = span(now, start, feel.get('resultConfettiMs'));
        if (u <= 0 || u >= 1) {
          piece.setAlpha(0);
          return;
        }
        const y =
          this.deps.grid.confettiY -
          30 +
          (1 - (1 - u) ** 1.6) * fall -
          30 * Math.sin(Math.PI * Math.min(1, u * 3));
        piece
          .setPosition(x0 + drift * Math.sin(u * 5), y)
          .setScale(unit * 1.2)
          .setAngle(spin * u)
          .setAlpha(u > 0.7 ? 1 - (u - 0.7) / 0.3 : 1);
      });
    }
  }

  private once(at: number, action: () => void): void {
    let done = false;
    this.frames.push((now) => {
      if (done || now < at) return;
      done = true;
      action();
    });
  }

  private plaqueCoinPoint(): { x: number; y: number } {
    const at = this.deps.grid.payout;
    const px = this.deps.offerLabel !== null ? at.xWithOffer : at.x;
    return { x: px + at.coinDx, y: this.payoutY() - 1 };
  }

  /** The plaque's row: lower when the streak line takes the place under the zones (Р7). */
  private payoutY(): number {
    return this.deps.streakLine ? this.deps.grid.streak.payoutY : this.deps.grid.payout.y;
  }

  /** Coins that will fly from `from` into the counter, the first at clock `atMs`; resolves when the last lands. */
  private launch(amount: Coins, from: { x: number; y: number }, atMs: number): Promise<void> {
    const { kit, feel } = this.deps;
    const count = Math.max(1, Math.min(feel.get('resultMaxCoins'), Math.floor(amount)));
    return new Promise((resolve) => {
      const coins: FlyingCoin[] = Array.from({ length: count }, (_, i) => {
        const image = kit.image('coin', from.x, from.y).setAlpha(0);
        this.root?.add(image);
        return {
          image,
          unit: image.scaleX,
          startMs: atMs + i * feel.get('resultCoinStepMs'),
          started: false,
          landed: false,
        };
      });
      this.flights.push({
        coins,
        per: amount / count,
        fromX: from.x,
        fromY: from.y,
        landed: 0,
        resolve,
      });
    });
  }

  private moveFlights(now: number): void {
    const { audio, feel } = this.deps;
    const to = this.counterTarget;
    for (const flight of [...this.flights]) {
      for (const [i, coin] of flight.coins.entries()) {
        if (coin.landed) continue;
        const u = span(now, coin.startMs, feel.get('resultCoinMs'));
        if (u <= 0) continue;
        if (!coin.started) {
          coin.started = true;
          audio.play('coin', Math.min(i, 8) * 40);
        }
        if (u >= 1) {
          coin.landed = true;
          coin.image.destroy();
          flight.landed++;
          this.shown += flight.per;
          this.lastLandMs = now;
          this.counter.setText(String(Math.round(this.shown)));
          continue;
        }
        const q = easeInCubic(u);
        coin.image
          .setPosition(
            flight.fromX + (to.x - flight.fromX) * q,
            flight.fromY + (to.y - flight.fromY) * q - COIN_ARC * Math.sin(Math.PI * u),
          )
          .setScale(coin.unit * (1 - 0.2 * u))
          .setAngle(u * 160)
          .setAlpha(1);
      }
      if (flight.landed === flight.coins.length) {
        this.flights.splice(this.flights.indexOf(flight), 1);
        audio.play('coinEnd');
        this.shown = Math.round(this.shown);
        this.counter.setText(String(this.shown));
        flight.resolve();
      }
    }
  }

  private async goDouble(): Promise<void> {
    const double = this.double;
    if (this.busy || this.held || !double || this.doubleGone) return;
    this.busy = true;
    this.syncButtons();
    try {
      const paid = await this.deps.onDouble();
      if (paid === null) return; // closed or failed: nothing was paid, the offer stays
      this.doubleGone = true;
      // Paid and saved: "Next" does not wait for the coins (docs/FEEL.md: no waiting on an animation).
      this.busy = false;
      this.syncButtons();
      this.deps.effects.burst(double.part.x, double.part.y);
      await new Promise<void>((resolve) =>
        this.deps.scene.tweens.add({
          targets: double.part.obj,
          alpha: 0,
          duration: this.deps.feel.get('resultFadeMs'),
          onComplete: () => resolve(),
        }),
      );
      if (this.destroyed) return;
      double.part.obj.setVisible(false);
      await this.launch(paid, { x: double.part.x, y: double.part.y }, this.clock);
    } finally {
      if (!this.destroyed && this.busy) {
        this.busy = false;
        this.syncButtons();
      }
    }
  }

  private goNext(): Promise<void> {
    return this.leave(() => this.deps.onNext());
  }

  private goHub(): Promise<void> {
    return this.leave(() => this.deps.onHub());
  }

  private async leave(go: () => Promise<void>): Promise<void> {
    this.deps.audio.play('tap');
    if (this.busy || this.held || !this.live) return;
    this.busy = true;
    this.syncButtons();
    try {
      await go();
    } finally {
      // The scene normally changes under us; if it did not, the buttons work again.
      this.busy = false;
      if (!this.destroyed) this.syncButtons();
    }
  }
}
