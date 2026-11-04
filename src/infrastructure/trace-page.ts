import type { AdTrace } from '../application/ad-trace';

/**
 * The page's side of the ad journal: visibility and window focus. Bridge 2.4.0 pauses the game on
 * a window `blur` and lifts that pause only on `focus` (docs: reports/R6a.md), so both are logged.
 */
export function tracePage(trace: AdTrace): void {
  document.addEventListener('visibilitychange', () =>
    trace.write(`page ${document.visibilityState}`),
  );
  window.addEventListener('blur', () => trace.write('window blur'));
  window.addEventListener('focus', () => trace.write('window focus'));
}
