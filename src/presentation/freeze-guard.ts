import Phaser from 'phaser';
import type { ReloadLedger } from '../ports';
import { BROKEN_FRAMES, claimReload, MAX_RELOADS, reportFrameError } from './freeze-rules';

/**
 * Freeze guard (30.10.2026, Ильяс: «игра зависает, звук тапа есть, ничего не происходит»).
 *
 * Phaser asks for the next frame only after the current one has run (`RequestAnimationFrame.step`):
 * one uncaught error in an update or a render stops the loop for good, while touches are still
 * handled straight from the DOM — the tap is heard, the picture never moves. Two guards:
 * - every frame runs inside try/catch, so one broken frame is logged and the next one comes;
 * - errors on many frames in a row, or a lost WebGL context (the browser took the video memory),
 *   mean the game cannot go on: the progress is saved and the page reloaded, at most twice a minute.
 * The last errors are kept (dev: shown in a red line over the game) so a freeze can be reported.
 *
 * Release builds write nothing to the browser's own storage (platform rule 3.2.1, R7): the reload
 * history goes through the `ReloadLedger` port (the platform storage), the error list stays in memory.
 */

/** A lost context waits this long to come back before the page is reloaded. */
const CONTEXT_WAIT_MS = 1500;
const ERRORS_KEY = 'roomflip.errors';
const KEEP_ERRORS = 10;
/** The errors of this page, always; dev and preview keep them in localStorage as well. */
let errors: GuardRecord[] = [];

export interface GuardDeps {
  /** Writes the game now (the autosave may be behind); the reload waits for it. */
  readonly save: () => void | Promise<void>;
  /** Where the times of the reloads are kept across the reloads themselves. */
  readonly reloads: ReloadLedger;
  /** Dev and preview: show the error over the game. */
  readonly showErrors: boolean;
}

export interface GuardRecord {
  readonly at: string;
  readonly kind: 'frame' | 'context';
  readonly message: string;
}

export function guardGame(game: Phaser.Game, deps: GuardDeps): void {
  const banner = deps.showErrors ? makeBanner() : null;
  let failedInRow = 0;
  let gaveUp = false;
  let restarting = false;

  const record = (kind: GuardRecord['kind'], message: string): void => {
    const entry: GuardRecord = { at: new Date().toISOString(), kind, message };
    console.error(`[freeze-guard] ${kind}: ${message}`);
    keepErrors([...readErrors(), entry].slice(-KEEP_ERRORS));
    if (banner) {
      banner.textContent = `${kind === 'context' ? 'WebGL context lost' : 'Error'}: ${message}`;
      banner.style.display = 'block';
    }
  };

  const restart = async (why: string): Promise<void> => {
    if (gaveUp || restarting) return;
    restarting = true;
    const claim = await claimReload(deps.reloads, Date.now());
    if (claim !== 'granted') {
      gaveUp = true;
      record(
        'frame',
        claim === 'limit'
          ? `${why}; not reloading again (${MAX_RELOADS} reloads in a minute)`
          : `${why}; not reloading, the reload history cannot be written`,
      );
      return;
    }
    try {
      await deps.save();
    } catch (error) {
      console.error('[freeze-guard] save before reload failed', error);
    }
    window.location.reload();
  };

  // 1) Every frame inside try/catch. `Game.boot` binds `this.step` when the textures are ready,
  //    after this constructor-time patch, so the wrapped step is the one the loop runs.
  const step = game.step.bind(game);
  game.step = (time: number, delta: number): void => {
    try {
      step(time, delta);
      failedInRow = 0;
    } catch (error) {
      failedInRow++;
      reportFrameError();
      if (failedInRow === 1) record('frame', describe(error));
      if (failedInRow >= BROKEN_FRAMES) void restart(`${BROKEN_FRAMES} broken frames in a row`);
    }
  };

  // 2) The browser took the GPU away (low memory, many tabs): wait a moment, then reload with the save.
  game.events.once(Phaser.Core.Events.READY, () => {
    const canvas = game.canvas;
    let timer: number | null = null;
    canvas.addEventListener('webglcontextlost', () => {
      record('context', 'the browser dropped the WebGL context');
      timer ??= window.setTimeout(() => void restart('WebGL context lost'), CONTEXT_WAIT_MS);
    });
    canvas.addEventListener('webglcontextrestored', () => {
      // Textures do not survive a lost context: a reload is still the clean way back.
      record('context', 'context restored, reloading to rebuild the textures');
      void restart('WebGL context restored');
    });
  });
}

/** The errors kept by the guard (last first is at the end); for the dev panel and reports. */
export function readErrors(): GuardRecord[] {
  if (__DEV_PANEL__) {
    try {
      return JSON.parse(localStorage.getItem(ERRORS_KEY) ?? '[]') as GuardRecord[];
    } catch {
      /* blocked: the list in memory is what there is */
    }
  }
  return errors;
}

/** In memory always; in dev and preview also in localStorage, to survive the guard's own reload. */
function keepErrors(list: GuardRecord[]): void {
  errors = list;
  if (__DEV_PANEL__) {
    try {
      localStorage.setItem(ERRORS_KEY, JSON.stringify(list));
    } catch {
      /* storage blocked: the console still has it */
    }
  }
}

function describe(error: unknown): string {
  if (error instanceof Error) {
    // The first line of the game's own code, not of this guard (it is on every stack).
    const where =
      error.stack
        ?.split('\n')
        .find((line) => line.includes('/src/') && !line.includes('freeze-guard')) ?? '';
    return `${error.message}${where ? ` @ ${where.trim()}` : ''}`;
  }
  return String(error);
}

function makeBanner(): HTMLDivElement {
  const banner = document.createElement('div');
  Object.assign(banner.style, {
    position: 'fixed',
    left: '0',
    right: '0',
    bottom: '0',
    zIndex: '10000',
    display: 'none',
    padding: '6px 8px',
    background: '#c0263c',
    color: '#ffffff',
    font: '12px/1.3 monospace',
    wordBreak: 'break-word',
  });
  banner.addEventListener('click', () => (banner.style.display = 'none'));
  document.body.append(banner);
  return banner;
}
