import Phaser from 'phaser';
import { Animator } from '../presentation/animate';
import { atlasFor, atlasTextureKey, type ArtManifest } from '../presentation/art-manifest';
import { queueAtlas } from '../presentation/asset-loader';
import { FeelSettings } from '../application/feel';
import type { HubLayout } from '../application/hub-layout';
import { loadFeelDefaults, loadGameContent, loadHubLayout } from '../content';
import {
  HUB_ROOM,
  planHub,
  themeColors,
  themePaletteOf,
  type HubDisplay,
} from '../presentation/hub-plan';
import { HubBackdrop, HubHouse } from '../presentation/hub-world';
import { BASE_HEIGHT, BASE_WIDTH } from '../presentation/layout';
import { LightWave } from '../presentation/light-wave';
import { projectOffset } from '../presentation/iso';

const FACADE = 'brick';
/** The gift stands here on the lot (STYLE §17.1): the ring starts from it. */
const GIFT_CELL = { u: 5.0, v: 3.3 };

export interface ThemeSpikeParams {
  manifest: ArtManifest;
  root: URL;
  zoom: 1 | 2;
  theme: string;
}

export interface ThemeSpikeStats {
  fps: number;
  worlds: number;
  megabytes: number;
  atlases: { key: string; megabytes: number }[];
  decor: number;
  waving: boolean;
}

interface World {
  readonly theme: string;
  readonly root: Phaser.GameObjects.Container;
  readonly backdrop: HubBackdrop;
  readonly house: HubHouse;
  readonly animator: Animator;
}

/**
 * Spike of Ф11d (11.6): two worlds at once — the house of the day and the house of a theme, both
 * with their decor moving — and the ring of light that turns one into the other through a Mask
 * filter (T20). It answers one question on the phone: do two palettes fit in video memory and
 * in the frame time. Throwaway: nothing here ships; the pieces it uses do.
 */
export class ThemeSpikeScene extends Phaser.Scene {
  private readonly feel = new FeelSettings(loadFeelDefaults());
  private readonly layout: HubLayout = loadHubLayout();
  private worlds: World[] = [];
  private wave: LightWave | null = null;
  private overlay!: Phaser.GameObjects.Container;
  private theme: string;
  private both = false;

  constructor(private readonly params: ThemeSpikeParams) {
    super('theme-spike');
    this.theme = params.theme;
  }

  get themes(): readonly string[] {
    return this.layout.themes.paid;
  }

  get current(): string {
    return this.theme;
  }

  get feelValues(): FeelSettings {
    return this.feel;
  }

  private atlasesOf(theme: string): string[] {
    const { manifest } = this.params;
    const id = theme === this.layout.themes.free ? FACADE : themePaletteOf(manifest, theme, FACADE);
    const atlas = atlasFor(manifest, HUB_ROOM, id, 'facade');
    return atlas ? [atlas.key] : [];
  }

  preload(): void {
    const { manifest, root } = this.params;
    const keys = new Set(['hub', ...this.atlasesOf(this.theme)]);
    for (const atlas of manifest.atlases.filter((a) => keys.has(a.key))) {
      queueAtlas(this.load, atlas, root);
    }
  }

  create(): void {
    const cam = this.cameras.main;
    cam.setZoom(this.params.zoom).centerOn(BASE_WIDTH / 2, BASE_HEIGHT / 2);
    this.overlay = this.add.container(0, 0).setDepth(10);
    this.showOnly(this.layout.themes.free);
  }

  override update(_time: number, delta: number): void {
    for (const world of this.worlds) {
      world.backdrop.update(delta);
      world.house.update(delta);
    }
  }

  /** Loads the atlas of a theme and picks it: the next wave goes there. */
  async choose(theme: string): Promise<void> {
    const { manifest, root } = this.params;
    for (const key of this.atlasesOf(theme)) {
      if (this.textures.exists(atlasTextureKey(key))) continue;
      const atlas = manifest.atlases.find((a) => a.key === key);
      if (!atlas) continue;
      await new Promise<void>((resolve) => {
        queueAtlas(this.load, atlas, root);
        this.load.once(Phaser.Loader.Events.COMPLETE, () => resolve());
        this.load.start();
      });
    }
    this.theme = theme;
  }

