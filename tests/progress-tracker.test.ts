import { describe, expect, it } from 'vitest';
import { ActiveClock } from '../src/application/active-clock';
import { buildContent } from '../src/application/content';
import { GameSession } from '../src/application/game-session';
import {
  ANALYTICS_EVENTS,
  ORDER_EVENT_LIMIT,
  ProgressTracker,
} from '../src/application/progress-tracker';
import { TrackedAds } from '../src/application/tracked-ads';
import type { AdResult, Ads, Analytics, AnalyticsData } from '../src/ports';
import { MemorySaveStore, rawTestContent, S, testContent, V } from './helpers/content';

type Sent = { name: string; data: AnalyticsData };

class Recorder implements Analytics {
  readonly sent: Sent[] = [];
  track(name: string, data: AnalyticsData): void {
    this.sent.push({ name, data });
  }
  names(): string[] {
    return this.sent.map((e) => e.name);
  }
  of(name: string): AnalyticsData[] {
    return this.sent.filter((e) => e.name === name).map((e) => e.data);
  }
}

/** A clock the test moves by hand. */
function manualTime() {
  let t = 0;
  return {
    now: () => t,
    advance(ms: number) {
      t += ms;
    },
  };
}

async function setup(content = testContent(), store = new MemorySaveStore()) {
  const time = manualTime();
  const clock = new ActiveClock(time.now);
  const session = await GameSession.create({ content, store });
  const analytics = new Recorder();
  const tracker = new ProgressTracker(session, content, analytics, clock);
  return { time, clock, session, analytics, tracker, content, store };
}

function cleanActive(session: GameSession) {
  const room = session.activeOrder!.activeRoom;
  for (const task of room.tasks) session.reportCleaning(room.slotId, task.id, 1);
}

function furnishActive(session: GameSession, style: string) {
  const room = session.activeOrder!.activeRoom;
  for (const zone of room.roomType.zones) {
    session.selectVariant(room.slotId, V(`${room.roomType.id}/${zone.id}_${style}`));
  }
}

function twoRoomContent() {
  const raw = JSON.parse(JSON.stringify(rawTestContent()));
  raw.economy.generator.twoRoomChance = 1;
  // r2 has only its floor to clean: make it ruined, so that every room has a cleaning to report.
  raw.economy.cleaning.floorDamagedChance = 1;
  raw.manualOrders = [];
  return buildContent(raw);
}

/** The test content with every floor ruined: every room has something to clean. */
const dirtyFloors = () =>
  testContent((raw) => {
    raw.economy.cleaning.floorDamagedChance = 1;
  });

const FLAT = (value: unknown) => ['string', 'number', 'boolean'].includes(typeof value);

describe('ProgressTracker: one order', () => {
  it('turns the order into its funnel with the common fields and active durations', async () => {
    const { time, session, analytics, tracker } = await setup();
    session.startOrder();
    time.advance(2000); // the flight into the room: order time, not cleaning time
    tracker.roomShown();
    const tasks = session.activeOrder!.activeRoom.tasks.length;
    time.advance(12_400);
    cleanActive(session);
    time.advance(20_600);
    furnishActive(session, 'b');
    session.finishOrder();

    expect(analytics.names()).toEqual([
      'order_started',
      'room_cleaned',
      'room_closed',
      'order_finished',
    ]);
    const common = {
      order_key: 'm1',
      order_index: 1,
      session_order_index: 1,
      is_tutorial: true,
    };
    expect(analytics.of('order_started')[0]).toEqual({
      ...common,
      rooms: 1,
      resumed: false,
      style_mixed: false,
    });
    expect(analytics.of('room_cleaned')[0]).toMatchObject({
      ...common,
      room: 'r1',
      tasks,
      auto: false,
      duration_sec: 12,
    });
    expect(tasks).toBeGreaterThan(0);
    expect(analytics.of('room_closed')[0]).toEqual({
      ...common,
      room: 'r1',
      zones: 3,
      duration_sec: 21,
    });
    expect(analytics.of('order_finished')[0]).toEqual({
      ...common,
      stars: 3,
      streak: 1,
      duration_sec: 35,
    });
  });

  it('counts the cleaning tasks of the room and marks an auto-cleaned room', async () => {
    const { session, analytics, tracker } = await setup(dirtyFloors());
    session.startOrder();
    cleanActive(session);
    furnishActive(session, 'b');
    session.finishOrder();
    session.startOrder();
    tracker.roomShown();
    const tasks = session.activeOrder!.activeRoom.tasks.length;
    session.autoCleanRoom(session.activeOrder!.activeSlot);
    const cleaned = analytics.of('room_cleaned').at(-1)!;
    expect(cleaned).toMatchObject({ tasks, auto: true, order_key: 'generated', order_index: 2 });
    expect(cleaned.is_tutorial).toBe(false);
    expect(cleaned.session_order_index).toBe(2);
  });

  it('an order of two rooms reports each room', async () => {
    const content = twoRoomContent();
    const { session, analytics, tracker } = await setup(content);
    session.startOrder();
    tracker.roomShown();
    cleanActive(session);
    furnishActive(session, 'a');
    session.finishRoom();
    tracker.roomShown();
    cleanActive(session);
    furnishActive(session, 'a');
    session.finishOrder();
    expect(analytics.names()).toEqual([
      'order_started',
      'room_cleaned',
      'room_closed',
      'room_cleaned',
      'room_closed',
      'order_finished',
    ]);
    expect(analytics.of('order_started')[0]).toMatchObject({ rooms: 2, order_key: 'generated' });
  });

  it('does not send the cleaning progress nor the variants chosen', async () => {
    const { session, analytics, tracker } = await setup();
    session.startOrder();
    tracker.roomShown();
    const room = session.activeOrder!.activeRoom;
    session.reportCleaning(room.slotId, room.tasks[0]!.id, 0.4);
    analytics.sent.length = 0;
    session.reportCleaning(room.slotId, room.tasks[0]!.id, 0.5);
    cleanActive(session);
    analytics.sent.length = 0;
    furnishActive(session, 'a');
    furnishActive(session, 'b');
    expect(analytics.sent).toEqual([]);
  });
});

