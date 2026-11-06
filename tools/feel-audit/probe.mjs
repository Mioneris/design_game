// Frame-level probes inside the page: the durations of tweens and timers (by the feel key they were
// built from), and the stretches of time in which a scene takes no input.

/** Page side: installs the hooks. Safe to call once per page load. */
export function installProbe() {
  if (window.__feelProbe) return;
  const game = window.roomFlip.game;
  const probe = { tweens: [], timers: [], blocks: [], frames: [], reads: [] };
  window.__feelProbe = probe;
  const now = () => performance.now();

  // Which feel key a duration came from: the keys read a moment ago.
  const scenes = game.scene.scenes;
  const feel = scenes.find((s) => s.context)?.context.feel;
  if (feel && !feel.__probed) {
    const get = feel.get.bind(feel);
    feel.get = (key) => {
      const value = get(key);
      probe.reads.push({ key, value, at: now() });
      if (probe.reads.length > 400) probe.reads.splice(0, 200);
      return value;
    };
    feel.__probed = true;
  }
  const keyFor = (value) => {
    const t = now();
    for (let i = probe.reads.length - 1; i >= 0; i--) {
      const r = probe.reads[i];
      if (t - r.at > 30) break;
      if (r.value === value) return r.key;
    }
    return null;
  };

  const proto = Object.getPrototypeOf(scenes[0].tweens);
  const add = proto.add;
  proto.add = function (config) {
    const tween = add.call(this, config);
    const d = config && typeof config.duration === 'number' ? config.duration : null;
    if (d !== null) {
      const simple = !config.repeat && !config.yoyo && !config.hold && !config.repeatDelay;
      const rec = {
        key: keyFor(d),
        cfg: d,
        simple,
        delay: config.delay ?? 0,
        scene: this.scene?.sys.settings.key,
        ease: config.ease ?? null,
        t0: null,
        t1: null,
      };
      probe.tweens.push(rec);
      tween.once('start', () => (rec.t0 = now()));
      tween.once('complete', () => (rec.t1 = now()));
    }
    return tween;
  };
  const clockProto = Object.getPrototypeOf(scenes[0].time);
  const delayedCall = clockProto.delayedCall;
  clockProto.delayedCall = function (delay, callback, args, scope) {
    const rec = {
      key: keyFor(delay),
      cfg: delay,
      t0: now(),
      t1: null,
      scene: this.scene?.sys.settings.key,
    };
    probe.timers.push(rec);
    const wrapped = function (...a) {
      rec.t1 = now();
      return callback.apply(this, a);
    };
    return delayedCall.call(this, delay, wrapped, args, scope);
  };

  // Frame times (the audit is run on a software renderer, so every number is a guide).
  let last = now();
  const frame = () => {
    const t = now();
    probe.frames.push([t, t - last]);
    if (probe.frames.length > 6000) probe.frames.splice(0, 3000);
    last = t;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  // Input blocking: the flags the scenes keep, plus a veil that takes touches.
  setInterval(() => {
    const t = now();
    for (const scene of game.scene.scenes) {
      if (!scene.sys.isActive()) continue;
      const key = scene.sys.settings.key;
      const flags = [];
      if (key === 'Room') {
        if (scene.ready === false) flags.push('ещё не готова');
        if (scene.leaving) flags.push('уход из комнаты');
        if (scene.adBusy) flags.push('идёт реклама');
        if (scene.result?.busy) flags.push('итог занят');
      }
      // Р7: the interstitial before a new order is asked for in the hub; it is the platform's ad.
      if (key === 'Hub' && scene.adBusy) flags.push('идёт реклама');
      // Р7: after «Следующий заказ» the hub is a flight: the window, then the next room (a scene
      // change the player asked for, like the first launch's).
      else if (key === 'Hub' && scene.busy && scene.arrival === 'result' && scene.nextOrder)
        flags.push('пролёт к следующему заказу');
      else if (key === 'Hub' && scene.busy)
        flags.push(scene.arrival === 'intro' ? 'пролёт первого запуска' : 'хаб занят');
      const veil = scene.veil;
      if (veil && veil.visible && veil.alpha > 0.02 && veil.input?.enabled)
        flags.push('вуаль с вводом');
      probe.blocks.push({ t, scene: key, flags: flags.join('+') });
    }
  }, 40);
}

/** Page side: what was recorded. */
export function readProbe() {
  const p = window.__feelProbe;
  return p
    ? JSON.parse(
        JSON.stringify({ tweens: p.tweens, timers: p.timers, blocks: p.blocks, frames: p.frames }),
      )
    : null;
}

/** Time of the frames longer than `limit` ms inside [a, b]: a freeze (a texture upload) is not an animation. */
function frozenMs(frames, a, b, limit) {
  let sum = 0;
  for (const [t, dt] of frames) if (t >= a && t - dt <= b && dt > limit) sum += dt - limit;
  return sum;
}

const median = (values) => {
  const v = [...values].sort((a, b) => a - b);
  return v.length ? v[Math.floor(v.length / 2)] : null;
};

/** Merges what several pages recorded into durations by key. */
export function summarize(records) {
  const byKey = new Map();
  const frames = [];
  const blocks = [];
  for (const r of records) if (r) frames.push(...r.frames.map((f) => f[1]));
  const frameMs0 = median(frames) ?? 16;
  // A freeze is a frame of a second or more (a texture upload on the software renderer), not a slow frame.
  const limit = Math.max(10 * frameMs0, 1000);
  for (const r of records) {
    if (!r) continue;
    for (const t of r.tweens) {
      if (!t.key || !t.simple || t.t0 === null || t.t1 === null) continue;
      const row = byKey.get(t.key) ?? { key: t.key, cfg: t.cfg, kind: 'tween', n: 0, measured: [] };
      row.measured.push(t.t1 - t.t0 - frozenMs(r.frames, t.t0, t.t1, limit));
      row.n++;
      byKey.set(t.key, row);
    }
    for (const t of r.timers) {
      // The tutorial's finger is started by the first frames of a room, which the software renderer holds for seconds.
      if (!t.key || t.t1 === null || t.key === 'tutorialDelayMs') continue;
      const row = byKey.get(t.key) ?? { key: t.key, cfg: t.cfg, kind: 'timer', n: 0, measured: [] };
      row.measured.push(t.t1 - t.t0 - frozenMs(r.frames, t.t0, t.t1, limit));
      row.n++;
      byKey.set(t.key, row);
    }
    // Contiguous stretches with the same non-empty flag set.
    let run = null;
    for (const b of r.blocks) {
      if (b.flags && run && run.scene === b.scene && run.flags === b.flags) run.end = b.t;
      else {
        if (run) blocks.push(run);
        run = b.flags ? { scene: b.scene, flags: b.flags, start: b.t, end: b.t } : null;
      }
    }
    if (run) blocks.push(run);
    for (const b of blocks)
      if (b.frozen === undefined && b.end !== undefined)
        b.frozen = frozenMs(r.frames, b.start, b.end, limit);
  }
  const frameMs = frameMs0;
  const rows = [...byKey.values()].map((row) => ({
    key: row.key,
    cfg: row.cfg,
    kind: row.kind,
    n: row.n,
    median: median(row.measured),
    delta: median(row.measured) / row.cfg - 1,
  }));
  return {
    rows,
    blocks: blocks.map((b) => ({ ...b, ms: Math.max(0, b.end - b.start + 40 - b.frozen) })),
    frameMs,
  };
}
