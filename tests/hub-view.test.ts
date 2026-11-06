import { describe, expect, it } from 'vitest';
import { describeHub, type HubState } from '../src/application/hub-view';
import { houseId, orderId, paletteId, roomTypeId } from '../src/domain/ids';
import type { Order } from '../src/domain/order';
import { Street } from '../src/domain/street';
import { C, S, SL, testContent } from './helpers/content';

const content = testContent();

const order = (over: Partial<Order> = {}): Order => ({
  id: orderId('o1'),
  clientId: C('bob'),
  guestSeed: null,
  rooms: [{ id: SL('h1/r1'), roomTypeId: roomTypeId('r1'), wishStyleId: S('b') }],
  basePayout: 120,
  trialStyleId: S('b'),
  seed: 1,
  ...over,
});

const state = (over: Partial<HubState> = {}): HubState => ({
  balance: 75,
  street: Street.initial(content),
  order: order(),
  resume: false,
  content,
  theme: 'day',
  ...over,
});

describe('describeHub', () => {
  it('shows the current house with the room of the order as the open window', () => {
    const view = describeHub(state());
    expect(view).toMatchObject({
      coins: 75,
      houseId: 'h1',
      houseNumber: 1,
      houseCount: 2,
      facadePalette: 'brick',
      markSlot: 0,
      flowers: false,
      streetDone: false,
    });
    expect(view.windows).toEqual([
      { state: 'open', look: null },
      { state: 'closed', look: null },
    ]);
  });

  it('puts the order on the card: client, wish, trial, rooms, reward, start or continue', () => {
    const card = describeHub(state()).card!;
    expect(card).toMatchObject({
      orderId: 'o1',
      clientNameKey: 'client.bob.name',
      wishStyleId: 'b',
      wishKey: 'order.wish',
      trial: true,
      roomTypeIds: ['r1'],
      reward: 120,
      resume: false,
    });
    expect(card.portrait.skin).toBe('s2');
    expect(
      describeHub(state({ resume: true, order: order({ trialStyleId: null }) })).card,
    ).toMatchObject({
      resume: true,
      trial: false,
    });
  });

  it('a finished room shows its curtains; the badge moves to the next room of the order', () => {
    const street = Street.initial(content);
    street.completeSlots([SL('h1/r1')], { 'h1/r1': paletteId('loft') });
    const next = order({
      rooms: [{ id: SL('h1/r2'), roomTypeId: roomTypeId('r2'), wishStyleId: S('b') }],
    });
    const view = describeHub(state({ street, order: next }));
    expect(view.windows).toEqual([
      { state: 'done', look: 'loft' },
      { state: 'open', look: null },
    ]);
    expect(view.markSlot).toBe(1);
    expect(view.flowers).toBe(true);
  });

  it('a room finished without a recorded look is done with no look', () => {
    const street = Street.initial(content);
    street.completeSlots([SL('h1/r1')]);
    expect(describeHub(state({ street })).windows[0]).toEqual({ state: 'done', look: null });
  });

  it('a two-room order opens both windows and marks the first', () => {
    const both = order({
      rooms: [
        { id: SL('h1/r1'), roomTypeId: roomTypeId('r1'), wishStyleId: S('b') },
        { id: SL('h1/r2'), roomTypeId: roomTypeId('r2'), wishStyleId: S('b') },
      ],
    });
    const view = describeHub(state({ order: both }));
    expect(view.windows.map((w) => w.state)).toEqual(['open', 'open']);
    expect(view.markSlot).toBe(0);
    expect(view.queuedSlots).toEqual([1]);
    expect(view.card?.roomTypeIds).toEqual(['r1', 'r2']);
    expect(view.card?.roomStates).toEqual(['active', 'next']);
  });

  it('a one-room order has no dimmed badge', () => {
    expect(describeHub(state()).queuedSlots).toEqual([]);
    expect(describeHub(state()).card?.roomStates).toEqual(['active']);
  });

  it('a room closed with "Done" shows its window before the order is over; the badge moves on', () => {
    const both = order({
      rooms: [
        { id: SL('h1/r1'), roomTypeId: roomTypeId('r1'), wishStyleId: S('b') },
        { id: SL('h1/r2'), roomTypeId: roomTypeId('r2'), wishStyleId: S('b') },
      ],
    });
    const view = describeHub(state({ order: both, resume: true, closed: { 'h1/r1': 'loft' } }));
    expect(view.windows).toEqual([
      { state: 'done', look: 'loft' },
      { state: 'open', look: null },
    ]);
    expect(view.markSlot).toBe(1);
    expect(view.queuedSlots).toEqual([]);
    expect(view.card?.roomStates).toEqual(['done', 'active']);
    expect(view.flowers).toBe(true);
  });

  it('a closed room without curtains is done with no look', () => {
    const both = order({
      rooms: [
        { id: SL('h1/r1'), roomTypeId: roomTypeId('r1'), wishStyleId: S('b') },
        { id: SL('h1/r2'), roomTypeId: roomTypeId('r2'), wishStyleId: S('b') },
      ],
    });
    const view = describeHub(state({ order: both, closed: { 'h1/r1': null } }));
    expect(view.windows[0]).toEqual({ state: 'done', look: null });
  });

  it('can show the house the street has left behind, with all of its rooms done', () => {
    const street = Street.initial(content);
    street.completeSlots([SL('h1/r1'), SL('h1/r2')], { 'h1/r1': paletteId('boho') });
    const next = order({
      rooms: [{ id: SL('h2/r1'), roomTypeId: roomTypeId('r1'), wishStyleId: S('b') }],
    });
    const now = describeHub(state({ street, order: next }));
    expect(now).toMatchObject({
      houseId: 'h2',
      houseNumber: 2,
      facadePalette: 'sand',
      markSlot: 0,
    });
    const back = describeHub(state({ street, order: next }), houseId('h1'));
    expect(back).toMatchObject({ houseId: 'h1', houseNumber: 1, markSlot: null, flowers: true });
    expect(back.windows).toEqual([
      { state: 'done', look: 'boho' },
      { state: 'done', look: null },
    ]);
  });

  it('at the end of the street the last house stays and there is no card', () => {
    const street = Street.initial(content);
    street.completeSlots([SL('h1/r1'), SL('h1/r2')]);
    street.completeSlots([SL('h2/r1')]);
    const view = describeHub(state({ street, order: null }));
    expect(view).toMatchObject({ houseId: 'h2', streetDone: true, card: null, markSlot: null });
    expect(view.windows).toEqual([{ state: 'done', look: null }]);
  });
});

