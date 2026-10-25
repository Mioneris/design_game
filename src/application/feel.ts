import type { Unsubscribe } from '../ports';

/** Numbers that are tuned by feel, not by balance: durations of tweens and the like (rule 13). */
export interface FeelValues {
  /** After the first pick in an empty zone, move on to the next empty one. */
  readonly autoAdvance: boolean;
  /** Pause before that move, so the player sees the item and the client's reaction. */
  readonly autoAdvanceDelayMs: number;
  /** Pop of the client's portrait on a pick. */
  readonly reactDurationMs: number;
  readonly reactScale: number;
  /** One beat of the zone highlight. */
  readonly highlightPulseMs: number;
  /** A new item popping into the room. */
  readonly itemAppearMs: number;
  /** Full period of the lamp glow. */
  readonly glowPulseMs: number;
  /** Full period of the foliage and curtain sway. */
  readonly swayPeriodMs: number;
  /** Peak sway, degrees. */
  readonly swayAngle: number;
}

export type FeelKey = keyof FeelValues;
export type NumericFeelKey = { [K in FeelKey]: FeelValues[K] extends number ? K : never }[FeelKey];

export interface FeelRange {
  readonly label: string;
  readonly min: number;
  readonly max: number;
  readonly step: number;
}

/** Slider ranges of the dev panel (T17); the single list of what can be tuned. */
export const FEEL_RANGES: Readonly<Record<NumericFeelKey, FeelRange>> = {
  autoAdvanceDelayMs: { label: 'auto-advance delay, ms', min: 0, max: 2000, step: 50 },
  reactDurationMs: { label: 'portrait pop, ms', min: 60, max: 1000, step: 20 },
  reactScale: { label: 'portrait pop scale', min: 1, max: 1.5, step: 0.01 },
  highlightPulseMs: { label: 'zone highlight beat, ms', min: 200, max: 2000, step: 50 },
  itemAppearMs: { label: 'item appear, ms', min: 0, max: 800, step: 20 },
  glowPulseMs: { label: 'lamp glow period, ms', min: 800, max: 8000, step: 100 },
  swayPeriodMs: { label: 'sway period, ms', min: 1500, max: 10000, step: 100 },
  swayAngle: { label: 'sway angle, deg', min: 0, max: 4, step: 0.1 },
};

type Listener = (key: FeelKey) => void;

/** Live feel values: the scene reads them, the dev panel changes them, listeners follow. */
export class FeelSettings {
  private values: FeelValues;
  private readonly listeners = new Set<Listener>();

  constructor(defaults: FeelValues) {
    this.values = { ...defaults };
  }

  get<K extends FeelKey>(key: K): FeelValues[K] {
    return this.values[key];
  }

  /** Numbers are clamped to the slider range. */
  set<K extends FeelKey>(key: K, value: FeelValues[K]): void {
    const next = typeof value === 'number' ? clampTo(key as NumericFeelKey, value) : value;
    if (this.values[key] === next) return;
    this.values = { ...this.values, [key]: next };
    this.listeners.forEach((listener) => listener(key));
  }

  subscribe(listener: Listener): Unsubscribe {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

function clampTo(key: NumericFeelKey, value: number): number {
  const { min, max } = FEEL_RANGES[key];
  return Math.min(max, Math.max(min, value));
}
