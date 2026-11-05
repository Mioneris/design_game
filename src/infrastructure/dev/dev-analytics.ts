import type { Analytics, AnalyticsData, Unsubscribe } from '../../ports';

/** Every line starts with this: one filter in the console finds them. */
export const ANALYTICS_PREFIX = '[analytics]';
/** Lines kept for a late reader (the dev panel is opened after the events). */
const KEPT_LINES = 40;

type Line = (line: string) => void;

/**
 * Analytics of the dev and preview builds: each event goes to `console.info` and to the journal of
 * the dev panel, nothing leaves the page.
 */
export class DevAnalytics implements Analytics {
  private readonly listeners = new Set<Line>();
  private readonly kept: string[] = [];

  constructor(private readonly print: Line = (line) => console.info(line)) {}

  track(name: string, data: AnalyticsData): void {
    const line = `${ANALYTICS_PREFIX} ${name} ${JSON.stringify(data)}`;
    this.kept.push(line);
    if (this.kept.length > KEPT_LINES) this.kept.shift();
    this.print(line);
    this.listeners.forEach((listener) => listener(line));
  }

  get lines(): readonly string[] {
    return this.kept;
  }

  onLine(listener: Line): Unsubscribe {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}