describe('describeHub: the progress of the house', () => {
  it('counts the rooms of the shown house that are done, of all of them', () => {
    const street = Street.initial(content);
    expect(describeHub(state({ street }))).toMatchObject({ roomsDone: 0, roomsTotal: 2 });
    street.completeSlots([SL('h1/r1')]);
    expect(describeHub(state({ street }))).toMatchObject({ roomsDone: 1, roomsTotal: 2 });
  });

  it('a room closed in the order in progress counts too, and a finished house stays full on show', () => {
    const closed = { [SL('h1/r1')]: null };
    expect(describeHub(state({ closed }))).toMatchObject({ roomsDone: 1, roomsTotal: 2 });
    const street = Street.initial(content);
    street.completeSlots([SL('h1/r1'), SL('h1/r2')]);
    const finished = describeHub(state({ street }), houseId('h1'));
    expect(finished).toMatchObject({ houseNumber: 1, roomsDone: 2, roomsTotal: 2 });
    // The street itself has moved on and starts the next house empty.
    expect(describeHub(state({ street }))).toMatchObject({
      houseNumber: 2,
      roomsDone: 0,
      roomsTotal: 1,
    });
  });

  it('a pair of rooms in two styles names the style and the room to be played now (Р7)', () => {
    const mixed = order({
      rooms: [
        { id: SL('h1/r1'), roomTypeId: roomTypeId('r1'), wishStyleId: S('a') },
        { id: SL('h1/r2'), roomTypeId: roomTypeId('r2'), wishStyleId: S('b') },
      ],
    });
    const first = describeHub(state({ order: mixed })).card;
    expect(first?.wishStyleId).toBe('a');
    expect(first?.wishRoomTypeIds).toEqual(['r1']);
    const second = describeHub(
      state({ order: mixed, resume: true, closed: { 'h1/r1': null } }),
    ).card;
    expect(second?.wishStyleId).toBe('b');
    expect(second?.wishRoomTypeIds).toEqual(['r2']);
  });

  it('a pair in one style names both rooms', () => {
    const both = order({
      rooms: [
        { id: SL('h1/r1'), roomTypeId: roomTypeId('r1'), wishStyleId: S('b') },
        { id: SL('h1/r2'), roomTypeId: roomTypeId('r2'), wishStyleId: S('b') },
      ],
    });
    expect(describeHub(state({ order: both })).card?.wishRoomTypeIds).toEqual(['r1', 'r2']);
  });
});
