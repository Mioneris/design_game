import type { AdResult } from '../ports';
import { keyOf, type TranslationKey } from './i18n';

/**
 * What the game does with the end of an ad (TZ, «Реклама»): the reward is paid only when the ad was
 * watched; a closed ad, a failure and a missing ad change nothing in the game and say so in a note.
 */
export interface AdVerdict {
  readonly rewarded: boolean;
  /** Note for the player; null when the ad was watched. */
  readonly noticeKey: TranslationKey | null;
}

const VERDICTS: Readonly<Record<AdResult, AdVerdict>> = {
  watched: { rewarded: true, noticeKey: null },
  closed: { rewarded: false, noticeKey: keyOf('ad.closed') },
  error: { rewarded: false, noticeKey: keyOf('ad.error') },
  unavailable: { rewarded: false, noticeKey: keyOf('ad.unavailable') },
};

export const verdictOf = (result: AdResult): AdVerdict => VERDICTS[result];

/**
 * Shows an ad through the port and always answers with how it ended: a port that throws or rejects
 * is an `error`, so a failing ad can never leave the game half way through an action.
 */
export async function showAd(show: () => Promise<AdResult>): Promise<AdResult> {
  try {
    return await show();
  } catch (error) {
    console.error(error);
    return 'error';
  }
}
