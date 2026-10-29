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
