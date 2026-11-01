/**
 * Times of the reloads the freeze guard has made, kept across page reloads so a reload loop can be
 * stopped. The host decides where they live (the platform storage in release, sessionStorage in dev).
 */
export interface ReloadLedger {
  read(): Promise<number[]>;
  write(times: readonly number[]): Promise<void>;
}
