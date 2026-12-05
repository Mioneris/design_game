import type { AdTrace } from '../../application/ad-trace';
import { FEEL_RANGES, type FeelSettings, type NumericFeelKey } from '../../application/feel';
import type { GameSession } from '../../application/game-session';
import { SUPPORTED_LANGUAGES } from '../../application/i18n';
import type { SoundBank, SoundPlayer } from '../../application/sound-bank';
import type { AdResult } from '../../ports';
import type { DevAds } from './dev-ads';
import type { DevAnalytics } from './dev-analytics';
import { soundSection } from './dev-sound-panel';
import type { DevPlatform } from './dev-platform';

const AD_RESULTS: readonly AdResult[] = ['watched', 'closed', 'error', 'unavailable'];
const LOG_LINES = 10;
/** Lines of the analytics journal shown (Р6c); the whole event is in the console. */
const ANALYTICS_LINES = 12;
const FPS_WINDOW_MS = 500;

const PANEL_CSS = `
#dev-panel{position:fixed;top:0;left:0;z-index:10;font:12px/1.3 monospace;color:#fff;max-width:230px}
#dev-panel button.toggle{background:#000a;color:#fff;border:0;padding:6px 8px;font:inherit}
#dev-panel .body{background:#000c;padding:6px;display:none;max-height:calc(100vh - 36px);overflow-y:auto;touch-action:pan-y}
#dev-panel.open .body{display:block}
#dev-panel .row{display:flex;flex-wrap:wrap;gap:4px;margin:4px 0;align-items:center}
#dev-panel .row button,#dev-panel .row select{font:inherit;padding:4px 6px}
#dev-panel .feel{display:grid;grid-template-columns:1fr 70px 38px;gap:2px 4px;align-items:center;margin:4px 0}
#dev-panel .feel input[type=range]{width:70px}
#dev-panel select{max-width:130px}
#dev-panel .log{white-space:pre-wrap;color:#9f9;min-height:6em}
#dev-panel .log.analytics{color:#9cf;min-height:2em;word-break:break-all}
`;

function button(label: string, onClick: () => void): HTMLButtonElement {
  const element = document.createElement('button');
  element.textContent = label;
  element.addEventListener('click', onClick);
  return element;
}

function row(...children: (HTMLElement | string)[]): HTMLDivElement {
  const element = document.createElement('div');
  element.className = 'row';
  element.append(...children);
  return element;
}

export interface DevPanelDeps {
  readonly platform: DevPlatform;
  readonly ads: DevAds;
  /** The journal of ads: its lines are copied into the log of the panel. */
  readonly adTrace?: AdTrace;
  /** The analytics journal (Р6c): its events are shown in a log of their own. */
  readonly analytics?: DevAnalytics;
  readonly session: GameSession;
  readonly feel: FeelSettings;
  readonly sounds: SoundBank;
  readonly audio: SoundPlayer;
  /** Pixels held by the loaded textures, MB (an estimate); unknown until the game exists. */
  readonly texturesMb?: () => number | null;
  /** Р8a: the layout mode, the window and the canvas, one short line (from the composition root). */
  readonly viewportInfo?: () => string;
}

