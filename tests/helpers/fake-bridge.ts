import {
  BRIDGE_EVENT,
  type BridgeAdState,
  type BridgeLike,
} from '../../src/infrastructure/bridge/bridge-like';

type Listener = (value: never) => void;

/** A Bridge double: state is plain fields, events fire by hand, storage is a Map. */
export class FakeBridge implements BridgeLike {
  language = 'en';
  isAudioEnabled = true;
  isPaused = false;
  isInterstitialSupported = true;
  isRewardedSupported = true;
  readonly messages: string[] = [];
  readonly stored = new Map<string, unknown>();
  /** Shape of the answer of `storage.get`: a list of values or an object by key. */
  getShape: 'list' | 'object' = 'list';
  failStorage: 'get' | 'set' | 'delete' | null = null;
  readonly setCalls: [string[], unknown[]][] = [];
  getCalls = 0;
  /** What `showInterstitial` / `showRewarded` do when called; set per test. */
  onShowInterstitial: () => void = () => undefined;
  onShowRewarded: () => void = () => undefined;
  readonly shown: string[] = [];
  /** What `analytics.send` got, in order; `failAnalytics` makes it throw. */
  readonly sent: [string, Record<string, unknown> | undefined][] = [];
  failAnalytics = false;
  gameVersion: string | null = null;

  readonly platform: BridgeLike['platform'];
  readonly storage: BridgeLike['storage'];
  readonly advertisement: BridgeLike['advertisement'];
  readonly analytics: BridgeLike['analytics'];

  private readonly listeners = new Map<string, Set<Listener>>();

  constructor() {
    // Getters read the live fields of this double: a test flips a field and the adapters see it.
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const self = this;
    this.platform = {
      get language() {
        return self.language;
      },
      get isAudioEnabled() {
        return self.isAudioEnabled;
      },
      get isPaused() {
        return self.isPaused;
      },
      sendMessage: (message) => {
        self.messages.push(message);
        return Promise.resolve();
      },
      on: (event, listener) => self.add(event, listener),
      off: (event, listener) => self.remove(event, listener),
    };
    this.storage = {
      get: (keys) => {
        self.getCalls++;
        if (self.failStorage === 'get') return Promise.reject(new Error('storage down'));
        const values = keys.map((key) => self.stored.get(key) ?? null);
        return Promise.resolve(
          self.getShape === 'list'
            ? values
            : Object.fromEntries(keys.map((key, i) => [key, values[i]])),
        );
      },
      set: (keys, values) => {
        self.setCalls.push([keys, values]);
        if (self.failStorage === 'set') return Promise.reject(new Error('storage down'));
        keys.forEach((key, i) => self.stored.set(key, values[i]));
        return Promise.resolve();
      },
      delete: (keys) => {
        if (self.failStorage === 'delete') return Promise.reject(new Error('storage down'));
        keys.forEach((key) => self.stored.delete(key));
        return Promise.resolve();
      },
    };
    this.advertisement = {
      get isInterstitialSupported() {
        return self.isInterstitialSupported;
      },
      get isRewardedSupported() {
        return self.isRewardedSupported;
      },
      showInterstitial: () => {
        self.shown.push('interstitial');
        self.onShowInterstitial();
      },
      showRewarded: () => {
        self.shown.push('rewarded');
        self.onShowRewarded();
      },
      on: (event, listener) => self.add(event, listener),
      off: (event, listener) => self.remove(event, listener),
    };
    this.analytics = {
      send: (name, data) => {
        if (self.failAnalytics) throw new Error('analytics down');
        self.sent.push([name, data]);
      },
    };
  }

  emit(event: string, value: boolean | BridgeAdState): void {
    for (const listener of [...(this.listeners.get(event) ?? [])]) {
      (listener as (v: unknown) => void)(value);
    }
  }

  /** A show handler that plays these states, one per 10 ms. */
  interstitial(...states: BridgeAdState[]): () => void {
    return () => this.play(BRIDGE_EVENT.interstitialState, states);
  }

  rewarded(...states: BridgeAdState[]): () => void {
    return () => this.play(BRIDGE_EVENT.rewardedState, states);
  }

  listenerCount(event: string): number {
    return this.listeners.get(event)?.size ?? 0;
  }

  private play(event: string, states: BridgeAdState[]): void {
    states.forEach((state, i) => setTimeout(() => this.emit(event, state), (i + 1) * 10));
  }

  private add(event: string, listener: Listener): void {
    let set = this.listeners.get(event);
    if (!set) this.listeners.set(event, (set = new Set()));
    set.add(listener);
  }

  private remove(event: string, listener: Listener): void {
    this.listeners.get(event)?.delete(listener);
  }
}