describe('ProgressTracker: a resumed order', () => {
  it('an order from the save starts being tracked when its room is shown, as resumed', async () => {
    const store = new MemorySaveStore();
    const first = await setup(testContent(), store);
    first.session.startOrder();
    cleanActive(first.session);
    await first.session.flush();

    const again = await setup(testContent(), store);
    expect(again.analytics.sent).toEqual([]);
    again.tracker.roomShown();
    expect(again.analytics.of('order_started')).toEqual([
      {
        order_key: 'm1',
        order_index: 1,
        session_order_index: 1,
        is_tutorial: true,
        rooms: 1,
        resumed: true,
        style_mixed: false,
      },
    ]);
    // The room was already clean: the choosing is timed from the showing.
    again.time.advance(9000);
    furnishActive(again.session, 'b');
    again.session.finishOrder();
    expect(again.analytics.names()).toEqual(['order_started', 'room_closed', 'order_finished']);
    expect(again.analytics.of('room_closed')[0]!.duration_sec).toBe(9);
    expect(again.analytics.of('order_finished')[0]!.duration_sec).toBe(9);
  });

  it('showing the room again (language change, back from the hub) does not start it again', async () => {
    const { session, analytics, tracker } = await setup();
    session.startOrder();
    tracker.roomShown();
    tracker.roomShown();
    tracker.roomShown();
    expect(analytics.of('order_started')).toHaveLength(1);
  });
});

describe('ProgressTracker: active time', () => {
  it('leaves out the platform pause, the ads and the hidden page', async () => {
    const { time, clock, session, analytics, tracker } = await setup();
    session.startOrder();
    tracker.roomShown();
    time.advance(5000);
    clock.set('pause', true);
    time.advance(60_000);
    clock.set('pause', false);
    time.advance(3000);
    clock.set('hidden', true);
    clock.set('ad', true); // overlapping reasons: idle until both go
    time.advance(30_000);
    clock.set('hidden', false);
    time.advance(30_000);
    clock.set('ad', false);
    time.advance(2000);
    cleanActive(session);
    expect(analytics.of('room_cleaned')[0]!.duration_sec).toBe(10);
  });

  it('the clock stops for an ad shown through TrackedAds, and the ad reports its place', async () => {
    const { time, clock, tracker, analytics } = await setup();
    const inner: Ads = {
      isRewardedSupported: () => true,
      showInterstitial: () => Promise.resolve('closed'),
      showRewarded: () => {
        expect(clock.active).toBe(false);
        time.advance(30_000);
        return Promise.resolve<AdResult>('watched');
      },
    };
    const ads = new TrackedAds(inner, {
      idle: (reason, on) => clock.set(reason, on),
      finished: (placement, result) => tracker.adFinished(placement, result),
    });
    const before = clock.elapsedMs();
    expect(await ads.showRewarded('double_payout')).toBe('watched');
    expect(await ads.showInterstitial()).toBe('closed');
    expect(clock.elapsedMs()).toBe(before);
    expect(clock.active).toBe(true);
    expect(analytics.of('ad_finished')).toEqual([
      { placement: 'double_payout', result: 'watched' },
      { placement: 'interstitial', result: 'closed' },
    ]);
  });

  it('an ad that throws still restarts the clock and reports an error', async () => {
    const { clock, tracker, analytics } = await setup();
    const ads = new TrackedAds(
      {
        isRewardedSupported: () => true,
        showInterstitial: () => Promise.reject(new Error('boom')),
        showRewarded: () => Promise.reject(new Error('boom')),
      },
      {
        idle: (reason, on) => clock.set(reason, on),
        finished: (placement, result) => tracker.adFinished(placement, result),
      },
    );
    await expect(ads.showRewarded('auto_clean')).rejects.toThrow('boom');
    expect(clock.active).toBe(true);
    expect(analytics.of('ad_finished')).toEqual([{ placement: 'auto_clean', result: 'error' }]);
  });
});