/** DOM overlay with SDK/ads/save simulation controls and an FPS counter (T17). */
export function mountDevPanel({
  platform,
  ads,
  adTrace,
  analytics,
  session,
  feel,
  sounds,
  audio,
  texturesMb,
  viewportInfo,
}: DevPanelDeps): void {
  const style = document.createElement('style');
  style.textContent = PANEL_CSS;
  document.head.append(style);

  const root = document.createElement('div');
  root.id = 'dev-panel';

  const toggle = document.createElement('button');
  toggle.className = 'toggle';
  toggle.textContent = 'DEV';
  toggle.addEventListener('click', () => root.classList.toggle('open'));

  const body = document.createElement('div');
  body.className = 'body';

  const logElement = document.createElement('div');
  logElement.className = 'log';
  const logLines: string[] = [];
  const writeLog = (line: string): void => {
    logLines.push(line);
    if (logLines.length > LOG_LINES) logLines.shift();
    logElement.textContent = logLines.join('\n');
  };
  platform.onLog(writeLog);
  adTrace?.onLine((line) => writeLog(line.replace(/^\[bridge-ads\] /, 'ads ')));

  // Analytics events (Р6c): `an <name> {data}`, the latest at the bottom; earlier ones are kept.
  const analyticsElement = document.createElement('div');
  analyticsElement.className = 'log analytics';
  const showAnalytics = (): void => {
    const lines = (analytics?.lines ?? []).slice(-ANALYTICS_LINES);
    analyticsElement.textContent = [
      'analytics:',
      ...lines.map((line) => line.replace(/^\[analytics\] /, 'an ')),
    ].join('\n');
  };
  showAnalytics();
  analytics?.onLine(showAnalytics);

  const audioToggle = document.createElement('input');
  audioToggle.type = 'checkbox';
  audioToggle.checked = platform.isAudioEnabled();
  audioToggle.addEventListener('change', () => platform.setAudioEnabled(audioToggle.checked));
  const audioLabel = document.createElement('label');
  audioLabel.append(audioToggle, ' sound');

  // Hides the reward buttons the next time a scene is built (the platform answers this once).
  const rewardedToggle = document.createElement('input');
  rewardedToggle.type = 'checkbox';
  rewardedToggle.checked = ads.rewardedSupported;
  rewardedToggle.addEventListener('change', () => {
    ads.rewardedSupported = rewardedToggle.checked;
  });
  const rewardedLabel = document.createElement('label');
  rewardedLabel.append(rewardedToggle, ' rewarded supported (next scene)');

  const languageSelect = document.createElement('select');
  for (const value of ['(none)', ...SUPPORTED_LANGUAGES]) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = value;
    languageSelect.append(option);
  }
  languageSelect.addEventListener('change', () =>
    platform.setLanguage(languageSelect.value === '(none)' ? null : languageSelect.value),
  );

  const resultSelect = document.createElement('select');
  for (const value of AD_RESULTS) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = value;
    resultSelect.append(option);
  }
  resultSelect.addEventListener('change', () => {
    ads.nextResult = resultSelect.value as AdResult;
  });

  const delayInput = document.createElement('input');
  delayInput.type = 'number';
  delayInput.min = '0';
  delayInput.step = '200';
  delayInput.value = String(ads.delayMs);
  delayInput.addEventListener('change', () => {
    ads.delayMs = Math.max(0, Number(delayInput.value) || 0);
  });

  const runAd = (kind: 'interstitial' | 'rewarded'): void => {
    writeLog(`ad ${kind}...`);
    const shown = kind === 'interstitial' ? ads.showInterstitial() : ads.showRewarded();
    shown.then(
      (result) => writeLog(`ad ${kind}: ${result}`),
      (error: unknown) => writeLog(`ad ${kind} failed: ${String(error)}`),
    );
  };

  const fpsElement = document.createElement('div');

  // Slider values act live; the ones that feel right are then moved into content/feel.json (rule 13).
  const sliders = document.createElement('div');
  sliders.className = 'feel';
  for (const key of Object.keys(FEEL_RANGES) as NumericFeelKey[]) {
    const range = FEEL_RANGES[key];
    const input = document.createElement('input');
    input.type = 'range';
    input.min = String(range.min);
    input.max = String(range.max);
    input.step = String(range.step);
    input.value = String(feel.get(key));
    const readout = document.createElement('span');
    readout.textContent = String(feel.get(key));
    input.addEventListener('input', () => {
      feel.set(key, Number(input.value));
      readout.textContent = String(feel.get(key));
    });
    sliders.append(range.label, input, readout);
  }
  const advanceToggle = document.createElement('input');
  advanceToggle.type = 'checkbox';
  advanceToggle.checked = feel.get('autoAdvance');
  advanceToggle.addEventListener('change', () => feel.set('autoAdvance', advanceToggle.checked));
  const advanceLabel = document.createElement('label');
  advanceLabel.append(advanceToggle, ' auto-advance');

  // Unpacking at every pick may tire (TZ, risk): these switch the parcels off to judge it (Ф11b).
  const parcelToggle = (
    key: 'parcelsInOrder' | 'parcelsInCatalog',
    text: string,
  ): HTMLLabelElement => {
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = feel.get(key);
    input.addEventListener('change', () => feel.set(key, input.checked));
    const label = document.createElement('label');
    label.append(input, text);
    return label;
  };
  const parcelOrderLabel = parcelToggle('parcelsInOrder', ' parcels in order');
  const parcelCatalogLabel = parcelToggle('parcelsInCatalog', ' parcels in catalog');

  const themeGestureToggle = document.createElement('input');
  themeGestureToggle.type = 'checkbox';
  themeGestureToggle.checked = feel.get('themeGiftGesture');
  themeGestureToggle.addEventListener('change', () =>
    feel.set('themeGiftGesture', themeGestureToggle.checked),
  );
  const themeGestureLabel = document.createElement('label');
  themeGestureLabel.append(themeGestureToggle, ' theme gift ribbon gesture');

  const highlightToggle = document.createElement('input');
  highlightToggle.type = 'checkbox';
  highlightToggle.checked = feel.get('zoneHighlight');
  highlightToggle.addEventListener('change', () =>
    feel.set('zoneHighlight', highlightToggle.checked),
  );
  const highlightLabel = document.createElement('label');
  highlightLabel.append(highlightToggle, ' zone ring');

  const unloadToggle = document.createElement('input');
  unloadToggle.type = 'checkbox';
  unloadToggle.checked = feel.get('unloadClosedRoom');
  unloadToggle.addEventListener('change', () => feel.set('unloadClosedRoom', unloadToggle.checked));
  const unloadLabel = document.createElement('label');
  unloadLabel.append(unloadToggle, ' unload closed room');

  const snapshotToggle = document.createElement('input');
  snapshotToggle.type = 'checkbox';
  snapshotToggle.checked = feel.get('snapshotPreview');
  snapshotToggle.addEventListener('change', () =>
    feel.set('snapshotPreview', snapshotToggle.checked),
  );
  const snapshotLabel = document.createElement('label');
  snapshotLabel.append(snapshotToggle, ' before snapshot');

  // A bypass of the cleaning (Ф6 made the real one): off by default, ticked it cleans a room as its order starts.
  const cleanActive = (): void => {
    const active = session.activeOrder;
    if (!active) return;
    // Only the room being played: the others of a two-room order are locked.
    const room = active.activeRoom;
    for (const task of room.tasks) {
      if (!task.done) session.reportCleaning(room.slotId, task.id, 1);
    }
  };
  const cleanToggle = document.createElement('input');
  cleanToggle.type = 'checkbox';
  cleanToggle.checked = false;
  const cleanLabel = document.createElement('label');
  cleanLabel.append(cleanToggle, ' auto-clean');
  const cleanSoon = (): void => {
    // After the scene has subscribed to the events of the new order.
    setTimeout(() => cleanToggle.checked && cleanActive(), 0);
  };
  session.subscribe(
    (event) => (event.type === 'OrderStarted' || event.type === 'RoomClosed') && cleanSoon(),
  );
  cleanSoon();
  // How often the rewarded auto-clean ad did the cleaning (this page load; a plain count to tune `autoCleanShowMs` by).
  const adCleaned = document.createElement('span');
  let adRooms = 0;
  let allRooms = 0;
  const showAdCleaned = (): void => {
    adCleaned.textContent = ` rooms cleaned by ad: ${adRooms} / ${allRooms}`;
  };
  showAdCleaned();
  session.subscribe((event) => {
    if (event.type === 'RoomAutoCleaned') adRooms += 1;
    if (event.type === 'RoomCleaned') allRooms += 1;
    showAdCleaned();
  });

  body.append(
    fpsElement,
    row(
      button('pause', () => platform.simulatePause()),
      button('resume', () => platform.simulateResume()),
      audioLabel,
    ),
    row('SDK lang', languageSelect),
    row(
      button('interstitial', () => runAd('interstitial')),
      button('rewarded', () => runAd('rewarded')),
    ),
    row('ad result', resultSelect),
    row(rewardedLabel),
    row('ad ms', delayInput),
    row(advanceLabel, highlightLabel, snapshotLabel),
    row(parcelOrderLabel, parcelCatalogLabel),
    row(themeGestureLabel),
    row(unloadLabel),
    row(cleanLabel, button('clean now', cleanActive), adCleaned),
    sliders,
    soundSection(sounds, audio),
    row(
      // The hub draws the coins once, so the page reloads after the grant (the save is written first).
      button('+500 coins', () => {
        session.grantCoins(500);
        session.flush().then(() => location.reload());
      }),
    ),
    row(
      button('+5000 coins', () => {
        session.grantCoins(5000);
        session.flush().then(() => location.reload());
      }),
    ),
    row(
      // A world theme without the purchase: for looking at its decor; the gift comes with a real purchase.
      ...session.catalogView().themes.map((theme) =>
        button(`theme ${theme.themeId}`, () => {
          session.devSetTheme(theme.themeId);
          session.flush().then(() => location.reload());
        }),
      ),
    ),
    row(
      // Every room of the open house done at once: the street shows the next house after a reload.
      button('finish house', () => {
        session.devFinishHouse();
        session.flush().then(() => location.reload());
      }),
    ),
    row(
      // The first launch is an empty save (hub: flight from the house into the room), so a wipe is it.
      button('reset to first launch', () => {
        session.reset().then(
          () => location.reload(),
          (error: unknown) => writeLog(`reset failed: ${String(error)}`),
        );
      }),
    ),
    logElement,
    analyticsElement,
  );
  root.append(toggle, body);
  document.body.append(root);

  let frames = 0;
  let windowStart = performance.now();
  const tick = (now: number): void => {
    frames += 1;
    if (now - windowStart >= FPS_WINDOW_MS) {
      const fps = Math.round((frames * 1000) / (now - windowStart));
      const tex = texturesMb?.();
      const heap = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
      fpsElement.textContent =
        `FPS ${fps}` +
        (tex == null ? '' : ` · tex ${Math.round(tex)} MB`) +
        (heap ? ` · heap ${Math.round(heap.usedJSHeapSize / 1e6)} MB` : '') +
        (viewportInfo ? ` · ${viewportInfo()}` : '');
      toggle.textContent = `DEV ${fps}`;
      frames = 0;
      windowStart = now;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
