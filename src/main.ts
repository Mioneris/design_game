import { createTranslator, type Dictionaries } from './application/i18n';
import { RuntimeState } from './application/runtime-state';
import en from './content/i18n/en.json';
import ru from './content/i18n/ru.json';
import { DevAds } from './infrastructure/dev/dev-ads';
import { DevPlatform } from './infrastructure/dev/dev-platform';
import { LocalStorageSaveStore } from './infrastructure/local-storage-save-store';
import { createGame } from './presentation/create-game';

// Composition root: the only place that knows concrete adapters.
const dictionaries: Dictionaries = { en, ru };

const saveStore = new LocalStorageSaveStore();
const platform = new DevPlatform(saveStore);
const ads = new DevAds();
const runtime = new RuntimeState(platform, navigator.language);

if (__DEV_PANEL__) {
  const { mountDevPanel } = await import('./infrastructure/dev/dev-panel');
  mountDevPanel({ platform, ads, saveStore });
}

createGame('game', {
  platform,
  runtime,
  translate: () => createTranslator(dictionaries, runtime.current.language),
});
