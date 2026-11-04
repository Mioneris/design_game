import { FeelSettings } from './application/feel';
import { GameSession } from './application/game-session';
import { createTranslator, type Dictionaries } from './application/i18n';
import { ReadySignalPlatform } from './application/ready-signal-platform';
import { ResumingAds } from './application/resuming-ads';
import { RuntimeState } from './application/runtime-state';
import { SavingAds } from './application/saving-ads';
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
import type { Adapters } from './infrastructure/adapters';
import type { DevAdapters } from './infrastructure/dev/dev-adapters';
import { fetchManifest } from './presentation/art-manifest';
import { AudioService } from './presentation/audio';
import { createGame } from './presentation/create-game';
import { loadGameFont } from './presentation/font';
import { markLoad } from './presentation/load-marks';
import { whenPageVisible } from './presentation/page-lifecycle';
import { textureMegabytes } from './presentation/texture-budget';
import { SilencedAds } from './presentation/silenced-ads';
import { SoundDirector } from './presentation/sound-director';

// Composition root: the only place that knows concrete adapters.
markLoad('main');
const dictionaries: Dictionaries = { en, ru };

/** The page lives at the site root (vite `base: './'`); art and sound paths hang off it. */
const root = new URL('./', location.href);
// The art manifest and the font do not depend on the platform: they come in while Bridge starts
// and the save is read, not after (Р6a). A failure still stops the start where it is awaited.
const manifestLoad = fetchManifest(root);
manifestLoad.catch(() => undefined);
const fontLoad = loadGameFont();

// Release talks to Playgama Bridge, dev and preview to the Dev* stand-ins (R2). The branch is a build
// constant, so each build carries one side only; Bridge starts first, before the save is read.
const adapters: Adapters = __DEV_PANEL__
  ? (await import('./infrastructure/dev/dev-adapters')).createDevAdapters()
  : await (await import('./infrastructure/bridge')).createBridgeAdapters();
markLoad('bridge');
const { saveStore } = adapters;
// The game learns when game_ready has gone out: the sound is loaded after it (Р6a).
const platform = new ReadySignalPlatform(adapters.platform);
const content = loadGameContent();
const feel = new FeelSettings(loadFeelDefaults());
const session = await GameSession.create({ content, store: saveStore });
markLoad('session');
const runtime = new RuntimeState(platform, session.settings);
// The settings panel writes to the session; the runtime state is what the scenes follow.
session.subscribe((event) => {
  if (event.type === 'SettingsChanged') runtime.applySettings(event.settings);
});
const manifest = await manifestLoad;
markLoad('manifest');
await fontLoad;
markLoad('font');

const sounds = new SoundBank(loadSounds());
const audio = new AudioService(sounds, root);
new SoundDirector(session, audio);
// Everything the game still holds back is written: on a platform pause and around every ad.
const saveEverything = (): Promise<void> => {
  session.saveNow();
  return adapters.flushSave();
};
platform.onPause(() => void saveEverything().catch(() => undefined));
// After every ad the game runs again with no tap, and only then hears the result (Р6a).
const ads = new ResumingAds(
  new SilencedAds(new SavingAds(adapters.ads, saveEverything), audio),
  runtime,
  { whenPageVisible, trace: adapters.adTrace },
);

/** The game is built after the dev panel; the panel reads its textures through this. */
const handle: { game?: ReturnType<typeof createGame> } = {};

if (__DEV_PANEL__) {
  const { mountDevPanel } = await import('./infrastructure/dev/dev-panel');
  const dev = adapters as DevAdapters;
  mountDevPanel({
    platform: dev.platform,
    ads: dev.ads,
    adTrace: adapters.adTrace,
    session,
    feel,
    sounds,
    audio,
    texturesMb: () => (handle.game ? textureMegabytes(handle.game.textures) : null),
  });
  // Handle for poking the running game from the browser console and for scripted checks.
  Object.assign(window, {
    roomFlip: { session, runtime, sounds, audio, platform: dev.platform, ads: dev.ads },
  });
}

const game = createGame('game', {
  platform,
  ads,
  runtime,
  reloads: adapters.reloads,
  flushSave: adapters.flushSave,
  session,
  content,
  feel,
  hubLayout: loadHubLayout(),
  parcels: loadParcels(),
  manifest,
  audio,
  root,
  translate: () => createTranslator(dictionaries, runtime.current.language),
  gameReady: platform.ready,
});
handle.game = game;
markLoad('game');
if (__DEV_PANEL__) Object.assign((window as unknown as { roomFlip: object }).roomFlip, { game });
