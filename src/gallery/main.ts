import {
  fetchManifest,
  frameName,
  paletteFor,
  type ArtAsset,
  type ArtAtlas,
  type ArtManifest,
} from '../presentation/art-manifest';
import { loadFrames, type GalleryFrame } from './atlas-frames';
import { drawAsset } from './draw';
import './style.css';

/** STYLE §8: bottom-to-top draw order of layers. */
const LAYERS = ['slab', 'floor', 'wall', 'wall-decor', 'floor-decal', 'object', 'fx'] as const;

interface ViewState {
  palette: string;
  state: 'before' | 'after';
  dark: boolean;
  scale: 1 | 2;
  grid: boolean;
}

/** The gallery lives at /gallery/, one level below the site root. */
const ROOT = new URL('../', location.href);
const app = document.getElementById('app') as HTMLElement;

function readState(manifest: ArtManifest): ViewState {
  const q = new URLSearchParams(location.search);
  const palette = q.get('palette');
  return {
    palette: manifest.palettes.some((p) => p.id === palette)
      ? (palette as string)
      : manifest.defaultPalette,
    state: q.get('state') === 'before' ? 'before' : 'after',
    dark: q.get('bg') === 'dark',
    scale: q.get('scale') === '2' ? 2 : 1,
    grid: q.get('grid') !== '0',
  };
}

function writeState(view: ViewState): void {
  const q = new URLSearchParams({
    palette: view.palette,
    state: view.state,
    bg: view.dark ? 'dark' : 'light',
    scale: String(view.scale),
    grid: view.grid ? '1' : '0',
  });
  history.replaceState(null, '', `?${q.toString()}`);
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function segmented<T extends string>(
  label: string,
  options: { value: T; text: string }[],
  current: () => T,
  onPick: (value: T) => void,
): HTMLElement {
  const group = el('div', { className: 'group' }, el('span', {}, label));
  const buttons = options.map(({ value, text }) => {
    const button = el('button', { type: 'button' }, text);
    button.addEventListener('click', () => {
      onPick(value);
      refresh();
    });
    group.append(button);
    return { value, button };
  });
  const refresh = () => {
    for (const { value, button } of buttons)
      button.setAttribute('aria-pressed', String(value === current()));
  };
  refresh();
  return group;
}

function weightTable(title: string, atlases: ArtAtlas[]): HTMLElement {
  const kb = (n: number) => `${(n / 1024).toFixed(1)} КБ`;
  const rows = atlases.map((a) =>
    el(
      'tr',
      {},
      el('td', {}, a.key + (a.lazy ? ' (lazy)' : '')),
      el('td', {}, String(a.frames)),
      el('td', {}, a.pages.map((p) => `${p.width}×${p.height}`).join(', ')),
      el('td', {}, kb(a.bytes)),
    ),
  );
  const head = el('tr', {}, ...['Атлас', 'Кадров', 'Страницы', 'Вес'].map((t) => el('th', {}, t)));
  return el('section', {}, el('h2', {}, title), el('table', {}, head, ...rows));
}

async function main(): Promise<void> {
  const manifest = await fetchManifest(ROOT);
  if (!manifest.gallery) throw new Error('manifest has no gallery atlases (production build?)');
  const frames = await loadFrames(ROOT, manifest.gallery);
  const view = readState(manifest);

  const content = el('main');
  const render = (): void => {
    writeState(view);
    document.documentElement.dataset.bg = view.dark ? 'dark' : 'light';
    content.replaceChildren();
    for (const [room, data] of Object.entries(manifest.rooms)) {
      const shown = Object.entries(data.assets).filter(
        ([, a]) => a.state === 'both' || a.state === view.state,
      );
      content.append(
        el(
          'h2',
          {},
          `${room} — ${view.state === 'before' ? 'до' : 'после'} `,
          el('small', {}, `${shown.length} ассетов`),
        ),
      );
      for (const layer of LAYERS) {
        const inLayer = shown
          .filter(([, a]) => a.layer === layer)
          .sort(([, a], [, b]) => a.order - b.order || a.sortKey - b.sortKey);
        if (!inLayer.length) continue;
        content.append(el('h2', {}, layer, ' ', el('small', {}, String(inLayer.length))));
        const cards = el('div', { className: 'cards' });
        for (const [id, asset] of inLayer) cards.append(card(room, id, asset));
        content.append(cards);
      }
    }
    content.append(
      weightTable('Игровые атласы', manifest.atlases),
      weightTable('Атлас галереи (все ассеты × все палитры)', manifest.gallery ?? []),
    );
  };

  const card = (room: string, id: string, asset: ArtAsset): HTMLElement => {
    const palette = paletteFor(manifest, asset, view.palette);
    const name = frameName(room, id, palette);
    const frame: GalleryFrame | undefined = frames.get(name);
    const canvas = el('canvas');
    drawAsset(canvas, asset, frame, manifest.textureScale, view);
    const info = frame
      ? `${name} · ${frame.sourceW}×${frame.sourceH} (${frame.w}×${frame.h} в атласе ${frame.atlas}/${frame.page})`
      : `${name} — НЕТ КАДРА`;
    const notes = [
      asset.zone ? `зона ${asset.zone}` : 'вне зон',
      asset.interaction?.type,
      asset.animation?.type,
    ]
      .filter(Boolean)
      .join(' · ');
    return el(
      'div',
      { className: frame ? 'card' : 'card missing' },
      el('div', { className: 'scroll' }, canvas),
      el('div', { className: 'name' }, id),
      el('div', { className: 'info' }, notes),
      el('div', { className: 'info' }, info),
    );
  };

  const bar = el(
    'div',
    { className: 'bar' },
    segmented(
      'Палитра',
      manifest.palettes.map((p) => ({ value: p.id, text: p.name })),
      () => view.palette,
      (v) => ((view.palette = v), render()),
    ),
    segmented(
      'Состояние',
      [
        { value: 'after', text: 'После' },
        { value: 'before', text: 'До' },
      ],
      () => view.state,
      (v) => ((view.state = v), render()),
    ),
    segmented(
      'Фон',
      [
        { value: 'light', text: 'Светлый' },
        { value: 'dark', text: 'Тёмный' },
      ],
      () => (view.dark ? 'dark' : 'light'),
      (v) => ((view.dark = v === 'dark'), render()),
    ),
    segmented(
      'Масштаб',
      [
        { value: '1', text: '1×' },
        { value: '2', text: '2×' },
      ],
      () => String(view.scale) as '1' | '2',
      (v) => ((view.scale = v === '2' ? 2 : 1), render()),
    ),
    segmented(
      'Сетка',
      [
        { value: 'on', text: 'Да' },
        { value: 'off', text: 'Нет' },
      ],
      () => (view.grid ? 'on' : 'off'),
      (v) => ((view.grid = v === 'on'), render()),
    ),
  );

  app.replaceChildren(bar, content);
  render();
}

main().catch((error: unknown) => {
  app.replaceChildren(
    el('div', { className: 'error' }, String(error instanceof Error ? error.message : error)),
  );
});
