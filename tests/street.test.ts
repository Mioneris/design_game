import { describe, expect, it } from 'vitest';
import { DomainError } from '../src/domain/errors';
import { houseId, paletteId as P } from '../src/domain/ids';
import { Street } from '../src/domain/street';
import { SL, testContent } from './helpers/content';

const content = testContent();

describe('Street (house opens when every room of the previous one is done)', () => {
  it('opens the first house, locks the rest', () => {
    const street = Street.initial(content);
    expect(street.status(houseId('h1'))).toBe('open');
    expect(street.status(houseId('h2'))).toBe('locked');
    expect(street.openSlots().map((s) => s.id)).toEqual(['h1/r1', 'h1/r2']);
  });

  it('keeps the house open until all of its rooms are done', () => {
    const street = Street.initial(content);
    street.completeSlots([SL('h1/r1')]);
    expect(street.status(houseId('h1'))).toBe('open');
    expect(street.openSlots().map((s) => s.id)).toEqual(['h1/r2']);
    expect(street.pullEvents().map((e) => e.type)).toEqual(['RoomSlotCompleted']);
  });

  it('opens the next house automatically on the last room', () => {
    const street = Street.initial(content);
    street.completeSlots([SL('h1/r1'), SL('h1/r2')]);
    expect(street.status(houseId('h1'))).toBe('done');
    expect(street.status(houseId('h2'))).toBe('open');
    expect(street.pullEvents()).toEqual([
      { type: 'RoomSlotCompleted', houseId: 'h1', slotId: 'h1/r1', look: null },
      { type: 'RoomSlotCompleted', houseId: 'h1', slotId: 'h1/r2', look: null },
      { type: 'HouseCompleted', houseId: 'h1' },
      { type: 'HouseOpened', houseId: 'h2' },
    ]);
  });

  it('announces the end of the street after the last house', () => {
    const street = Street.initial(content);
    street.completeSlots([SL('h1/r1'), SL('h1/r2')]);
    street.pullEvents();
    street.completeSlots([SL('h2/r1')]);
    expect(street.currentHouse()).toBeNull();
    expect(street.openSlots()).toEqual([]);
    expect(street.pullEvents().map((e) => e.type)).toEqual([
      'RoomSlotCompleted',
      'HouseCompleted',
      'StreetCompleted',
    ]);
  });

  it('refuses slots of a locked house and of a finished street', () => {
    const street = Street.initial(content);
    expect(() => street.completeSlots([SL('h2/r1')])).toThrow(DomainError);
    street.completeSlots([SL('h1/r1'), SL('h1/r2')]);
    street.completeSlots([SL('h2/r1')]);
    expect(() => street.completeSlots([SL('h2/r1')])).toThrow(DomainError);
  });

  it('completing a slot twice does not repeat events', () => {
    const street = Street.initial(content);
    street.completeSlots([SL('h1/r1')]);
    street.pullEvents();
    street.completeSlots([SL('h1/r1')]);
    expect(street.pullEvents()).toEqual([]);
  });

  it('remembers the look of a finished room and puts it in the event', () => {
    const street = Street.initial(content);
    street.completeSlots([SL('h1/r1')], { 'h1/r1': P('boho'), 'h1/r2': P('loft') });
    expect(street.lookOf(SL('h1/r1'))).toBe('boho');
    expect(street.lookOf(SL('h1/r2'))).toBeNull(); // not done: the look of a slot that is not in the call is not kept
    expect(street.pullEvents()).toEqual([
      { type: 'RoomSlotCompleted', houseId: 'h1', slotId: 'h1/r1', look: 'boho' },
    ]);
    expect(street.toSnapshot()).toEqual({
      completedSlots: ['h1/r1'],
      looks: { 'h1/r1': 'boho' },
    });
  });

  it('a room finished without curtains has no look, and a restored one keeps none', () => {
    const street = Street.initial(content);
    street.completeSlots([SL('h1/r1')]);
    expect(street.lookOf(SL('h1/r1'))).toBeNull();
    expect(Street.restore(content, street.toSnapshot()).toSnapshot()).toEqual({
      completedSlots: ['h1/r1'],
      looks: {},
    });
  });

  it('restores progress and drops unknown slots', () => {
    const street = Street.restore(content, {
      completedSlots: [SL('h1/r1'), SL('gone/x')],
      looks: { 'h1/r1': P('loft'), 'gone/x': P('boho') },
    });
    expect(street.toSnapshot()).toEqual({
      completedSlots: ['h1/r1'],
      looks: { 'h1/r1': 'loft' },
    });
    expect(street.lookOf(SL('h1/r1'))).toBe('loft');
    expect(street.openSlots().map((s) => s.id)).toEqual(['h1/r2']);
  });
});
