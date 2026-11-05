import type { GameSession } from '../application/game-session';

/**
 * The page goes to the background (app switch, lock screen, closing the tab): the progress of the
 * cleaning, which the autosave skips, is written now, because a hidden page may never come back.
 * Phaser itself stops the loop and the audio on blur and resumes them on return.
 */
export function bindPageLifecycle(session: GameSession): () => void {
  const onHide = (): void => {
    if (document.visibilityState === 'hidden') session.saveNow();
  };
  const onPageHide = (): void => session.saveNow();
  document.addEventListener('visibilitychange', onHide);
  window.addEventListener('pagehide', onPageHide);
  return () => {
    document.removeEventListener('visibilitychange', onHide);
    window.removeEventListener('pagehide', onPageHide);
  };
}

/** Resolves at once when the page is in view, otherwise when it comes back into view. */
export function whenPageVisible(): Promise<void> {
  if (document.visibilityState !== 'hidden') return Promise.resolve();
  return new Promise((resolve) => {
    const onChange = (): void => {
      if (document.visibilityState === 'hidden') return;
      document.removeEventListener('visibilitychange', onChange);
      resolve();
    };
    document.addEventListener('visibilitychange', onChange);
  });
}

/** Tells whether the page is hidden now and on every change of its visibility. */
export function watchPageHidden(listener: (hidden: boolean) => void): () => void {
  const onChange = (): void => listener(document.visibilityState === 'hidden');
  onChange();
  document.addEventListener('visibilitychange', onChange);
  return () => document.removeEventListener('visibilitychange', onChange);
}
