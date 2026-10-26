import type Phaser from 'phaser';
import type { FeelSettings } from '../application/feel';
import type { BuiltItem } from './assemble';

/** One beat of every counter tween; the real speed comes from `timeScale`, so sliders act live. */
const BEAT_MS = 1000;
/** Cat and sunbeam have fixed paces (prototypes/living.html); only sway and glow have sliders. */
const BREATHE_PERIOD_MS = 3200;
const SHIMMER_PERIOD_MS = 6000;
const BREATHE_SCALE = 1.035;
const SHIMMER_FROM = 0.65;
const PULSE_FROM = 0.55;

interface Running {
  readonly tween: Phaser.Tweens.Tween;
  /** Full period (there and back) the tween should have right now. */
  readonly period: () => number;
}

/**
 * Drives the animations of STYLE §7 on built items: sway (foliage, curtains), pulse (lamp glow),
 * breathe (cat) and shimmer (sunbeam). Sway amplitude and the periods follow the feel settings
 * live; a part never needs rebuilding for that.
 */
export class Animator {
  private readonly running = new Set<Running>();
  private readonly unsubscribe: () => void;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly feel: FeelSettings,
  ) {
    this.unsubscribe = feel.subscribe(() => this.retime());
  }

  /** Starts the item's animations. The returned function stops them (call before destroying it). */
  attach(item: BuiltItem, seed: string): () => void {
    const mine: Running[] = [];
    const phase = (hash(seed) % 1000) / 1000;
    for (const { image, animation } of item.moving) {
      if (animation.type === 'sway') {
        const slower = animation.pivot === 'bottom' ? 0.84 : 1;
        mine.push(
          this.start(
            () => this.feel.get('swayPeriodMs') * slower,
            phase,
            -1,
            1,
            (v) => image.setAngle(v * this.feel.get('swayAngle')),
          ),
        );
      } else if (animation.type === 'breathe') {
        // The sprite's own scale is 1 / its atlas scale; the breath stretches it from there.
        const unit = image.scaleX;
        mine.push(
          this.start(
            () => BREATHE_PERIOD_MS,
            phase,
            0,
            1,
            (v) => image.setScale(unit, unit * (1 + (BREATHE_SCALE - 1) * v)),
          ),
        );
      } else if (animation.type === 'shimmer') {
        mine.push(
          this.start(
            () => SHIMMER_PERIOD_MS,
            phase,
            0,
            1,
            (v) => image.setAlpha(SHIMMER_FROM + (1 - SHIMMER_FROM) * v),
          ),
        );
      }
    }
    if (item.glow.length > 0) {
      mine.push(
        this.start(
          () => this.feel.get('glowPulseMs'),
          phase,
          0,
          1,
          (v) => {
            for (const ring of item.glow) {
              ring.shape.setAlpha(ring.alpha * (PULSE_FROM + (1 - PULSE_FROM) * v));
            }
          },
        ),
      );
    }
    return () => {
      for (const run of mine) {
        run.tween.stop();
        this.running.delete(run);
      }
    };
  }

  /** A tween that swings a value between `from` and `to` and back, forever. */
  pulse(period: () => number, apply: (value: number) => void): () => void {
    const run = this.start(period, 0, 0, 1, apply);
    return () => {
      run.tween.stop();
      this.running.delete(run);
    };
  }

  destroy(): void {
    this.unsubscribe();
    for (const run of this.running) run.tween.stop();
    this.running.clear();
  }

  private start(
    period: () => number,
    phase: number,
    from: number,
    to: number,
    apply: (value: number) => void,
  ): Running {
    const tween = this.scene.tweens.addCounter({
      from,
      to,
      duration: BEAT_MS,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
      delay: phase * BEAT_MS,
      onUpdate: (self: Phaser.Tweens.Tween) => apply(self.getValue() ?? from),
    });
    const run: Running = { tween, period };
    tween.setTimeScale(timeScaleFor(period()));
    this.running.add(run);
    return run;
  }

  private retime(): void {
    for (const run of this.running) run.tween.setTimeScale(timeScaleFor(run.period()));
  }
}

/** A counter beat of BEAT_MS is half a period (there, then back). */
function timeScaleFor(period: number): number {
  return BEAT_MS / Math.max(1, period / 2);
}

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}
