import { FeelSettings } from './application/feel';
import { GameSession } from './application/game-session';
import { createTranslator, type Dictionaries } from './application/i18n';
import { RuntimeState } from './application/runtime-state';
import { loadFeelDefaults, loadGameContent, loadHubLayout } from './content';
import en from './content/i18n/en.json';
import ru from './content/i18n/ru.json';
import { DevAds } from './infrastructure/dev/dev-ads';
import { DevPlatform } from './infrastructure/dev/dev-platform';
import { LocalStorageSaveStore } from './infrastructure/local-storage-save-store';
import { fetchManifest } from './presentation/art-manifest';
import { createGame } from './presentation/create-game';
import { loadGameFont } from './presentation/font';

// Composition root: the only place that knows concrete adapters.
const dictionaries: Dictionaries = { en, ru };

const saveStore = new LocalStorageSaveStore();
const platform = new DevPlatform(saveStore);
const ads = new DevAds();
const runtime = new RuntimeState(platform, navigator.language);
const content = loadGameContent();
const feel = new FeelSettings(loadFeelDefaults());
const session = await GameSession.create({ content, store: saveStore });
/** The page lives at the site root (vite `base: './'`); art paths in the manifest hang off it. */
const root = new URL('./', location.href);
const manifest = await fetchManifest(root);
await loadGameFont();

if (__DEV_PANEL__) {
  const { mountDevPanel } = await import('./infrastructure/dev/dev-panel');
  mountDevPanel({ platform, ads, session, feel });
}

createGame('game', {
  platform,
  ads,
  runtime,
  session,
  content,
  feel,
  hubLayout: loadHubLayout(),
  manifest,
  root,
  translate: () => createTranslator(dictionaries, runtime.current.language),
});