describe('ProgressTracker: Р7 events', () => {
  it('order_finished carries the streak of the run, order_started whether the styles are mixed', async () => {
    const content = testContent((raw) => {
      raw.economy.streak.multipliers = [1, 1.1];
      raw.economy.cleaning.floorDamagedChance = 1;
    });
    const { session, analytics } = await setup(content);
    for (let i = 0; i < 2; i++) {
      session.startOrder();
      cleanActive(session);
      furnishActive(session, 'a');
      session.finishOrder();
    }
    expect(analytics.of('order_finished').map((d) => d.streak)).toEqual([1, 2]);
    expect(analytics.of('order_started').every((d) => d.style_mixed === false)).toBe(true);
  });

  it('style_mixed is true for a pair of rooms in two styles', async () => {
    const raw = JSON.parse(JSON.stringify(rawTestContent()));
    raw.economy.generator.twoRoomChance = 1;
    raw.economy.generator.mixedRoomsChance = 1;
    raw.manualOrders = [];
    raw.styles = raw.styles.map((s: { id: string }) => ({ ...s, defaultUnlocked: true }));
    const { session, analytics } = await setup(buildContent(raw));
    session.startOrder();
    expect(analytics.of('order_started')[0]).toMatchObject({ rooms: 2, style_mixed: true });
  });

  it('gift_opened with the kind of the parcel, result_next with the way on', async () => {
    const content = testContent((raw) => {
      raw.economy.sessionGift.every = 1;
      raw.economy.sessionGift.variantWeight = 0;
    });
    const { session, analytics, tracker } = await setup(content);
    session.startOrder();
    cleanActive(session);
    furnishActive(session, 'b');
    session.finishOrder();
    tracker.resultNext('hub');
    tracker.resultNext('next_order');
    expect(analytics.of('gift_opened')).toEqual([{ kind: 'coins' }]);
    expect(analytics.of('result_next')).toEqual([{ choice: 'hub' }, { choice: 'next_order' }]);
    const names = analytics.names();
    expect(names.indexOf('order_finished')).toBeLessThan(names.indexOf('gift_opened'));
  });
});

describe('ProgressTracker: what the scenes report', () => {
  it('each step of the first order goes once (Р7: break too), pull and later orders never', async () => {
    const { session, analytics, tracker } = await setup();
    session.startOrder();
    for (const step of ['drag', 'drag', 'erase', null, 'pull', 'break', 'erase', 'pick'] as const) {
      tracker.tutorialStep(step);
    }
    tracker.tutorialStep('done');
    tracker.tutorialStep('done');
    expect(analytics.of('tutorial_step').map((d) => d.step)).toEqual([
      'drag',
      'erase',
      'break',
      'pick',
      'done',
    ]);
    cleanActive(session);
    furnishActive(session, 'b');
    session.finishOrder();
    const count = analytics.of('tutorial_step').length;
    tracker.tutorialStep('drag');
    expect(analytics.of('tutorial_step')).toHaveLength(count);
  });

  it('load stages go once each, in whole ms', async () => {
    const { analytics, tracker } = await setup();
    tracker.loadStage('session', 120.6);
    tracker.loadStage('atlases', 1500.2);
    tracker.loadStage('hub_or_flyin_started', 1600);
    tracker.loadStage('hub_or_flyin_started', 9000);
    tracker.loadStage('ready', 5544.4);
    expect(analytics.of('load_stage')).toEqual([
      { stage: 'session', ms: 121 },
      { stage: 'atlases', ms: 1500 },
      { stage: 'hub_or_flyin_started', ms: 1600 },
      { stage: 'ready', ms: 5544 },
    ]);
  });

  it('next_order_tapped only for a new order, with its index', async () => {
    const { session, analytics, tracker } = await setup();
    tracker.nextOrderTapped();
    session.startOrder();
    tracker.nextOrderTapped(); // the order in progress goes on: not a new one
    expect(analytics.of('next_order_tapped')).toEqual([{ order_index: 1 }]);
  });

  it('hub, catalog and purchases', async () => {
    const { session, analytics, tracker } = await setup();
    tracker.hubOpened('start');
    tracker.catalogOpened('hub');
    session.grantCoins(500);
    session.purchaseStyle(S('b'));
    session.purchaseTheme('dusk' as never);
    expect(analytics.sent).toEqual([
      { name: 'hub_opened', data: { source: 'start' } },
      { name: 'catalog_opened', data: { source: 'hub' } },
      { name: 'item_bought', data: { kind: 'style', price: 100 } },
      { name: 'item_bought', data: { kind: 'theme', price: 50 } },
    ]);
  });
});

