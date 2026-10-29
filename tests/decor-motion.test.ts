import { describe, expect, it } from 'vitest';
import type { DecorMove } from '../src/application/hub-layout';
import {
  DecorMotion,
  METEOR_FLASH,
  periodOf,
  poseOf,
  type MotionParams,
} from '../src/presentation/decor-motion';
import { fullRadius } from '../src/presentation/light-wave-math';
import { FeelSettings } from '../src/application/feel';
import { loadFeelDefaults } from '../src/content';

const params: MotionParams = {
  driftMs: 18000,
  driftPx: 16,
  twinkleMs: 2200,
  pulseMs: 4000,
  pulseShare: 0.07,
  batMs: 7000,
  batPx: 50,
  ghostMs: 3200,
  hopMs: 2600,
  hopPx: 7,
  swayMs: 3200,
  swayDeg: 4,
  floatMs: 3000,
  floatPx: 14,
  meteorMs: 6000,
  flakeMs: 9000,
  petalMs: 11000,
};

const MOVES: DecorMove[] = [
  'drift',
  'twinkle',
  'pulse',
  'bat',
  'ghost',
  'float',
  'hop',
  'bob',
  'sway',
  'meteor',
  'flake',
  'petal',
];

describe('decor motions (STYLE §17.5)', () => {
  it('every move has a period and a pose at every point of the cycle', () => {
    for (const move of MOVES) {
      expect(periodOf(move, params)).toBeGreaterThan(0);
      for (const u of [0, 0.25, 0.5, 0.75, 0.999]) {
        const pose = poseOf(move, u, params);
        for (const n of Object.values(pose)) expect(Number.isFinite(n)).toBe(true);
        expect(pose.alpha).toBeGreaterThanOrEqual(0);
        expect(pose.alpha).toBeLessThanOrEqual(1);
      }
    }
  });

  it('clouds drift by the range either way; stars twinkle between dim and full', () => {
    expect(poseOf('drift', 0.25, params).dx).toBeCloseTo(16);
    expect(poseOf('drift', 0.75, params).dx).toBeCloseTo(-16);
    expect(poseOf('twinkle', 0, params).alpha).toBeCloseTo(0.3);
    expect(poseOf('twinkle', 0.5, params).alpha).toBeCloseTo(1);
  });

  it('a meteor flashes down and to the left for a quarter of its cycle and then rests unseen', () => {
    expect(poseOf('meteor', 0, params).alpha).toBe(0);
    const mid = poseOf('meteor', METEOR_FLASH / 2, params);
    expect(mid.dx).toBeCloseTo(-150);
    expect(mid.dy).toBeCloseTo(85);
    expect(mid.alpha).toBeGreaterThan(0);
    expect(poseOf('meteor', 0.5, params).alpha).toBe(0);
  });

  it('a hop is in the air for part of the cycle and on the ground for the rest', () => {
    expect(poseOf('hop', 0.275, params).dy).toBeCloseTo(-7);
    expect(poseOf('hop', 0.8, params).dy).toBe(0);
  });

  it('snow falls from above the scene to below it, swaying', () => {
    expect(poseOf('flake', 0, params).dy).toBe(-20);
    expect(poseOf('flake', 0.5, params).dx).toBeCloseTo(12);
    expect(poseOf('flake', 0.999, params).dy).toBeGreaterThan(490);
  });

  it('moves the pieces by their own periods and wraps the cycle', () => {
    const feel = new FeelSettings(loadFeelDefaults());
    const motion = new DecorMotion(feel);
    const calls: number[] = [];
    const image = {
      setPosition: (x: number) => calls.push(x),
      setAngle: () => undefined,
      setScale: () => undefined,
      setAlpha: () => undefined,
    };
    const piece = {
      image,
      move: 'drift' as const,
      x: 100,
      y: 50,
      scaleX: 1,
      scaleY: 1,
      k: 1,
      u: 0,
    };
    motion.add(piece);
    expect(motion.size).toBe(1);
    motion.update(feel.get('themeDriftMs') / 4);
    expect(piece.u).toBeCloseTo(0.25);
    expect(calls.at(-1)).toBeCloseTo(100 + feel.get('themeDriftPx'));
    motion.update(feel.get('themeDriftMs'));
    expect(piece.u).toBeCloseTo(0.25);
  });
});

describe('the ring of light', () => {
  it('reaches past the farthest corner of the screen', () => {
    const r = fullRadius({ x: 224, y: 358 });
    expect(r).toBeGreaterThan(Math.hypot(224, 358));
    expect(fullRadius({ x: 0, y: 0 })).toBeGreaterThan(Math.hypot(360, 640));
  });
});
