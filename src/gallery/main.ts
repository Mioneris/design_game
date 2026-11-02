import {
  fetchManifest,
  frameName,
  paletteInRoom,
  textureScaleOf,
  type ArtAsset,
  type ArtAtlas,
  type ArtManifest,
} from '../presentation/art-manifest';
import { loadGameContent, loadHubLayout, loadSounds } from '../content';
import en from '../content/i18n/en.json';
import ru from '../content/i18n/ru.json';
import { styleId, type Emotion, type StyleId } from '../domain/ids';
import { loadFrames, type GalleryFrame } from './atlas-frames';
import { clientsTab, EMOTIONS } from './clients-tab';
import { drawAsset } from './draw';
import {
  defaultHubView,
  HUB_WINDOW_CHOICES,
  hubPalettes,
  hubTab,
  type HubGalleryView,
} from './hub-tab';
import {
  PREMIUM_RECIPES,
  premiumRooms,
  premiumStyles,
  type PremiumRecipe,
} from './premium-recipes';
import { housesTab } from './houses-tab';
import { recipesTab } from './recipes-tab';
import { soundsTab, type SoundFilter } from './sounds-tab';
import './style.css';

/** STYLE §8: bottom-to-top draw order of layers. */
const LAYERS = ['slab', 'floor', 'wall', 'wall-decor', 'floor-decal', 'object', 'fx'] as const;

type Tab = 'assets' | 'recipes' | 'clients' | 'hub' | 'houses' | 'sounds';
const TABS: { value: Tab; text: string }[] = [
  { value: 'assets', text: 'Ассеты' },
  { value: 'recipes', text: 'Рецепты' },
  { value: 'clients', text: 'Клиенты' },
  { value: 'hub', text: 'Хаб' },
  { value: 'houses', text: 'Дома' },
  { value: 'sounds', text: 'Звуки' },
];

interface ViewState extends HubGalleryView {
  tab: Tab;
  /** Tab "Клиенты": favorite style of the generated clients, emotion shown, seed of the batch. */
  clientStyle: StyleId;
  emotion: Emotion;
  seed: number;
  palette: string;
  state: 'before' | 'after';
  dark: boolean;
  scale: 1 | 2;
  grid: boolean;
  /** Tab "Рецепты": `premium` shows the premium recipes of STYLE §13.8 (style, recipe A/B). */
  mode: 'standard' | 'premium';
  premiumStyle: string;
  premiumRecipe: PremiumRecipe;
  /** Standard recipes: A or B, and the default or the second form of the slots that have two (STYLE §13.9). */
  recipe: 'a' | 'b';
  forms: 1 | 2;
  /** Tab "Дома": base seed of the street. */
  housesSeed: number;
  /** Tab "Звуки": all keys, only the new ones (current phase, R2d) or only the old. */
  soundFilter: SoundFilter;
}

/** The gallery lives at /gallery/, one level below the site root. */
const ROOT = new URL('../', location.href);
const app = document.getElementById('app') as HTMLElement;

function readState(manifest: ArtManifest): ViewState {
  const q = new URLSearchParams(location.search);
  const palette = q.get('palette');
  const tab = q.get('tab');
  const emotion = q.get('emotion');
  const seed = Number(q.get('seed'));
  return {
    tab: TABS.some((t) => t.value === tab) ? (tab as Tab) : 'assets',
    clientStyle: styleId(q.get('style') ?? 'scandi'),
    emotion: EMOTIONS.includes(emotion as Emotion) ? (emotion as Emotion) : 'neutral',
    seed: Number.isInteger(seed) && seed >= 0 ? seed : 20261025,
    palette: manifest.palettes.some((p) => p.id === palette)
      ? (palette as string)
      : manifest.defaultPalette,
    state: q.get('state') === 'before' ? 'before' : 'after',
    dark: q.get('bg') === 'dark',
    scale: q.get('scale') === '2' ? 2 : 1,
    grid: q.get('grid') !== '0',
    mode: q.get('mode') === 'premium' ? 'premium' : 'standard',
    premiumStyle: q.get('ps') ?? 'scandi',
    premiumRecipe: q.get('pr') === 'pb' ? 'pb' : 'pa',
    recipe: q.get('rc') === 'b' ? 'b' : 'a',
    forms: q.get('fm') === '2' ? 2 : 1,
    soundFilter: q.get('snd') === 'new' ? 'new' : q.get('snd') === 'old' ? 'old' : 'all',
    housesSeed:
      Number.isInteger(Number(q.get('hs'))) && q.get('hs')
        ? Number(q.get('hs')) >>> 0
        : loadGameContent().economy.generator.baseSeed,
    ...readHub(q, manifest),
  };
}

