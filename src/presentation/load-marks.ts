/**
 * Marks of the stages of the start (Р6a): `performance.mark('rf:<stage>')`. They cost nothing,
 * leave the page never, and let `npm run load-audit` tell where the time to `game_ready` goes.
 */
export function markLoad(stage: string): void {
  try {
    performance.mark(`rf:${stage}`);
  } catch {
    /* a browser without User Timing loses only the measure */
  }
}
