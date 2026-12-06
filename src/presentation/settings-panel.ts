import type Phaser from 'phaser';
import {
  LANGUAGE_NAMES,
  SUPPORTED_LANGUAGES,
  keyOf,
  type Language,
  type Translate,
} from '../application/i18n';
import type { Settings } from '../application/settings';
import type { AudioService } from './audio';
import { BASE_WIDTH, INK } from './layout';
import { bleedRect, touchInFrame } from './frame-bleed';
import { IN_PLACE, type OverlayPlace } from './overlay-place';
import type { Size } from './viewport-math';
import { onTap, sinkOnPress, type UiKit } from './ui-kit';

const DEPTH = 1000;
const PANEL = { x: BASE_WIDTH / 2, y: 300, w: 280, h: 270 };
/** The language has a row of its own under its label: the names are long (3.4.4, Р3). */
const ROWS = { title: 199, sound: 249, language: 295, languages: 333, close: 391 };
/** Each language as a button with its own name, side by side, 6 px apart. */
const LANGUAGE_BUTTON = { w: 112, gap: 6 };
const LABEL_X = 52;
const DIM_ALPHA = 0.55;
const FADE_MS = 150;

export interface SettingsPanelDeps {
  readonly scene: Phaser.Scene;
  readonly kit: UiKit;
  readonly t: Translate;
  readonly audio: AudioService;
  /** What the player has set, and the language the game shows now (a manual pick or the default). */
  readonly settings: () => Settings;
  readonly language: () => Language;
  readonly onChange: (patch: Partial<Settings>) => void;
  readonly onClose: () => void;
  /**
   * Р8b: the scene's frame and where this panel (drawn on the portrait grid) is put in it; by
   * default the portrait frame, in place. The dim under it still covers the whole window.
   */
  readonly frame?: Size;
  readonly place?: OverlayPlace;
}

/**
 * The settings (TZ, «UI/UX → Хаб»): sound on or off, the language by its own name. Opened by the
 * gear of the hub and of the room (rule 3.3.3: the sound switch is reachable while playing). A
 * modal: the dimmed screen takes the touches, so nothing under the panel can be pressed. The only
 * place where the language is changed by hand.
 */
export class SettingsPanel {
  readonly root: Phaser.GameObjects.Container;
  private rows: Phaser.GameObjects.Container;
  private closing = false;

  constructor(private readonly deps: SettingsPanelDeps) {
    const { scene, kit, t } = deps;
    const dim = touchInFrame(bleedRect(scene, 0x000000, DIM_ALPHA, deps.frame, deps.place));
    // A tap on the dimmed screen outside the panel closes it, like the Close button.
    onTap(dim, () => this.close());
    const panel = kit.stretch('wish-bubble', PANEL.x, PANEL.y, PANEL.w, PANEL.h).setInteractive();
    const title = kit.text(PANEL.x, ROWS.title, t('settings.title'), {
      fontSize: '18px',
      fontStyle: 'bold',
    });
    this.rows = scene.add.container(0, 0);
    this.root = scene.add.container(0, 0, [dim, panel, title, this.rows]).setDepth(DEPTH);
    const place = deps.place ?? IN_PLACE;
    this.root.setPosition(place.x, place.y).setScale(place.scale);
    this.render();
    this.root.setAlpha(0);
    scene.tweens.add({ targets: this.root, alpha: 1, duration: FADE_MS });
  }

  destroy(): void {
    this.root.destroy();
  }

  private close(): void {
    if (this.closing) return;
    this.closing = true;
    this.deps.audio.play('tap');
    this.deps.scene.tweens.add({
      targets: this.root,
      alpha: 0,
      duration: FADE_MS,
      onComplete: () => this.deps.onClose(),
    });
  }

  /** The rows are rebuilt after a change, outside of the tap that caused it (its button goes away). */
  private change(patch: Partial<Settings>): void {
    this.deps.audio.play('tap');
    this.deps.onChange(patch);
    this.deps.scene.time.delayedCall(0, () => {
      if (this.root.active) this.render();
    });
  }

  private render(): void {
    const { kit, t, settings, language } = this.deps;
    this.rows.removeAll(true);
    const label = (y: number, text: string) =>
      kit.text(LABEL_X, y, text, { fontSize: '15px', fontStyle: 'bold' }).setOrigin(0, 0.5);
    const choice = (
      x: number,
      y: number,
      w: number,
      text: string,
      on: boolean,
      run: () => void,
    ) => {
      const button = kit.button({
        id: on ? 'btn-primary' : 'btn-secondary',
        x,
        y,
        width: w,
        label: text,
        fontSize: 14,
        ...(on ? { shadow: true } : { color: INK }),
        ledge: 4,
        // The choices stand 6 px apart (and 56 between rows): the touch areas are a hair narrower and at most 48 tall, to keep 8 between them.
        hit: { minH: 0, maxH: 48, trimX: 1 },
      });
      button.setEnabled(true);
      onTap(button.background, run, sinkOnPress(button.container));
      return button.container;
    };

    const soundOn = settings().sound;
    const current = language();
    this.rows.add([
      label(ROWS.sound, t('settings.sound')),
      choice(214, ROWS.sound, 96, t(soundOn ? 'settings.on' : 'settings.off'), soundOn, () =>
        this.change({ sound: !soundOn }),
      ),
      label(ROWS.language, t('settings.language')),
      ...SUPPORTED_LANGUAGES.map((lang, i) => {
        const { w, gap } = LANGUAGE_BUTTON;
        const left = PANEL.x - (SUPPORTED_LANGUAGES.length * (w + gap) - gap) / 2;
        return choice(
          left + w / 2 + i * (w + gap),
          ROWS.languages,
          w,
          LANGUAGE_NAMES[lang],
          lang === current,
          () => (lang === current ? undefined : this.change({ language: lang })),
        );
      }),
      choice(PANEL.x, ROWS.close, 120, t(keyOf('settings.close')), true, () => this.close()),
    ]);
  }
}
