import { describe, expect, it } from 'vitest';
import { EVENT_NAME, PLATFORM_MESSAGE } from '@playgama/bridge/constants';
import {
  BRIDGE_EVENT,
  BRIDGE_MESSAGE_GAME_READY,
} from '../../src/infrastructure/bridge/bridge-like';

// The adapters spell Bridge's event names themselves (they do not import the package); this keeps
// those strings in step with the installed version, so an update that renames one fails here.
describe('the Bridge strings the adapters use', () => {
  it('are the ones of the installed package', () => {
    expect(BRIDGE_EVENT.pauseState).toBe(EVENT_NAME.PAUSE_STATE_CHANGED);
    expect(BRIDGE_EVENT.audioState).toBe(EVENT_NAME.AUDIO_STATE_CHANGED);
    expect(BRIDGE_EVENT.interstitialState).toBe(EVENT_NAME.INTERSTITIAL_STATE_CHANGED);
    expect(BRIDGE_EVENT.rewardedState).toBe(EVENT_NAME.REWARDED_STATE_CHANGED);
    expect(BRIDGE_MESSAGE_GAME_READY).toBe(PLATFORM_MESSAGE.GAME_READY);
  });
});
