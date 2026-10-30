import { FeelSettings } from './application/feel';
import { GameSession } from './application/game-session';
import { createTranslator, type Dictionaries } from './application/i18n';
import { RuntimeState } from './application/runtime-state';
import { SoundBank } from './application/sound-bank';
import {
  loadFeelDefaults,
  loadGameContent,
  loadHubLayout,
  loadParcels,
  loadSounds,
} from './content';
import en from './content/i18n/en.json';
import ru from './content/i18n/ru.json';
import { DevAds } from './infrastructure/dev/dev-ads';
import { DevPlatform } from './infrastructure/dev/dev-platform';
import { LocalStorageSaveStore } from './infrastructure/local-storage-save-store';
import { fetchManifest } from './presentation/art-manifest';
import { AudioService } from './presentation/audio';
import { createGame } from './presentation/create-game';
import { loadGameFont } from './presentation/font';
import { textureMegabytes } from './presentation/texture-budget';
import { SilencedAds } from './presentation/silenced-ads';
import { SoundDirector } from './presentation/sound-director';

// Composition root: the only place that knows concrete adapters.
const dictionaries: Dictionaries = { en, ru };

const saveStore = new LocalStorageSaveStore();
const platform = new DevPlatform(saveStore);
const devAds = new DevAds();
const content = loadGameContent();
const feel = new FeelSettings(loadFeelDefaults());
const session = await GameSession.create({ content, store: saveStore });
const runtime = new RuntimeState(platform, navigator.language, session.settings);
// The settings panel writes to the session; the runtime state is what the scenes follow.
session.subscribe((event) => {
  if (event.type === 'SettingsChanged') runtime.applySettings(event.settings);
});
/** The page lives at the site root (vite `base: './'`); art and sound paths hang off it. */
const root = new URL('./', location.href);
const manifest = await fetchManifest(root);
await loadGameFont();

const sounds = new SoundBank(loadSounds());
const audio = new AudioService(sounds, root);
new SoundDirector(session, audio);
const ads = new SilencedAds(devAds, audio);

/** The game is built after the dev panel; the panel reads its textures through this. */
const handle: { game?: ReturnType<typeof createGame> } = {};

if (__DEV_PANEL__) {
  const { mountDevPanel } = await import('./infrastructure/dev/dev-panel');
  mountDevPanel({
    platform,
    ads: devAds,
    session,
    feel,
    sounds,
    audio,
    texturesMb: () => (handle.game ? textureMegabytes(handle.game.textures) : null),
  });
  // Handle for poking the running game from the browser console and for scripted checks.
  Object.assign(window, { roomFlip: { session, runtime, sounds, audio, platform, ads: devAds } });
}

const game = createGame('game', {
  platform,
  ads,
  runtime,
  session,
  content,
  feel,
  hubLayout: loadHubLayout(),
  parcels: loadParcels(),
  manifest,
  audio,
  root,
  translate: () => createTranslator(dictionaries, runtime.current.language),
});
handle.game = game;
if (__DEV_PANEL__) Object.assign((window as unknown as { roomFlip: object }).roomFlip, { game });
