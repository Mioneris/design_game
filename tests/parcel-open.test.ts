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

  it('a bubble wrap: the film is gone, three scraps fly off and fade, the thing shows at 160 ms', () => {
    const start = openPose('bubble', 0);
    expect(start.bodyVisible).toBe(false);
    expect(start.parts.map((p) => p.id)).toEqual([
      'bubble-scrap-a',
      'bubble-scrap-b',
      'bubble-scrap-c',
    ]);
    expect(start.parts.every((p) => p.x === 0 && p.y === 0 && p.alpha === 1)).toBe(true);
    // 40 % of the way: still opaque, the thing shows.
    expect(openPose('bubble', 0.39).revealed).toBe(false);
    expect(openPose('bubble', 0.41).revealed).toBe(true);
    expect(openPose('bubble', 0.4).parts.every((p) => p.alpha === 1)).toBe(true);
    const end = openPose('bubble', 1);
    expect(end.parts).toEqual([
      { id: 'bubble-scrap-a', x: -44, y: -52, rot: -28, alpha: 0 },
      { id: 'bubble-scrap-b', x: 50, y: -36, rot: 22, alpha: 0 },
      { id: 'bubble-scrap-c', x: -22, y: 34, rot: -14, alpha: 0 },
    ]);
    expect(end.fade).toBe(0);
    // Ease-out: more than half of the way in the first half of the time.
    expect(Math.abs(openPose('bubble', 0.5).parts[0]?.x ?? 0)).toBeGreaterThan(22);
  });

  it('the thing shows at the open frame, never before it', () => {
    for (const kind of PARCEL_KINDS) {
      const at = revealProgress(kind);
      expect(at, kind).toBeGreaterThanOrEqual(0.4);
      expect(at, kind).toBeLessThan(0.9);
      expect(openPose(kind, at - 0.01).revealed, kind).toBe(false);
      expect(openPose(kind, at + 0.01).revealed, kind).toBe(true);
    }
    expect(revealProgress('bubble')).toBeCloseTo(0.4);
  });

  it('progress outside 0..1 is held to the ends', () => {
    expect(openPose('box', -1).body).toBe('box-closed');
    expect(openPose('box', 9).body).toBe('box-open');
  });

  it('the pieces that come off are those of the art', () => {
    expect(partIds('box', null)).toEqual(['box-tape']);
    expect(partIds('long', 'long-band-wall')).toEqual(['long-lid', 'long-band-wall']);
    expect(partIds('crate', null)).toEqual(['crate-lid', 'crate-straps']);
    expect(partIds('bubble', null)).toEqual(['bubble-scrap-a', 'bubble-scrap-b', 'bubble-scrap-c']);
  });
});

describe('the sounds of an opening (the table «Звук игры»)', () => {
  it('a box and a long box tear the tape, then open; a crate knocks; a bubble wrap is heard on its taps (and the tear in an order)', () => {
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
    expect(nearestBubble(spots, new Set(), { x: -21, y: -69 })).toBe(0);
    expect(nearestBubble(spots, new Set([0]), { x: -21, y: -69 })).toBe(1);
    expect(nearestBubble(spots, new Set(), { x: 100, y: 100 })).not.toBeNull();
  });

  it('all popped: nothing to pop', () => {
    expect(nearestBubble(spots, new Set(spots.map((_, i) => i)), { x: 0, y: 0 })).toBeNull();
  });

  it('six taps pop all six bubbles, wherever they land', () => {
    expect(spots).toHaveLength(6);
    const popped = new Set<number>();
    for (let taps = 0; taps < 6; taps++) {
      const next = nearestBubble(spots, popped, { x: (taps % 5) * 7 - 14, y: -10 });
      expect(next).not.toBeNull();
      popped.add(next as number);
    }
    expect(popped.size).toBe(6);
    expect(nearestBubble(spots, popped, { x: 0, y: 0 })).toBeNull();
  });
});
