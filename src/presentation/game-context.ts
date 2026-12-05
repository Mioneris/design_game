import type { FeelSettings } from '../application/feel';
import type { HubLayout } from '../application/hub-layout';
import type { ParcelsConfig } from '../application/parcel-kind';
import type { GameSession } from '../application/game-session';
import type { ProgressTracker } from '../application/progress-tracker';
import type { GameAds } from '../application/tracked-ads';
import type { Translate } from '../application/i18n';
import type { RuntimeState } from '../application/runtime-state';
import type { GameContent } from '../domain/content';
import type { PlatformSdk, ReloadLedger } from '../ports';
import type { ArtManifest } from './art-manifest';
import type { AudioService } from './audio';
import type { Viewport } from './viewport';

/** Dependencies handed to every scene by constructor (scenes create nothing themselves). */
export interface GameContext {
  readonly platform: PlatformSdk;
  /** Ads with the place they are shown at (Р6c). */
  readonly ads: GameAds;
  /** Analytics of progress: the scenes report what only they know (Р6c). */
  readonly progress: ProgressTracker;
  readonly runtime: RuntimeState;
  /** Reload history of the freeze guard; lives wherever the host keeps its data. */
  readonly reloads: ReloadLedger;
  /** Writes the save now, past any batching of the store. */
  readonly flushSave: () => Promise<void>;
  /** Use cases and state of the game; scenes call its commands and listen to its events. */
  readonly session: GameSession;
  readonly content: GameContent;
  readonly feel: FeelSettings;
  /** Where the hub scene puts its art (content/hub.json). */
  readonly hubLayout: HubLayout;
  /** Packaging by zone and the layout of a parcel (content/parcels.json). */
  readonly parcels: ParcelsConfig;
  readonly manifest: ArtManifest;
  /** The sound of the game: one service, so the music goes on across scenes. */
  readonly audio: AudioService;
  /** Site root: art paths in the manifest are relative to it. */
  readonly root: URL;
  /** Translator for the language active right now; call again after a language change. */
  readonly translate: () => Translate;
  /** The window: the mode and the canvas's pixels (Р8a); scenes reach it through `FrameCamera`. */
  readonly viewport: Viewport;
  /** Resolves once `game_ready` has been sent: the sound is loaded after it (Р6a). */
  readonly gameReady: Promise<void>;
}
