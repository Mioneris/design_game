import type { SoundSpec, SoundsConfig } from '../application/sound-bank';

/**
 * Published files of the current sound phase (R2d: coins, star, curtain of the result), the ones the
 * owner listens to and answers on; earlier phases are already heard. A cut of one source counts too
 * (`coin-collect-3-hit` comes from `coin-collect-3`).
 */
const NEW_FILES = [
  'audio/pixabay-sfx/coin-collect-3',
  'audio/pixabay-sfx/achievement-badge-pop-sound-1',
  'audio/pixabay-sfx/movement-swipe-whoosh-2',
];

/** A sound is "new" when any of its takes is one of the files of the current phase. */
export function isNewSound(spec: Pick<SoundSpec, 'variants'>): boolean {
  return spec.variants.some(([ogg]) => NEW_FILES.some((file) => ogg?.startsWith(file)));
}

export type SoundFilter = 'all' | 'new' | 'old';

export function soundKeys(bank: SoundsConfig, filter: SoundFilter): string[] {
  return Object.entries(bank.sounds)
    .filter(([, spec]) => filter === 'all' || isNewSound(spec) === (filter === 'new'))
    .map(([key]) => key);
}

type Make = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props?: Partial<HTMLElementTagNameMap[K]>,
  ...children: (Node | string)[]
) => HTMLElementTagNameMap[K];

const FILTERS: { value: SoundFilter; text: string }[] = [
  { value: 'all', text: 'Все' },
  { value: 'new', text: 'Новые' },
  { value: 'old', text: 'Старые' },
];

/** The URL of the take in a format this browser plays: Ogg, M4A on iOS Safari. */
function urlFor(root: URL, take: readonly string[]): string {
  const probe = document.createElement('audio');
  const ogg = probe.canPlayType('audio/ogg; codecs="vorbis"') !== '';
  const picked =
    (ogg ? take.find((u) => u.endsWith('.ogg')) : take.find((u) => u.endsWith('.m4a'))) ?? take[0];
  return new URL(picked as string, root).href;
}

/**
 * Tab "Звуки": every key of the bank with a play button per take, marked new (current phase, R2d) or old. A take
 * plays at the volume the game gives it (volume x bus), so the levels can be compared by ear. One
 * sound at a time; a second press on the playing take stops it. The press is the user gesture
 * that opens the audio on a phone, so this works over plain http on the dev server.
 */
export function soundsTab(
  el: Make,
  bank: SoundsConfig,
  root: URL,
  filter: SoundFilter,
  setFilter: (filter: SoundFilter) => void,
): HTMLElement[] {
  let playing: { audio: HTMLAudioElement; button: HTMLButtonElement } | null = null;
  const stop = (): void => {
    if (!playing) return;
    playing.audio.pause();
    playing.button.setAttribute('aria-pressed', 'false');
    playing = null;
  };

  const play = (button: HTMLButtonElement, spec: SoundSpec, take: readonly string[]): void => {
    const wasThis = playing?.button === button;
    stop();
    if (wasThis) return;
    const audio = new Audio(urlFor(root, take));
    audio.volume = Math.min(1, spec.volume * bank.mixer[spec.bus]);
    audio.loop = spec.loop;
    audio.addEventListener('ended', () => {
      if (playing?.audio === audio) stop();
    });
    playing = { audio, button };
    button.setAttribute('aria-pressed', 'true');
    audio.play().catch(() => stop());
  };

  const filters = el(
    'div',
    { className: 'sounds-filter' },
    ...FILTERS.map((f) => {
      const button = el('button', { type: 'button', textContent: f.text });
      button.setAttribute('aria-pressed', String(f.value === filter));
      button.addEventListener('click', () => setFilter(f.value));
      return button;
    }),
  );

  const keys = soundKeys(bank, filter);
  const rows = keys.map((key) => {
    const spec = bank.sounds[key as keyof typeof bank.sounds];
    const fresh = isNewSound(spec);
    const buttons = spec.variants.map((take, i) => {
      const file =
        (take[0] ?? '')
          .split('/')
          .pop()
          ?.replace(/\.ogg$/, '') ?? '';
      const button = el('button', {
        type: 'button',
        className: 'play',
        textContent: `▶ ${spec.variants.length > 1 ? `${i + 1} · ` : ''}${file}`,
      });
      button.setAttribute('aria-pressed', 'false');
      button.addEventListener('click', () => play(button, spec, take));
      return button;
    });
    return el(
      'div',
      { className: 'sound-row' },
      el('span', { className: 'sound-key', textContent: key }),
      el('span', {
        className: `sound-tag ${fresh ? 'new' : 'old'}`,
        textContent: fresh ? 'новый' : 'старый',
      }),
      el('span', { className: 'sound-takes' }, ...buttons),
    );
  });

  return [filters, el('h2', {}, 'Звуки ', el('small', {}, `${keys.length} ключей`)), ...rows];
}