  private display(theme: string): HubDisplay {
    const house = loadGameContent().houses[0];
    if (!house) throw new Error('theme spike: no house in the content');
    return {
      facadePalette: FACADE,
      shape: house.shape,
      windows: [
        { state: 'done', look: 'scandi' },
        { state: 'open', look: null },
        { state: 'closed', look: null },
        { state: 'closed', look: null },
      ],
      flowers: true,
      markSlot: 1,
      queuedSlots: [],
      theme,
    };
  }

  private build(theme: string): World {
    const { manifest } = this.params;
    const plan = planHub(manifest, this.layout, this.display(theme));
    const animator = new Animator(this, this.feel);
    const backdrop = new HubBackdrop(this, plan.behind, [-1, 0, 1], this.feel);
    const house = new HubHouse(this, plan, 0, animator, this.feel);
    const { field } = themeColors(manifest, this.layout, theme);
    const ground = this.add
      .rectangle(-BASE_WIDTH, 0, BASE_WIDTH * 3, BASE_HEIGHT, hex(field))
      .setOrigin(0, 0);
    const root = this.add.container(0, 0, [ground, backdrop.container, house.container]);
    return { theme, root, backdrop, house, animator };
  }

  private drop(world: World): void {
    world.animator.destroy();
    world.backdrop.destroy();
    world.house.destroy();
    world.root.destroy();
  }

  private showOnly(theme: string): void {
    for (const world of this.worlds) this.drop(world);
    this.worlds = [this.build(theme)];
    this.children.bringToTop(this.overlay);
    this.cameras.main.setBackgroundColor(
      hex(themeColors(this.params.manifest, this.layout, theme).field),
    );
  }

  /** "Both worlds stay": the old world is kept under the new one after the wave (the worst case for memory). */
  setKeepBoth(both: boolean): void {
    this.both = both;
  }

  /** The ring of light from the gift: the new world spreads over the one that is shown. */
  async play(durationMs = this.feel.get('themeWaveMs')): Promise<void> {
    if (this.wave) return;
    const target = this.theme;
    const shown = this.worlds[this.worlds.length - 1];
    if (!shown || shown.theme === target) return;
    const next = this.build(target);
    this.worlds.push(next);
    this.children.bringToTop(this.overlay);
    const at = projectOffset(GIFT_CELL.u, GIFT_CELL.v);
    const center = { x: this.layout.origin.x + at.x, y: this.layout.origin.y + at.y };
    const { veil } = themeColors(this.params.manifest, this.layout, target);
    const wave = new LightWave(this, next.root, this.overlay, center, hex(veil));
    this.wave = wave;
    wave.begin();
    await new Promise<void>((resolve) => {
      this.tweens.addCounter({
        from: 0,
        to: 1,
        duration: Math.max(1, durationMs),
        ease: 'Sine.easeInOut',
        onUpdate: (self: Phaser.Tweens.Tween) => wave.setProgress(self.getValue() ?? 1),
        onComplete: () => resolve(),
      });
    });
    wave.end();
    this.wave = null;
    this.cameras.main.setBackgroundColor(
      hex(themeColors(this.params.manifest, this.layout, target).field),
    );
    if (!this.both) {
      const old = this.worlds.splice(0, this.worlds.length - 1);
      for (const world of old) this.drop(world);
    }
  }

  stats(): ThemeSpikeStats {
    const atlases: ThemeSpikeStats['atlases'] = [];
    for (const key of this.textures.getTextureKeys()) {
      if (!key.startsWith('atlas:')) continue;
      const texture = this.textures.get(key);
      const bytes = texture.source.reduce((sum, page) => sum + page.width * page.height * 4, 0);
      atlases.push({ key: key.slice('atlas:'.length), megabytes: bytes / 1024 / 1024 });
    }
    return {
      fps: this.game.loop.actualFps,
      worlds: this.worlds.length,
      megabytes: atlases.reduce((sum, a) => sum + a.megabytes, 0),
      atlases,
      decor: this.worlds.reduce((n, w) => n + w.house.container.length, 0),
      waving: this.wave !== null,
    };
  }
}

const hex = (css: string): number => Phaser.Display.Color.HexStringToColor(css).color;
