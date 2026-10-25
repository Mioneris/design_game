import { describe, expect, it } from 'vitest';
import { DomainError } from '../src/domain/errors';
import { houseId } from '../src/domain/ids';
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
      { type: 'RoomSlotCompleted', houseId: 'h1', slotId: 'h1/r1' },
      { type: 'RoomSlotCompleted', houseId: 'h1', slotId: 'h1/r2' },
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

  it('restores progress and drops unknown slots', () => {
    const street = Street.restore(content, { completedSlots: [SL('h1/r1'), SL('gone/x')] });
    expect(street.toSnapshot().completedSlots).toEqual(['h1/r1']);
    expect(street.openSlots().map((s) => s.id)).toEqual(['h1/r2']);
  });
});
