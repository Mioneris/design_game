import type { Unsubscribe } from '../ports';

/** Every line starts with this: one filter in the console of the sandbox or the QA Tool finds them. */
export const AD_TRACE_PREFIX = '[bridge-ads]';
/** Lines kept for a late reader (the dev panel opened after the ad). */
const KEPT_LINES = 40;

type Line = (line: string) => void;

/**
 * The journal of ads (Р6a): states of each ad, the platform's pause and sound, the page's
 * visibility and focus, what the game did after, each with its time in ms since the page opened
 * and, while an ad runs, since it was asked for. It goes to `console.info` and to whoever listens
 * (the dev panel); nothing leaves the page.
 */
export class AdTrace {
  private readonly listeners = new Set<Line>();
  private readonly kept: string[] = [];
  private adFrom: number | null = null;

  constructor(
    private readonly now: () => number = () => performance.now(),
    private readonly print: Line = (line) => console.info(line),
  ) {}

  /** An ad is asked for: the following lines carry the time since this one. */
  begin(what: string): void {
    this.adFrom = this.now();
    this.write(what);
  }

  /** The ad is over for the game; the line still carries the time since its start. */
  end(what: string): void {
    this.write(what);
    this.adFrom = null;
  }

  write(what: string): void {
    const at = this.now();
    const since = this.adFrom === null ? '' : ` +${Math.round(at - this.adFrom)}`;
    const line = `${AD_TRACE_PREFIX} ${Math.round(at)} ms${since} ${what}`;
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
