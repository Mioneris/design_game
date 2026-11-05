/**
 * Marks of the stages of the start (Р6a): `performance.mark('rf:<stage>')`. They cost nothing,
 * leave the page never, and let `npm run load-audit` tell where the time to `game_ready` goes.
 * Some of them are also stages of the `load_stage` analytics event (Р6c): a listener hears those,
 * with their time since the navigation began.
 */
export type LoadMarkStage = 'session' | 'atlases' | 'hub_or_flyin_started';

/** Mark -> analytics stage. The first scene of the game is the hub (or its flight) or the room. */
const ANALYTICS_STAGE: Readonly<Record<string, LoadMarkStage>> = {
  session: 'session',
  'preload-done': 'atlases',
  hub: 'hub_or_flyin_started',
  'room-create': 'hub_or_flyin_started',
};

type StageListener = (stage: LoadMarkStage, ms: number) => void;
let stageListener: StageListener | null = null;

/** The analytics hear the stages from here on (the first of each stage is what counts). */
export function onLoadStage(listener: StageListener): void {
  stageListener = listener;
}

export function markLoad(stage: string): void {
  try {
    performance.mark(`rf:${stage}`);
  } catch {
    /* a browser without User Timing loses only the measure */
  }
  const analytics = ANALYTICS_STAGE[stage];
  if (analytics && stageListener) stageListener(analytics, performance.now());
}
