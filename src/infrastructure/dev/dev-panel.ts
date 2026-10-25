import { SUPPORTED_LANGUAGES } from '../../application/i18n';
import type { AdResult, SaveStore } from '../../ports';
import type { DevAds } from './dev-ads';
import type { DevPlatform } from './dev-platform';

const AD_RESULTS: readonly AdResult[] = ['watched', 'closed', 'error'];
const LOG_LINES = 6;
const FPS_WINDOW_MS = 500;

const PANEL_CSS = `
#dev-panel{position:fixed;top:0;left:0;z-index:10;font:12px/1.3 monospace;color:#fff;max-width:230px}
#dev-panel button.toggle{background:#000a;color:#fff;border:0;padding:6px 8px;font:inherit}
#dev-panel .body{background:#000c;padding:6px;display:none}
#dev-panel.open .body{display:block}
#dev-panel .row{display:flex;flex-wrap:wrap;gap:4px;margin:4px 0;align-items:center}
#dev-panel .row button,#dev-panel .row select{font:inherit;padding:4px 6px}
#dev-panel .log{white-space:pre-wrap;color:#9f9;min-height:6em}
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
  readonly saveStore: SaveStore;
}

/** DOM overlay with SDK/ads/save simulation controls and an FPS counter (T17). */
export function mountDevPanel({ platform, ads, saveStore }: DevPanelDeps): void {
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

  const audioToggle = document.createElement('input');
  audioToggle.type = 'checkbox';
  audioToggle.checked = platform.isAudioEnabled();
  audioToggle.addEventListener('change', () => platform.setAudioEnabled(audioToggle.checked));
  const audioLabel = document.createElement('label');
  audioLabel.append(audioToggle, ' sound');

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

  const runAd = (kind: 'interstitial' | 'rewarded'): void => {
    writeLog(`ad ${kind}...`);
    const shown = kind === 'interstitial' ? ads.showInterstitial() : ads.showRewarded();
    shown.then(
      (result) => writeLog(`ad ${kind}: ${result}`),
      (error: unknown) => writeLog(`ad ${kind} failed: ${String(error)}`),
    );
  };

  const fpsElement = document.createElement('div');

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
    row(
      button('reset save', () => {
        saveStore.clear().then(
          () => writeLog('save cleared'),
          (error: unknown) => writeLog(`save clear failed: ${String(error)}`),
        );
      }),
    ),
    logElement,
  );
  root.append(toggle, body);
  document.body.append(root);

  let frames = 0;
  let windowStart = performance.now();
  const tick = (now: number): void => {
    frames += 1;
    if (now - windowStart >= FPS_WINDOW_MS) {
      const fps = Math.round((frames * 1000) / (now - windowStart));
      fpsElement.textContent = `FPS ${fps}`;
      toggle.textContent = `DEV ${fps}`;
      frames = 0;
      windowStart = now;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
