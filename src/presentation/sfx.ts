import Phaser from 'phaser';
import grass1 from '../assets/sfx/kenney-impact-sounds/footstep_grass_001.ogg?url';
import grass2 from '../assets/sfx/kenney-impact-sounds/footstep_grass_002.ogg?url';
import soft1 from '../assets/sfx/kenney-impact-sounds/impactSoft_medium_001.ogg?url';
import soft3 from '../assets/sfx/kenney-impact-sounds/impactSoft_medium_003.ogg?url';
import wood1 from '../assets/sfx/kenney-impact-sounds/impactWood_light_001.ogg?url';
import wood3 from '../assets/sfx/kenney-impact-sounds/impactWood_light_003.ogg?url';
import cloth1 from '../assets/sfx/kenney-rpg-audio/cloth1.ogg?url';
import cloth2 from '../assets/sfx/kenney-rpg-audio/cloth2.ogg?url';
import cloth3 from '../assets/sfx/kenney-rpg-audio/cloth3.ogg?url';
import whooshUrl from '../assets/sfx/kenney-interface-sounds/minimize_008.ogg?url';
import stainDoneUrl from '../assets/sfx/kenney-interface-sounds/confirmation_001.ogg?url';
import roomCleanUrl from '../assets/sfx/kenney-interface-sounds/confirmation_002.ogg?url';

/** Sounds of the cleaning. Placeholders from Kenney packs (CC0); credits in docs/CREDITS.md. */
export type SfxName =
  | 'pick'
  | 'put'
  | 'fling'
  | 'trashDone'
  | 'scrub'
  | 'stainDone'
  | 'roomClean'
  // Ф7: the hub and the result. Placeholders on the same files; the real ones are Ф8.2.
  | 'zoom'
  | 'curtain'
  | 'star'
  | 'coin'
  | 'bonus'
  | 'houseDone';

interface SfxSpec {
  /** Several takes of one sound: a random one per play keeps repeats from sounding mechanical. */
  readonly files: readonly string[];
  readonly volume: number;
  /** Shift of every play, cents: negative is lower and duller, which is what makes a sound soft. */
  readonly detune: number;
  /** Minimum gap between two plays, ms: the scrub fires on every move of a stroke. */
  readonly minGapMs?: number;
}

/**
 * Chosen by measurement (spectral centroid, attack): rustles and wooden taps instead of the
 * interface blips (4–8 kHz). The values are guesses for the ear and are tuned on the phone.
 */
const SPECS: Readonly<Record<SfxName, SfxSpec>> = {
  pick: { files: [grass1, grass2], volume: 0.55, detune: -300 },
  put: { files: [soft1, soft3], volume: 0.8, detune: 0 },
  fling: { files: [whooshUrl], volume: 0.45, detune: 0 },
  trashDone: { files: [wood1, wood3], volume: 0.7, detune: -250 },
  scrub: { files: [cloth1, cloth2, cloth3], volume: 0.7, detune: 0, minGapMs: 220 },
  stainDone: { files: [stainDoneUrl], volume: 0.5, detune: 0 },
  roomClean: { files: [roomCleanUrl], volume: 0.7, detune: 0 },
  zoom: { files: [whooshUrl], volume: 0.5, detune: -500 },
  curtain: { files: [whooshUrl], volume: 0.6, detune: -900 },
  star: { files: [stainDoneUrl], volume: 0.6, detune: 0 },
  coin: { files: [stainDoneUrl], volume: 0.4, detune: 700, minGapMs: 40 },
  bonus: { files: [roomCleanUrl], volume: 0.7, detune: 700 },
  houseDone: { files: [roomCleanUrl], volume: 0.9, detune: 400 },
};

/** A bit of pitch and loudness variation around the spec so that repeats feel alive (cents, share). */
const DETUNE_JITTER_CENTS = 150;
const VOLUME_JITTER = 0.15;

const keyOf = (name: SfxName, take: number): string => `sfx:${name}:${take}`;

/** Queues every sound on a loader (the preload scene). */
export function queueSfx(loader: Phaser.Loader.LoaderPlugin): void {
  for (const [name, spec] of Object.entries(SPECS) as [SfxName, SfxSpec][]) {
    spec.files.forEach((url, take) => loader.audio(keyOf(name, take), url));
  }
}

/**
 * Plays the sounds. The platform's mute and pause are applied to Phaser's sound manager as a
 * whole (runtime-binding.ts), so nothing here asks about them.
 */
export class Sfx {
  private readonly lastAt = new Map<SfxName, number>();
  private readonly lastTake = new Map<SfxName, number>();

  constructor(private readonly scene: Phaser.Scene) {}

  /** `extraDetune` (cents) raises one play on top of the spec: the three notes of the stars. */
  play(name: SfxName, extraDetune = 0): void {
    const spec = SPECS[name];
    const now = this.scene.time.now;
    if (now - (this.lastAt.get(name) ?? -Infinity) < (spec.minGapMs ?? 0)) return;
    const take = this.pickTake(name, spec.files.length);
    const key = keyOf(name, take);
    if (!this.scene.cache.audio.exists(key)) return;
    this.lastAt.set(name, now);
    this.scene.sound.play(key, {
      volume: spec.volume * (1 + Phaser.Math.FloatBetween(-VOLUME_JITTER, VOLUME_JITTER)),
      detune:
        spec.detune + extraDetune + Phaser.Math.Between(-DETUNE_JITTER_CENTS, DETUNE_JITTER_CENTS),
    });
  }

  /** A random take that differs from the previous one when there is a choice. */
  private pickTake(name: SfxName, count: number): number {
    if (count === 1) return 0;
    const last = this.lastTake.get(name);
    let take = Phaser.Math.Between(0, count - 1);
    if (take === last) take = (take + 1) % count;
    this.lastTake.set(name, take);
    return take;
  }
}
