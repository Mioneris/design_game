// Init script of the release audit (R5): runs in the page before any of its own scripts. It counts
// what the platform forbids (Web Storage, IndexedDB, cookies), notes the first frame and the splash,
// taps the sound on its way to the speakers, and finds the Phaser game of the shipped build (which
// has no handle of its own). Nothing here changes what the game does.
(() => {
  const audit = (window.__audit = window.__audit || {});
  const t0 = performance.now();
  audit.forbidden = [];
  audit.firstDrawAt = null;
  audit.splashGoneAt = null;
  audit.game = null;

  // --- 1. Browser storage: every call is recorded with the first line of its stack ---
  const where = () => {
    const stack = new Error().stack?.split('\n').slice(3) ?? [];
    return (stack.find((line) => /https?:/.test(line)) ?? stack[0] ?? '').trim();
  };
  const note = (what) => audit.forbidden.push({ what, at: where() });
  for (const name of ['getItem', 'setItem', 'removeItem', 'clear', 'key']) {
    const original = Storage.prototype[name];
    Storage.prototype[name] = function (...args) {
      const kind = this === window.sessionStorage ? 'sessionStorage' : 'localStorage';
      note(`${kind}.${name}(${args.length ? JSON.stringify(args[0]) : ''})`);
      return original.apply(this, args);
    };
  }
  if (window.indexedDB) {
    const factory = Object.getPrototypeOf(window.indexedDB);
    for (const name of ['open', 'deleteDatabase', 'databases']) {
      const original = factory[name];
      if (typeof original !== 'function') continue;
      factory[name] = function (...args) {
        note(`indexedDB.${name}(${args.length ? JSON.stringify(args[0]) : ''})`);
        return original.apply(this, args);
      };
    }
  }
  const cookie = Object.getOwnPropertyDescriptor(Document.prototype, 'cookie');
  Object.defineProperty(Document.prototype, 'cookie', {
    configurable: true,
    get() {
      note('document.cookie (read)');
      return cookie.get.call(this);
    },
    set(value) {
      note('document.cookie (write)');
      cookie.set.call(this, value);
    },
  });

  // --- 2. The first frame drawn by WebGL, and the page's splash going away ---
  for (const proto of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
    if (!proto) continue;
    for (const name of ['drawElements', 'drawArrays']) {
      const original = proto.prototype[name];
      proto.prototype[name] = function (...args) {
        if (audit.firstDrawAt === null) audit.firstDrawAt = performance.now() - t0;
        return original.apply(this, args);
      };
    }
  }
  const watchSplash = () => {
    const splash = document.getElementById('splash');
    if (!splash) return;
    new MutationObserver((_, observer) => {
      if (!splash.isConnected) {
        audit.splashGoneAt = performance.now() - t0;
        observer.disconnect();
      }
    }).observe(document.body, { childList: true, subtree: true });
  };
  document.addEventListener('DOMContentLoaded', watchSplash);

  /** What the page is at a moment: for `game_ready` (the mock Bridge calls it). */
  audit.snapshot = () => ({
    at: performance.now() - t0,
    firstDrawAt: audit.firstDrawAt,
    splashGoneAt: audit.splashGoneAt,
    splashShown: Boolean(document.getElementById('splash')?.isConnected),
    scenes: audit.game
      ? audit.game.scene.scenes.filter((s) => s.sys.isActive()).map((s) => s.sys.settings.key)
      : null,
  });

  // --- 3. The sound: an analyser between every audio graph and the speakers ---
  const analysers = [];
  const taps = new WeakMap();
  const connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (target, ...rest) {
    if (target instanceof AudioDestinationNode) {
      let tap = taps.get(target);
      if (!tap) {
        tap = target.context.createAnalyser();
        tap.fftSize = 2048;
        connect.call(tap, target);
        taps.set(target, tap);
        analysers.push(tap);
      }
      return connect.call(this, tap, ...rest);
    }
    return connect.call(this, target, ...rest);
  };
  const buffer = new Float32Array(2048);
  /** The loudest RMS reaching the speakers right now (0: silence). */
  audit.level = () => {
    let peak = 0;
    for (const tap of analysers) {
      tap.getFloatTimeDomainData(buffer);
      let sum = 0;
      for (const v of buffer) sum += v * v;
      peak = Math.max(peak, Math.sqrt(sum / buffer.length));
    }
    return peak;
  };
  audit.audioContexts = () => analysers.map((tap) => tap.context.state);

  // --- 4. The game: Phaser.Game sets `this.config` first thing in its constructor. A setter on
  // Object.prototype sees that assignment, keeps the game and removes itself at once. ---
  Object.defineProperty(Object.prototype, 'config', {
    configurable: true,
    get() {
      return undefined;
    },
    set(value) {
      Object.defineProperty(this, 'config', {
        value,
        writable: true,
        configurable: true,
        enumerable: true,
      });
      if (value && typeof value === 'object' && 'renderType' in value && 'sceneConfig' in value) {
        audit.game = this;
        delete Object.prototype.config;
      }
    },
  });
})();
