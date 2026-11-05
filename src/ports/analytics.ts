/** A value of an analytics field: flat, never an object, array or free text from the player. */
export type AnalyticsValue = string | number | boolean;

/** The data of one event: a flat object (Bridge `analytics.send`, docs/PLAYABLES.md Б.7). */
export type AnalyticsData = Readonly<Record<string, AnalyticsValue>>;

/**
 * Boundary to the platform's analytics (Playgama Bridge in release, the dev journal in development).
 * `name` is a stable snake_case name; whatever changes goes into `data`. A call never throws and
 * never waits: analytics must not break or slow the game.
 */
export interface Analytics {
  track(name: string, data: AnalyticsData): void;
}
