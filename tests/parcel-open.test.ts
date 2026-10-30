import { describe, expect, it } from 'vitest';
import { loadParcels } from '../src/content';
import { PARCEL_KINDS } from '../src/application/parcel-kind';
import {
  hurriedCue,
  nearestBubble,
  openPose,
  OPEN_CUES,
  partIds,
  revealProgress,
} from '../src/presentation/parcel-open';

describe('the frames of an opening (STYLE §19.3)', () => {
  it('a box: squashes, tears the tape off, flaps half, flaps open, and the thing shows in the last frame', () => {
    const start = openPose('box', 0);
    expect(start.body).toBe('box-closed');
    expect(start.parts).toEqual([{ id: 'box-tape', x: 0, y: 0, rot: 0, alpha: 1 }]);
    expect(start.revealed).toBe(false);
    expect(openPose('box', 70 / 400 - 0.001).sy).toBeCloseTo(0.95, 1);
    expect(openPose('box', 100 / 400).body).toBe('box-half');
    expect(openPose('box', 200 / 400)).toMatchObject({ body: 'box-open', revealed: false });
    expect(openPose('box', 300 / 400)).toMatchObject({ body: 'box-open', revealed: true });
    const end = openPose('box', 1);
    expect(end).toMatchObject({ body: 'box-open', revealed: true, fade: 1 });
    expect(end.parts[0]?.alpha).toBe(0);
  });

  it("the tape flies off to the prototype's pose: +20, -26, 14 degrees", () => {
    const tape = openPose('box', 160 / 400).parts[0];
    expect(tape).toMatchObject({ x: 20, y: -26, rot: 14, alpha: 1 });
  });

  it("a long box: the lid is not a piece until it lifts, then slides off; the band is the zone's", () => {
    const closed = openPose('long', 0, 'long-band-rug');
    expect(closed.body).toBe('long-closed');
    expect(closed.parts.map((p) => [p.id, p.alpha])).toEqual([
      ['long-lid', 0],
      ['long-band-rug', 1],
    ]);
    const lifted = openPose('long', 100 / 400, 'long-band-rug');
    expect(lifted.body).toBe('long-open');
    expect(lifted.parts.find((p) => p.id === 'long-lid')).toMatchObject({
      x: -10,
      y: -12,
      alpha: 1,
    });
    const slid = openPose('long', 280 / 400, 'long-band-rug');
    expect(slid.parts.find((p) => p.id === 'long-lid')).toMatchObject({ x: -40, y: 6 });
  });

  it('a crate: straps fly, the walls go loose, then fall and the lid slides', () => {
    expect(openPose('crate', 0).body).toBe('crate-closed');
    expect(openPose('crate', 120 / 430).body).toBe('crate-loose');
    const open = openPose('crate', 250 / 430);
    expect(open.body).toBe('crate-open');
    expect(open.parts.find((p) => p.id === 'crate-lid')).toMatchObject({ x: 44, y: -26 });
    expect(openPose('crate', 1).revealed).toBe(true);
  });

  it('a bubble wrap: popping frame, settling, flat; an order starts at the settling', () => {
    expect(openPose('bubble', 0).body).toBe('bubble-closed');
    expect(openPose('bubble', 0.4).body).toBe('bubble-half');
    expect(openPose('bubble', 0.9)).toMatchObject({ body: 'bubble-open', revealed: true });
    expect(openPose('bubble', 0, null, 'half').body).toBe('bubble-half');
    expect(openPose('bubble', 1, null, 'half')).toMatchObject({ body: 'bubble-open', fade: 1 });
  });

  it('the thing shows at the open frame, never before it', () => {
    for (const kind of PARCEL_KINDS) {
      const at = revealProgress(kind);
      expect(at, kind).toBeGreaterThan(0.4);
      expect(at, kind).toBeLessThan(0.9);
      expect(openPose(kind, at - 0.01).revealed, kind).toBe(false);
      expect(openPose(kind, at + 0.01).revealed, kind).toBe(true);
    }
    expect(revealProgress('bubble', 'half')).toBeCloseTo(120 / 250);
  });

  it('progress outside 0..1 is held to the ends', () => {
    expect(openPose('box', -1).body).toBe('box-closed');
    expect(openPose('box', 9).body).toBe('box-open');
  });

  it('the pieces that come off are those of the art', () => {
    expect(partIds('box', null)).toEqual(['box-tape']);
    expect(partIds('long', 'long-band-wall')).toEqual(['long-lid', 'long-band-wall']);
    expect(partIds('crate', null)).toEqual(['crate-lid', 'crate-straps']);
    expect(partIds('bubble', null)).toEqual([]);
  });
});

describe('the sounds of an opening (the table «Звук игры»)', () => {
  it('a box and a long box tear the tape, then open; a crate knocks; a bubble wrap is heard on its taps', () => {
    expect(OPEN_CUES.box.map((c) => c.sound)).toEqual(['tapeRip', 'boxOpen']);
    expect(OPEN_CUES.long.map((c) => c.sound)).toEqual(['tapeRip', 'boxOpen']);
    expect(OPEN_CUES.crate.map((c) => c.sound)).toEqual(['crateOpen']);
    expect(OPEN_CUES.bubble).toEqual([]);
  });

  it('a parcel opened in a hurry plays the last of its sounds', () => {
    expect(hurriedCue('box')).toBe('boxOpen');
    expect(hurriedCue('crate')).toBe('crateOpen');
    expect(hurriedCue('bubble')).toBeNull();
  });
});

describe('the bubbles', () => {
  const spots = loadParcels().bubbles;

  it('a tap goes to the nearest bubble that is not popped', () => {
    expect(nearestBubble(spots, new Set(), { x: -15, y: 3 })).toBe(0);
    expect(nearestBubble(spots, new Set([0]), { x: -15, y: 3 })).toBe(4);
    expect(nearestBubble(spots, new Set(), { x: 100, y: 100 })).not.toBeNull();
  });

  it('all popped: nothing to pop', () => {
    expect(nearestBubble(spots, new Set(spots.map((_, i) => i)), { x: 0, y: 0 })).toBeNull();
  });

  it('a tap anywhere pops at most 11 bubbles to settle the wrap', () => {
    const popped = new Set<number>();
    let taps = 0;
    while (popped.size < Math.ceil(spots.length * 0.75)) {
      const next = nearestBubble(spots, popped, { x: (taps % 5) * 7 - 14, y: -10 });
      expect(next).not.toBeNull();
      popped.add(next as number);
      taps++;
    }
    expect(taps).toBe(11);
  });
});