describe('ProgressTracker: bounds', () => {
  it(`no more than ${ORDER_EVENT_LIMIT} events per order (ads and performance aside)`, async () => {
    const { session, analytics, tracker } = await setup();
    tracker.loadStage('session', 1);
    tracker.hubOpened('start');
    tracker.nextOrderTapped();
    session.startOrder();
    tracker.roomShown();
    tracker.loadStage('ready', 2);
    for (const step of ['drag', 'erase', 'break', 'pick', 'done'] as const) {
      tracker.tutorialStep(step);
    }
    // A player who keeps opening the catalog and the hub
    for (let i = 0; i < 20; i++) {
      tracker.catalogOpened('tray_lock');
      tracker.adFinished('premium', 'closed');
    }
    cleanActive(session);
    furnishActive(session, 'b');
    session.finishOrder();
    for (let i = 0; i < 20; i++) tracker.hubOpened('result');
    tracker.nextOrderTapped();

    const spans: string[][] = [[]];
    for (const { name } of analytics.sent) {
      if (name === 'order_started') spans.push([]);
      if (name !== 'ad_finished' && name !== 'performance_sample') spans.at(-1)!.push(name);
    }
    for (const span of spans) expect(span.length).toBeLessThanOrEqual(ORDER_EVENT_LIMIT);
    // The order's own progress is never what is dropped.
    const order = spans[1]!;
    for (const name of ['order_started', 'room_cleaned', 'room_closed', 'order_finished']) {
      expect(order).toContain(name);
    }
    expect(order.filter((n) => n === 'tutorial_step')).toHaveLength(5);
    expect(order).toContain('next_order_tapped');
    expect(analytics.of('ad_finished')).toHaveLength(20);
  });

  it('only names from the closed list, flat data, no seed, ids of players or texts', async () => {
    const { session, analytics, tracker } = await setup(twoRoomContent());
    tracker.loadStage('session', 1);
    tracker.hubOpened('start');
    for (let n = 0; n < 3; n++) {
      tracker.nextOrderTapped();
      session.startOrder();
      tracker.roomShown();
      tracker.tutorialStep('drag');
      while (session.activeOrder) {
        tracker.roomShown();
        cleanActive(session);
        furnishActive(session, 'a');
        if (session.activeOrder.isOnLastRoom) session.finishOrder();
        else session.finishRoom();
      }
      tracker.hubOpened('result');
      tracker.adFinished('interstitial', 'unavailable');
    }
    expect(analytics.sent.length).toBeGreaterThan(10);
    for (const { name, data } of analytics.sent) {
      expect(ANALYTICS_EVENTS).toContain(name);
      expect(name).toMatch(/^[a-z]+(_[a-z0-9]+)*$/);
      for (const [key, value] of Object.entries(data)) {
        expect(key).toMatch(/^[a-z]+(_[a-z0-9]+)*$/);
        expect(FLAT(value)).toBe(true);
        expect(key).not.toMatch(/seed|player|user|client|name|text/);
      }
    }
  });

  it('a failing analytics port never reaches the game', async () => {
    const time = manualTime();
    const content = testContent();
    const session = await GameSession.create({ content, store: new MemorySaveStore() });
    const broken: Analytics = {
      track: () => {
        throw new Error('analytics down');
      },
    };
    const tracker = new ProgressTracker(session, content, broken, new ActiveClock(time.now));
    expect(() => {
      tracker.loadStage('session', 1);
      tracker.hubOpened('start');
      session.startOrder();
      tracker.roomShown();
      cleanActive(session);
      furnishActive(session, 'b');
      session.finishOrder();
    }).not.toThrow();
    expect(session.ordersCompleted).toBe(1);
  });
});