/** Tab "Хаб": palette of the house, state of each window and the switches, from the URL. */
function readHub(q: URLSearchParams, manifest: ArtManifest) {
  const base = defaultHubView();
  const palette = q.get('hp');
  const windows = (q.get('hw') ?? '').split(',');
  const valid =
    windows.length === base.hubWindows.length &&
    windows.every((w) => (HUB_WINDOW_CHOICES as readonly string[]).includes(w));
  return {
    hubPalette: palette && hubPalettes(manifest).includes(palette) ? palette : base.hubPalette,
    hubWindows: valid ? windows : base.hubWindows,
    hubFlowers: q.get('hf') ? q.get('hf') === '1' : base.hubFlowers,
    hubMark: q.get('hm') ? q.get('hm') === '1' : base.hubMark,
    hubPoints: q.get('hx') === '1',
  };
}

function writeState(view: ViewState): void {
  const q = new URLSearchParams({
    tab: view.tab,
    style: view.clientStyle,
    emotion: view.emotion,
    seed: String(view.seed),
    palette: view.palette,
    state: view.state,
    bg: view.dark ? 'dark' : 'light',
    scale: String(view.scale),
    grid: view.grid ? '1' : '0',
    mode: view.mode,
    ps: view.premiumStyle,
    pr: view.premiumRecipe,
    rc: view.recipe,
    fm: String(view.forms),
    hs: String(view.housesSeed),
    snd: view.soundFilter,
    hp: view.hubPalette,
    hw: view.hubWindows.join(','),
    hf: view.hubFlowers ? '1' : '0',
    hm: view.hubMark ? '1' : '0',
    hx: view.hubPoints ? '1' : '0',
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
    button.addEventListener('click', () => onPick(value));
    group.append(button);
    return { value, button };
  });
  for (const { value, button } of buttons)
    button.setAttribute('aria-pressed', String(value === current()));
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
  const bar = el('div', { className: 'bar' });

  // The recipes and clients tabs read the frames the game really loads (filtered by style, hair
  // colours), not the gallery atlas.
  const gameContent = loadGameContent();
  const hubLayout = loadHubLayout();
  const soundBank = loadSounds();
  const names = { en: en as Record<string, string>, ru: ru as Record<string, string> };
  // The premium recipes have an atlas per palette (~85 MB of textures each): only the one on show is loaded.
  const atlasFrames = new Map<string, ReturnType<typeof loadFrames>>();
  const recipePalettes = new Set(manifest.palettes.filter((p) => p.recipe).map((p) => p.id));
  const source = async () => {
    const wanted = manifest.atlases.filter(
      (a) =>
        !a.palettes.every((p) => recipePalettes.has(p)) ||
        ((view.tab === 'assets' || (view.tab === 'recipes' && view.mode === 'premium')) &&
          a.palettes.includes(view.palette)),
    );
    const maps = await Promise.all(
      wanted.map((a) => {
        const loaded = atlasFrames.get(a.key) ?? loadFrames(ROOT, [a]);
        atlasFrames.set(a.key, loaded);
        return loaded;
      }),
    );
    return { frames: new Map(maps.flatMap((m) => [...m])) };
  };

  /**
   * Palettes the tab can show: the premium recipes are built in their four palettes only, so the
   * assets tab keeps everything else out of them and the recipes tab splits them by mode.
   */
  const palettesOfTab = () =>
    manifest.palettes.filter((p) =>
      view.tab === 'assets' ? true : (view.mode === 'premium') === p.recipe,
    );
  const premiumPalette = () => manifest.palettes.find((p) => p.id === view.palette)?.recipe;

  let renderId = 0;
  const render = async (): Promise<void> => {
    const mine = ++renderId;
    if (view.tab === 'recipes' || view.tab === 'assets') {
      const allowed = palettesOfTab();
      if (!allowed.some((p) => p.id === view.palette)) {
        view.palette = allowed[0]?.id ?? manifest.defaultPalette;
      }
    }
    const styles = premiumRooms(manifest).flatMap((room) => premiumStyles(manifest, room));
    if (styles.length && !styles.includes(view.premiumStyle)) view.premiumStyle = styles[0]!;
    writeState(view);
    document.documentElement.dataset.bg = view.dark ? 'dark' : 'light';
    bar.replaceChildren(...barGroups());
    if (view.tab === 'assets') return renderAssets(mine);
    if (view.tab === 'sounds') {
      content.replaceChildren(
        ...soundsTab(el, soundBank, ROOT, view.soundFilter, (filter) => {
          view.soundFilter = filter;
          refresh();
        }),
      );
      return;
    }
    const frameSource = await source();
    if (mine !== renderId) return; // a newer click already replaced this render
    content.replaceChildren(
      ...(view.tab === 'recipes'
        ? recipesTab(el, manifest, gameContent, frameSource, view)
        : view.tab === 'hub'
          ? hubTab(el, manifest, hubLayout, frameSource, view, refresh)
          : view.tab === 'houses'
            ? housesTab(el, manifest, gameContent, hubLayout, frameSource, view)
            : clientsTab(el, manifest, gameContent, frameSource, view, names)),
    );
  };
  const refresh = (): void => {
    render().catch(showError);
  };

  const renderAssets = async (mine: number): Promise<void> => {
    // Premium recipe parts are not in the gallery atlas: their frames come from the game atlas of the palette.
    const shownFrames = premiumPalette() ? (await source()).frames : frames;
    if (mine !== renderId) return;
    content.replaceChildren();
    for (const [room, data] of Object.entries(manifest.rooms)) {
      // A premium recipe part only has frames in the four recipe palettes, the rest has none there.
      const shown = Object.entries(data.assets).filter(
        ([, a]) =>
          (a.state === 'both' || a.state === view.state) && a.premium === !!premiumPalette(),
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
        for (const [id, asset] of inLayer) cards.append(card(room, id, asset, shownFrames));
        content.append(cards);
      }
    }
    content.append(
      weightTable('Игровые атласы', manifest.atlases),
      weightTable('Атлас галереи (все ассеты × все палитры)', manifest.gallery ?? []),
    );
  };

  const card = (
    room: string,
    id: string,
    asset: ArtAsset,
    shownFrames: ReadonlyMap<string, GalleryFrame>,
  ): HTMLElement => {
    const palette = paletteInRoom(manifest, room, asset, view.palette);
    const name = frameName(room, id, palette);
    const frame: GalleryFrame | undefined = shownFrames.get(name);
    const canvas = el('canvas');
    drawAsset(canvas, asset, frame, textureScaleOf(manifest, room), view);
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

  const barGroups = (): HTMLElement[] => {
    const pick =
      <T>(set: (value: T) => void) =>
      (value: T) => (set(value), refresh());
    const groups: HTMLElement[] = [
      segmented(
        'Вкладка',
        TABS,
        () => view.tab,
        pick((v: Tab) => (view.tab = v)),
      ),
    ];
    const scale = segmented(
      'Масштаб',
      [
        { value: '1', text: '1×' },
        { value: '2', text: '2×' },
      ],
      () => String(view.scale) as '1' | '2',
      pick((v: '1' | '2') => (view.scale = v === '2' ? 2 : 1)),
    );
    const background = segmented(
      'Фон',
      [
        { value: 'light', text: 'Светлый' },
        { value: 'dark', text: 'Тёмный' },
      ],
      () => (view.dark ? 'dark' : 'light'),
      pick((v: 'light' | 'dark') => (view.dark = v === 'dark')),
    );
    const palette = segmented(
      'Палитра',
      palettesOfTab().map((p) => ({ value: p.id, text: p.name })),
      () => view.palette,
      pick((v: string) => (view.palette = v)),
    );
    if (view.tab === 'clients') {
      groups.push(
        segmented(
          'Любят',
          [...gameContent.styles.keys()].map((id) => ({ value: id as string, text: id })),
          () => view.clientStyle as string,
          pick((v: string) => (view.clientStyle = styleId(v))),
        ),
        segmented(
          'Эмоция',
          EMOTIONS.map((e) => ({ value: e as string, text: e })),
          () => view.emotion as string,
          pick((v: string) => (view.emotion = v as Emotion)),
        ),
      );
      const reseed = el('button', { type: 'button' }, 'Новый seed');
      reseed.addEventListener('click', () => {
        view.seed = Math.floor(Math.random() * 4294967296) >>> 0;
        refresh();
      });
      groups.push(el('div', { className: 'group' }, reseed), scale, background);
      return groups;
    }
    if (view.tab === 'houses') {
      const reseed = el('button', { type: 'button' }, 'Новый seed');
      reseed.addEventListener('click', () => {
        view.housesSeed = Math.floor(Math.random() * 4294967296) >>> 0;
        refresh();
      });
      const base = el('button', { type: 'button' }, 'Seed игры');
      base.addEventListener('click', () => {
        view.housesSeed = gameContent.economy.generator.baseSeed;
        refresh();
      });
      groups.push(el('div', { className: 'group' }, reseed, base), scale, background);
      return groups;
    }
    if (view.tab === 'hub') {
      groups.push(background, scale);
      return groups;
    }
    if (view.tab === 'recipes') {
      groups.push(
        segmented(
          'Режим',
          [
            { value: 'standard', text: 'Обычные' },
            { value: 'premium', text: 'Премиум' },
          ],
          () => view.mode,
          pick((v: 'standard' | 'premium') => (view.mode = v)),
        ),
      );
      if (view.mode === 'standard') {
        groups.push(
          segmented(
            'Рецепт',
            [
              { value: 'a', text: 'A' },
              { value: 'b', text: 'B' },
            ],
            () => view.recipe,
            pick((v: 'a' | 'b') => (view.recipe = v)),
          ),
          segmented(
            'Форма слота',
            [
              { value: '1', text: 'основная' },
              { value: '2', text: 'вторая' },
            ],
            () => String(view.forms),
            pick((v: string) => (view.forms = v === '2' ? 2 : 1)),
          ),
        );
      }
      if (view.mode === 'premium') {
        const styles = [
          ...new Set(premiumRooms(manifest).flatMap((room) => premiumStyles(manifest, room))),
        ];
        groups.push(
          segmented(
            'Стиль',
            styles.map((value) => ({ value, text: value })),
            () => view.premiumStyle,
            pick((v: string) => (view.premiumStyle = v)),
          ),
          segmented(
            'Рецепт',
            PREMIUM_RECIPES.map((value) => ({ value, text: value.toUpperCase() })),
            () => view.premiumRecipe,
            pick((v: PremiumRecipe) => (view.premiumRecipe = v)),
          ),
        );
      }
    }
    groups.push(palette);
    if (view.tab === 'assets') {
      groups.push(
        segmented(
          'Состояние',
          [
            { value: 'after', text: 'После' },
            { value: 'before', text: 'До' },
          ],
          () => view.state,
          pick((v: 'after' | 'before') => (view.state = v)),
        ),
      );
    }
    groups.push(background, scale);
    if (view.tab === 'assets') {
      groups.push(
        segmented(
          'Сетка',
          [
            { value: 'on', text: 'Да' },
            { value: 'off', text: 'Нет' },
          ],
          () => (view.grid ? 'on' : 'off'),
          pick((v: 'on' | 'off') => (view.grid = v === 'on')),
        ),
      );
    }
    return groups;
  };

  app.replaceChildren(bar, content);
  refresh();
}

function showError(error: unknown): void {
  app.replaceChildren(
    el('div', { className: 'error' }, String(error instanceof Error ? error.message : error)),
  );
}

main().catch(showError);
