import Phaser from 'phaser';
import { Ducker } from '../application/mixer';
import {
  pickTake,
  playParams,
  type SoundBank,
  type SoundKey,
  type SoundPlayer,
} from '../application/sound-bank';

/** A brush stroke at this speed (base px/s) is the loudest and the highest scrub. */
const SCRUB_FAST = 900;
/** The loop never drops below this share of its level while the finger moves. */
const SCRUB_FLOOR = 0.3;
/** The brush counts as still when no stroke arrived for this long. */
const SCRUB_IDLE_MS = 140;
/** Pitch of the scrub: down when slow, up when fast, cents round the spec's own. */
const SCRUB_SLOW_CENTS = -200;
const SCRUB_FAST_CENTS = 250;
/** Time constants of the loop's level: quick to swell, slower to die away. */
const SCRUB_SWELL_MS = 60;
const SCRUB_FADE_MS = 130;
/** The pitch of the scrub is set again only after it has moved by this much. */
const SCRUB_CENTS_STEP = 8;

const MUSIC_MARKER = 'loop';

const keyOf = (key: SoundKey, take: number): string => `sfx:${key}:${take}`;

/**
 * The sound of the game: loads the bank, plays one-shots with their variation, runs the brush
 * loop and the background track, and keeps the two buses (sfx, music) at their levels with the
 * music ducked under fanfares and ads. One for the whole game, so the music goes on across scenes.
 * The platform's mute and pause are applied to Phaser's sound manager as a whole
 * (runtime-binding.ts); what is silenced here is an ad playing over the game.
 */
export class AudioService implements SoundPlayer {
  private game: Phaser.Game | null = null;
  private readonly ducker: Ducker;
  private readonly lastAt = new Map<SoundKey, number>();
  private readonly lastTake = new Map<SoundKey, number>();
  private silenced = false;
  private musicSound: Phaser.Sound.BaseSound | null = null;
  private scrubSound: Phaser.Sound.BaseSound | null = null;
  private scrubSpeed = 0;
  private scrubAt = -Infinity;
  private scrubHeld = false;
  private scrubLevel = 0;
  private scrubCents = 0;

  constructor(
    private readonly bank: SoundBank,
    private readonly root: URL,
    private readonly random: () => number = Math.random,
  ) {
    this.ducker = new Ducker(() => bank.mixer);
  }

  /** Queues every take of every sound on the loader of the preload scene; the game is learnt from it. */
  queue(loader: Phaser.Loader.LoaderPlugin): void {
    this.game = loader.systems.game;
    this.game.events.on(Phaser.Core.Events.PRE_STEP, this.tick, this);
    for (const key of this.bank.keys()) {
      this.bank.get(key).variants.forEach((urls, take) => {
        loader.audio(
          keyOf(key, take),
          urls.map((url) => new URL(url, this.root).href),
        );
      });
    }
  }

  /** The sound of a thing placed in `zone`: the scene calls it when the thing shows. */
  playPlacement(zone: string): void {
    const key = this.bank.placeSound(zone);
    if (key) this.play(key);
  }

  /** One play of a sound; `extraDetune` (cents) raises this play only, `delayMs` puts it off. */
  play(key: SoundKey, extraDetune = 0, delayMs = 0): void {
    const game = this.game;
    // Until the first touch the browser keeps the audio context shut. A sound started now is not
    // lost but held, and every one of them would burst out at once with the first tap: drop them.
    if (!game || game.sound.locked) return;
    const spec = this.bank.get(key);
    const now = performance.now();
    if (now - (this.lastAt.get(key) ?? -Infinity) < spec.minGapMs) return;
    const take = pickTake(spec.variants.length, this.lastTake.get(key) ?? null, this.random);
    const cacheKey = keyOf(key, take);
    if (!game.cache.audio.exists(cacheKey)) return;
    this.lastAt.set(key, now);
    this.lastTake.set(key, take);
    if (spec.duckMs > 0) this.ducker.duckFor(now + delayMs, spec.duckMs);
    const { volume, detune } = playParams(spec, extraDetune, this.random);
    game.sound.play(cacheKey, {
      volume: this.busLevel(spec.bus) * volume,
      detune,
      delay: delayMs / 1000,
    });
  }

