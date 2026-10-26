import type sounds from '../content/sounds.json';

/** Every sound of the bank, from content/sounds.json (checked by tools/validate-content). */
export type SoundKey = keyof (typeof sounds)['sounds'];
export type SoundBus = 'sfx' | 'music';

/** One sound: takes of it, and how each play is varied. Volumes are shares of 1. */
export interface SoundSpec {
  readonly bus: SoundBus;
  /** A take lists the same recording per format, best first (Ogg, then M4A for iOS Safari). */
  readonly variants: readonly (readonly string[])[];
  readonly volume: number;
  /** Shift of every play, cents: negative is lower and duller, which is what makes a sound soft. */
  readonly detune: number;
  /** Random pitch spread around it, +- cents (5% is about 85). */
  readonly pitchSpread: number;
  /** Random loudness spread, +- share of the volume. */
  readonly volumeSpread: number;
  /** Minimum gap between two plays, ms: the brush and the coins fire fast. */
  readonly minGapMs: number;
  /** Music ducks for this long when the sound plays; 0 for none. */
  readonly duckMs: number;
  readonly loop: boolean;
  /**
   * The exact length of a loop, s. Encoders pad the end of a file (a few ms in Ogg, more in
   * M4A), so a loop that runs to the end of the file would pause at the seam; this one runs
   * to the sample the loop was made for.
   */
  readonly loopSeconds?: number;
}

export interface MixerConfig {
  /** Level of each bus. */
  readonly sfx: number;
  readonly music: number;
  /** Music level under a fanfare or an ad, as a share of its own. */
  readonly duckGain: number;
  readonly duckFadeMs: number;
  readonly duckReleaseMs: number;
}

export interface SoundsConfig {
  readonly mixer: MixerConfig;
  /** The sound of an item placed in a zone, by the material class of the zone. */
  readonly placeByZone: Readonly<Record<string, SoundKey>>;
  readonly sounds: Readonly<Record<SoundKey, SoundSpec>>;
}

/** What plays sounds, as the layers below presentation see it (the dev panel auditions with it). */
export interface SoundPlayer {
  /** One play; `extraDetune` (cents) raises this play only, `delayMs` puts it off. */
  play(key: SoundKey, extraDetune?: number, delayMs?: number): void;
  /** The brush moved at `speed` (base px/s): keeps the scrub loop going. */
  scrub(speed: number): void;
  scrubStop(): void;
}

/** The numbers the dev panel's sliders can change, with their ranges. */
export const SOUND_TUNING = {
  volume: { label: 'volume', min: 0, max: 1, step: 0.01 },
  detune: { label: 'pitch shift, cents', min: -1200, max: 1200, step: 10 },
  pitchSpread: { label: 'pitch spread +-, cents', min: 0, max: 400, step: 5 },
} as const;
export type SoundTuningKey = keyof typeof SOUND_TUNING;

export const MIXER_RANGES = { min: 0, max: 1, step: 0.01 } as const;
export type BusKey = SoundBus;

/** The bank with its live values: starts from the content, the dev panel's sliders move them. */
export class SoundBank {
  private specs: Record<SoundKey, SoundSpec>;
  private levels: MixerConfig;

  constructor(private readonly config: SoundsConfig) {
    this.specs = { ...config.sounds };
    this.levels = { ...config.mixer };
  }

  keys(): SoundKey[] {
    return Object.keys(this.specs) as SoundKey[];
  }

  get(key: SoundKey): SoundSpec {
    return this.specs[key];
  }

  /** The sound of an item placed in `zone`; null for a zone that has none. */
  placeSound(zone: string): SoundKey | null {
    return this.config.placeByZone[zone] ?? null;
  }

  get mixer(): MixerConfig {
    return this.levels;
  }

  /** Slider values are clamped to their range. */
  tune(key: SoundKey, name: SoundTuningKey, value: number): void {
    const { min, max } = SOUND_TUNING[name];
    this.specs = { ...this.specs, [key]: { ...this.specs[key], [name]: clamp(value, min, max) } };
  }

  setBusLevel(bus: BusKey, value: number): void {
    this.levels = { ...this.levels, [bus]: clamp(value, MIXER_RANGES.min, MIXER_RANGES.max) };
  }

  /** The tuned values that differ from the content, ready to paste back into sounds.json. */
  tuned(): Record<string, Record<string, number>> {
    const out: Record<string, Record<string, number>> = {};
    for (const key of this.keys()) {
      const changed: Record<string, number> = {};
      for (const name of Object.keys(SOUND_TUNING) as SoundTuningKey[]) {
        if (this.specs[key][name] !== this.config.sounds[key][name]) {
          changed[name] = this.specs[key][name];
        }
      }
      if (Object.keys(changed).length > 0) out[key] = changed;
    }
    for (const bus of ['sfx', 'music'] as const) {
      if (this.levels[bus] !== this.config.mixer[bus])
        out['mixer'] = { ...out['mixer'], [bus]: this.levels[bus] };
    }
    return out;
  }
}

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

/** A take other than `last` when there is a choice; `random` is in [0, 1). */
export function pickTake(count: number, last: number | null, random: () => number): number {
  if (count <= 1) return 0;
  const take = Math.floor(random() * count);
  return take === last ? (take + 1) % count : take;
}

export interface PlayParams {
  readonly volume: number;
  /** Cents. */
  readonly detune: number;
}

/** Volume and pitch of one play: the spec varied a little so repeats do not sound mechanical. */
export function playParams(spec: SoundSpec, extraDetune: number, random: () => number): PlayParams {
  const spread = (width: number): number => (random() * 2 - 1) * width;
  return {
    volume: Math.min(1, Math.max(0, spec.volume * (1 + spread(spec.volumeSpread)))),
    detune: spec.detune + extraDetune + spread(spec.pitchSpread),
  };
}
