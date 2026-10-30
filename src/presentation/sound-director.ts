import type { GameSession } from '../application/game-session';
import { cuesFor } from '../application/sound-map';
import type { Unsubscribe } from '../ports';
import type { AudioService } from './audio';

/** Plays the sounds of the game's events (`application/sound-map.ts`), whatever scene is on screen. */
export class SoundDirector {
  private readonly unsubscribe: Unsubscribe;

  constructor(session: GameSession, audio: AudioService) {
    this.unsubscribe = session.subscribe((event) => {
      for (const cue of cuesFor(event)) {
        audio.play(cue.key, cue.detune ?? 0, cue.delayMs ?? 0);
      }
    });
  }

  destroy(): void {
    this.unsubscribe();
  }
}