  /** The brush moved at `speed` (base px/s) over a stain: the loop swells, higher the faster. */
  scrub(speed: number): void {
    if (!this.game || this.game.sound.locked) return;
    this.scrubSpeed = speed;
    this.scrubAt = performance.now();
    this.scrubHeld = true;
    if (!this.scrubSound) {
      const cacheKey = keyOf('scrub', 0);
      if (!this.game.cache.audio.exists(cacheKey)) return;
      this.scrubSound = this.game.sound.add(cacheKey, { loop: true, volume: 0 });
    }
    if (!this.scrubSound.isPlaying) this.scrubSound.play();
  }

  /** The finger let go: the loop dies away. */
  scrubStop(): void {
    this.scrubHeld = false;
  }

  /** The background track, once; it loops from then on. */
  startMusic(): void {
    const game = this.game;
    if (!game || this.musicSound) return;
    const cacheKey = keyOf('music', 0);
    if (!game.cache.audio.exists(cacheKey)) return;
    const { loopSeconds } = this.bank.get('music');
    const sound = game.sound.add(cacheKey, { loop: true, volume: 0 });
    this.musicSound = sound;
    if (loopSeconds === undefined) {
      sound.play();
      return;
    }
    // Phaser schedules the next round on the audio clock at the end of the marker, to the sample.
    sound.addMarker({
      name: MUSIC_MARKER,
      start: 0,
      duration: loopSeconds,
      config: { loop: true },
    });
    sound.play(MUSIC_MARKER);
  }

  /** An ad is playing: every sound but the platform's own goes quiet and the music ducks. */
  setSilenced(on: boolean): void {
    this.silenced = on;
    this.ducker.hold('ad', on);
    if (on) this.scrubHeld = false;
  }

  /** Pushes the levels of the buses to the sounds that run for a long time. */
  private readonly tick = (): void => {
    const now = performance.now();
    if (this.musicSound) {
      const spec = this.bank.get('music');
      const level = this.busLevel('music') * this.ducker.gain(now);
      (this.musicSound as Phaser.Sound.WebAudioSound).setVolume(spec.volume * level);
    }
    this.tickScrub(now);
  };

  private lastTickAt = performance.now();

  private tickScrub(now: number): void {
    const dt = now - this.lastTickAt;
    this.lastTickAt = now;
    const sound = this.scrubSound as Phaser.Sound.WebAudioSound | null;
    if (!sound) return;
    const moving = this.scrubHeld && now - this.scrubAt <= SCRUB_IDLE_MS;
    const fast = Math.min(1, this.scrubSpeed / SCRUB_FAST);
    const target = moving ? SCRUB_FLOOR + (1 - SCRUB_FLOOR) * fast : 0;
    const time = target > this.scrubLevel ? SCRUB_SWELL_MS : SCRUB_FADE_MS;
    this.scrubLevel += (target - this.scrubLevel) * (1 - Math.exp(-dt / time));
    if (target === 0 && this.scrubLevel < 0.01) {
      this.scrubLevel = 0;
      if (sound.isPlaying) sound.stop();
      return;
    }
    const spec = this.bank.get('scrub');
    sound.setVolume(spec.volume * this.busLevel(spec.bus) * this.scrubLevel);
    // A change of pitch makes Phaser rebuild the loop: only when it is heard.
    const cents = spec.detune + SCRUB_SLOW_CENTS + (SCRUB_FAST_CENTS - SCRUB_SLOW_CENTS) * fast;
    if (Math.abs(cents - this.scrubCents) >= SCRUB_CENTS_STEP) {
      this.scrubCents = cents;
      sound.setDetune(cents);
    }
  }

  private busLevel(bus: 'sfx' | 'music'): number {
    return this.silenced ? 0 : this.bank.mixer[bus];
  }
}
