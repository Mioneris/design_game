import { ActiveClock } from './application/active-clock';
import { FeelSettings } from './application/feel';
import { GameSession } from './application/game-session';
import { createTranslator, type Dictionaries } from './application/i18n';
import { ProgressTracker } from './application/progress-tracker';
import { ReadySignalPlatform } from './application/ready-signal-platform';
import { ResumingAds } from './application/resuming-ads';
import { RuntimeState } from './application/runtime-state';
import { SavingAds } from './application/saving-ads';
import { SoundBank } from './application/sound-bank';
import { TrackedAds } from './application/tracked-ads';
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
import { Viewport, describeViewport } from './presentation/viewport';
import { loadGameFont } from './presentation/font';
import { markLoad, onLoadStage } from './presentation/load-marks';
import { watchPageHidden, whenPageVisible } from './presentation/page-lifecycle';
import { samplePerformance } from './presentation/performance-sampler';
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
  : await (await import('./infrastructure/bridge')).createBridgeAdapters(__GAME_VERSION__);
markLoad('bridge');
const { saveStore } = adapters;
// The game learns when game_ready has gone out: the sound is loaded after it (Р6a).
const platform = new ReadySignalPlatform(adapters.platform);
const content = loadGameContent();
const feel = new FeelSettings(loadFeelDefaults());
const session = await GameSession.create({ content, store: saveStore });
// Analytics (Р6c): play time leaves out pauses, ads and a hidden page; the tracker turns the
// session's events and the scenes' reports into the events of the funnel.
const clock = new ActiveClock(() => performance.now());
const progress = new ProgressTracker(session, content, adapters.analytics, clock);
onLoadStage((stage, ms) => progress.loadStage(stage, ms));
void platform.ready.then(() => progress.loadStage('ready', performance.now()));
markLoad('session');
const runtime = new RuntimeState(platform, session.settings);
clock.set('pause', runtime.current.paused);
runtime.subscribe((state) => clock.set('pause', state.paused));
watchPageHidden((hidden) => clock.set('hidden', hidden));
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
// After every ad the game runs again with no tap, and only then hears the result (Р6a); the
// outermost layer stops the play clock for the ad and reports its place and outcome (Р6c).
const ads = new TrackedAds(
  new ResumingAds(new SilencedAds(new SavingAds(adapters.ads, saveEverything), audio), runtime, {
    whenPageVisible,
    trace: adapters.adTrace,
  }),
  {
    idle: (reason, on) => clock.set(reason, on),
    finished: (placement, result) => progress.adFinished(placement, result),
  },
);

/** The window's controller (Р8a): the mode and the canvas's pixels; the dev panel shows them. */
const viewport = new Viewport();

/** The game is built after the dev panel; the panel reads its textures through this. */
const handle: { game?: ReturnType<typeof createGame> } = {};

if (__DEV_PANEL__) {
  const { mountDevPanel } = await import('./infrastructure/dev/dev-panel');
  const dev = adapters as DevAdapters;
  mountDevPanel({
    platform: dev.platform,
    ads: dev.ads,
    adTrace: adapters.adTrace,
    analytics: dev.analytics,
    session,
    feel,
    sounds,
    audio,
    texturesMb: () => (handle.game ? textureMegabytes(handle.game.textures) : null),
    viewportInfo: () => describeViewport(viewport.current),
  });
  // Handle for poking the running game from the browser console and for scripted checks.
  Object.assign(window, {
    roomFlip: {
      session,
      runtime,
      sounds,
      audio,
      platform: dev.platform,
      ads: dev.ads,
      analytics: dev.analytics,
    },
  });
}

const game = createGame('game', {
  platform,
  ads,
  progress,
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
  viewport,
});
handle.game = game;
markLoad('game');
// One `performance_sample` per ~30 s of active play, from game_ready on (Р6c).
samplePerformance({
  game,
  activity: clock,
  ready: platform.ready,
  gameVersion: __GAME_VERSION__,
  send: (data) => adapters.analytics.track('performance_sample', data),
});
if (__DEV_PANEL__) Object.assign((window as unknown as { roomFlip: object }).roomFlip, { game });
