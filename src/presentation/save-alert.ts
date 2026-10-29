import { keyOf, type Translate } from '../application/i18n';
import type { GameSession } from '../application/game-session';
import type { Note } from './note';

const HOLD_MS = 4000;

/**
 * Tells the player once that the save is broken or cannot be written: now for what the session
 * already knows (the start), and later when a write fails. Returns the unsubscribe for SHUTDOWN.
 */
export function bindSaveAlert(
  session: GameSession,
  note: Note,
  translate: () => Translate,
): () => void {
  const show = (): void => {
    const alert = session.takeSaveAlert();
    if (!alert) return;
    const t = translate();
    note.show([t(keyOf(`save.${alert}`)), t(keyOf(`save.${alert}Hint`))], HOLD_MS);
  };
  show();
  return session.subscribe((event) => {
    if (event.type === 'SaveFailed') show();
  });
}
