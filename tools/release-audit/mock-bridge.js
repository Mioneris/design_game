// Stand-in for playgama-bridge.js in the release audit (R5). Served instead of the real file, so the
// shipped dist runs unchanged on a Bridge the audit drives: pause, audio, language, storage, ads.
// The part of the API the game uses is `src/infrastructure/bridge/bridge-like.ts`; the event and
// state strings are the package's own (docs/PLAYABLES.md, Б.4–Б.6). Plain browser script, no imports.
(() => {
  const options = Object.assign(
    {
      language: 'en',
      isAudioEnabled: true,
      rewardedSupported: true,
      interstitialSupported: true,
      /** How long an ad is on screen, ms: long enough to measure the silence on a busy machine. */
      adMs: 5000,
      /**
       * Р6a: 'closed-first' sends `closed` and then, `lateRewardMs` later, `rewarded`, as Playgama
       * may; Bridge 2.4.0 then pauses again on `rewarded` and keeps it. `pauseLiftMs` after the
       * close the platform lifts the pause (null: never, as when the window gets no focus back).
       */
      rewardedOrder: 'rewarded-first',
      lateRewardMs: 1200,
      pauseLiftMs: 0,
    },
    window.__AUDIT_BRIDGE__ || {},
  );
  const audit = (window.__audit = window.__audit || {});
  audit.bridge = {
    messages: [],
    ads: [],
    storage: { get: 0, set: 0, delete: 0 },
    /** Р6c: every `analytics.send`, with the storage writes so far; the version the game set. */
    analytics: [],
    gameVersion: null,
    gameVersionAt: null,
  };

  const emitter = () => {
    const listeners = new Map();
    return {
      on(event, listener) {
        if (!listeners.has(event)) listeners.set(event, new Set());
        listeners.get(event).add(listener);
      },
      off(event, listener) {
        listeners.get(event)?.delete(listener);
      },
      emit(event, value) {
        for (const listener of [...(listeners.get(event) || [])]) listener(value);
      },
    };
  };

  const platformEvents = emitter();
  const adEvents = emitter();
  const state = { paused: false, audio: options.isAudioEnabled };

  const platform = {
    get language() {
      return options.language;
    },
    get isAudioEnabled() {
      return state.audio;
    },
    get isPaused() {
      return state.paused;
    },
    sendMessage(message) {
      audit.bridge.messages.push({
        message,
        at: performance.now(),
        ...(audit.snapshot ? audit.snapshot() : {}),
      });
      return Promise.resolve();
    },
    on: platformEvents.on,
    off: platformEvents.off,
  };

  // The values live in the audit (node), so they outlive a reload of the page, as on the platform.
  const store = (op, keys, values) => window.__auditStorage(op, keys, values ?? null);
  const storage = {
    async get(keys) {
      audit.bridge.storage.get++;
      const list = Array.isArray(keys) ? keys : [keys];
      const found = await store('get', list);
      return Array.isArray(keys) ? found : found[0];
    },
    async set(keys, values) {
      audit.bridge.storage.set++;
      const list = Array.isArray(keys) ? keys : [keys];
      await store('set', list, Array.isArray(keys) ? values : [values]);
    },
    async delete(keys) {
      audit.bridge.storage.delete++;
      await store('delete', Array.isArray(keys) ? keys : [keys]);
    },
  };

  const setPaused = (paused) => {
    if (state.paused === paused) return;
    state.paused = paused;
    platformEvents.emit('pause_state_changed', paused);
  };
  const setAudio = (enabled) => {
    if (state.audio === enabled) return;
    state.audio = enabled;
    platformEvents.emit('audio_state_changed', enabled);
  };

  /** An ad as the platform shows one: loading, opened (the game paused), [rewarded], closed. */
  const show = (kind) => {
    const event = kind === 'rewarded' ? 'rewarded_state_changed' : 'interstitial_state_changed';
    const record = {
      kind,
      requestedAt: performance.now(),
      openedAt: null,
      rewardedAt: null,
      closedAt: null,
      liftedAt: null,
    };
    audit.bridge.ads.push(record);
    const step = (ms, run) => setTimeout(run, ms);
    adEvents.emit(event, 'loading');
    step(100, () => {
      record.openedAt = performance.now();
      setPaused(true);
      adEvents.emit(event, 'opened');
      step(options.adMs, () => {
        const closedFirst = kind === 'rewarded' && options.rewardedOrder === 'closed-first';
        if (kind === 'rewarded' && !closedFirst) {
          record.rewardedAt = performance.now();
          adEvents.emit(event, 'rewarded');
        }
        record.closedAt = performance.now();
        adEvents.emit(event, 'closed');
        if (closedFirst) {
          step(options.lateRewardMs, () => {
            record.rewardedAt = performance.now();
            setPaused(true);
            adEvents.emit(event, 'rewarded');
          });
        }
        const lift = () => {
          record.liftedAt = performance.now();
          setPaused(false);
        };
        if (options.pauseLiftMs === null) return;
        if (options.pauseLiftMs > 0) step(options.pauseLiftMs, lift);
        else lift();
      });
    });
  };

  const advertisement = {
    get isInterstitialSupported() {
      return options.interstitialSupported;
    },
    get isRewardedSupported() {
      return options.rewardedSupported;
    },
    showInterstitial: () => show('interstitial'),
    showRewarded: () => show('rewarded'),
    on: adEvents.on,
    off: adEvents.off,
  };

  // Bridge 2.4.0 queues custom events and sends them in batches itself; the mock only keeps them.
  const analytics = {
    send(eventName, data) {
      audit.bridge.analytics.push({
        name: eventName,
        data: data === undefined ? null : JSON.parse(JSON.stringify(data)),
        at: performance.now(),
        storageSets: audit.bridge.storage.set,
      });
    },
  };

  // What the audit does from outside: the platform pausing the game, switching the sound.
  audit.control = { setPaused, setAudio, isPaused: () => state.paused };

  window.bridge = {
    isInitialized: false,
    version: 'audit-mock',
    async initialize() {
      this.isInitialized = true;
    },
    platform,
    storage,
    advertisement,
    analytics,
    set gameVersion(value) {
      audit.bridge.gameVersion = value;
      audit.bridge.gameVersionAt = performance.now();
    },
  };
})();
