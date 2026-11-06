// F4.8/F4.9: plays N orders headless with three bot strategies and prints the economy trace.
// Loads the TypeScript sources through Vite SSR, so the sim runs the exact game code. Р7: one run of
// the game (the streak and the parcel of every 3rd order count), each room with its own style, and
// the sequence of styles for 30 orders before and after a purchase.
import { createServer } from 'vite';

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? Number(args[i + 1]) : fallback;
};
const ORDERS = flag('orders', 20);
const BOT_SEED = flag('seed', 7);

const server = await createServer({
  configFile: false,
  appType: 'custom',
  logLevel: 'silent',
  server: { middlewareMode: true, hmr: false, ws: false },
  optimizeDeps: { noDiscovery: true },
});

try {
  const { loadGameContent } = await server.ssrLoadModule('/src/content/index.ts');
  const { GameSession } = await server.ssrLoadModule('/src/application/game-session.ts');
  const { Rng } = await server.ssrLoadModule('/src/domain/rng.ts');
  const { positionsToBuy } = await server.ssrLoadModule('/src/application/goal.ts');
  const content = loadGameContent();

  const memoryStore = () => {
    let raw = null;
    return {
      load: async () => raw,
      save: async (value) => void (raw = value),
      clear: async () => void (raw = null),
    };
  };

  // A bot decides which selectable standard variant to put in a zone.
  const bots = {
    // Always aims at the client's style; falls back to what it owns when the trial is spent.
    perfect: ({ wish, options }) => options.find((v) => v.styleId === wish) ?? options[0],
    // Picks anything it is allowed to pick.
    random: ({ rng, options }) => rng.pick(options),
    // Never reads the wish: always takes scandi.
    stubborn: ({ options }) => options.find((v) => v.styleId === 'scandi') ?? options[0],
    // F11a: like "random", but watches the rewarded ad in the first PREMIUM_ZONES zones of a room.
    premium: ({ rng, options }) => rng.pick(options),
  };
  /** The bots that take the premium look instead of a tray card (TZ, «Премиум в стиле клиента»). */
  const WITH_PREMIUM = new Set(['premium']);
  const PREMIUM_ZONES = 2;
  /** Coins must have a goal (something left in the catalog) up to this order (F11d). */
  const IDLE_FROM = 15;
  /** Pace rule (TZ «Баланс»), counted in rooms: the first style after 3-5 rooms, the second after 8-13. */
  const PACE = [
    [3, 5],
    [8, 13],
  ];

  const pad = (value, width) => String(value).padEnd(width);
  const lines = [];
  /** What makes the run fail (exit code 1): the checks of the slice, F8a. */
  const problems = [];
  const out = (line = '') => lines.push(line);
  const warnings = [];

  for (const [name, choose] of Object.entries(bots)) {
    const game = await GameSession.create({ content, store: memoryStore() });
    const rng = new Rng(BOT_SEED);
    const events = [];
    game.subscribe((e) => events.push(e));
    const stats = {
      stars: [0, 0, 0, 0],
      payout: 0,
      bought: [],
      themes: [],
      exhaustedAt: null,
      paceRooms: [],
      rooms: 0,
      trials: 0,
      houses: 0,
      interstitials: 0,
      streakBonus: 0,
      gifts: [],
      unwinnable: 0,
      manualOutOfOrder: 0,
      rows: [],
    };

    for (let n = 1; n <= ORDERS; n++) {
      // Р7: asked when the next order is started (not before the first); Bridge decides (S7).
      if (game.interstitialDue) stats.interstitials++;
      const order = game.startOrder();
      if (!order) {
        out(`  (street finished after ${n - 1} orders)`);
        break;
      }
      events.length = 0;
      const session = game.activeOrder;
      const preset = new Set(session.presetZones);
      for (const room of session.rooms) {
        for (const task of room.tasks) game.reportCleaning(room.slotId, task.id, 1);
        const zones = room.roomType.zones.filter((z) => !preset.has(z.id));
        for (const [zoneIndex, zone] of zones.entries()) {
          const options = [...content.variants.values()].filter(
            (v) =>
              v.roomTypeId === room.roomType.id &&
              v.zoneId === zone.id &&
              v.tier === 'standard' &&
              session.isSelectable(v, game.catalog),
          );
          if (WITH_PREMIUM.has(name) && zoneIndex < PREMIUM_ZONES) {
            // One ad, one gift of three looks: the bot takes the first, every look scores the same 1.25.
            const gift = game.openGift(room.slotId, zone.id);
            game.chooseGift(room.slotId, zone.id, gift.options[0]);
            continue;
          }
          const variant = choose({ wish: session.wishStyleOf(room.slotId), options, rng });
          game.selectVariant(room.slotId, variant.id);
        }
        // A room that is not the last is closed with "Done" before the next one opens.
        if (!session.isOnLastRoom) game.finishRoom();
      }
      // F8a: the hand-written orders of the slice come first, in the order of orders.manual.json.
      const manual = content.manualOrders[n - 1];
      if (manual && order.id !== manual.id) stats.manualOutOfOrder++;
      // F4.9: an order is winnable when the style of each room is open or carries the trial.
      const winnable = order.rooms.every(
        (r) => game.catalog.isStyleUnlocked(r.wishStyleId) || r.wishStyleId === order.trialStyleId,
      );
      const result = game.finishOrder();
      stats.rooms += session.rooms.length;
      const trial = order.trialStyleId !== null;
      if (!winnable) stats.unwinnable++;
      stats.streakBonus += result.streakBonus;
      const gift = game.takeSessionGift();
      if (gift) stats.gifts.push(gift.kind === 'coins' ? `+${gift.amount}@#${n}` : `variant@#${n}`);
      const opened = events.filter((e) => e.type === 'HouseOpened').length;
      stats.stars[result.stars]++;
      stats.payout += result.payout;
      stats.trials += trial ? 1 : 0;
      stats.houses += opened;
      // Policy shared by all bots: buy a closed style once its trial is spent and the wallet allows.
      // The offer event fires once, so the bot keeps buying later too, like a player would.
      for (const id of content.styles.keys()) {
        const closed = !game.catalog.isStyleUnlocked(id);
        if (
          closed &&
          !game.catalog.isTrialAvailable(id) &&
          game.balance >= game.catalog.stylePrice(id)
        ) {
          game.purchaseStyle(id);
          stats.bought.push(`${id}@#${n} (room ${stats.rooms})`);
          stats.paceRooms.push(stats.rooms);
        }
      }
      // F11d: once every style is bought the coins go to the world themes, the cheapest first. Styles
      // keep their place: a theme must not delay the style (the pace rule above is about styles).
      const stylesLeft = [...content.styles.keys()].some((id) => !game.catalog.isStyleUnlocked(id));
      if (!stylesLeft) {
        for (;;) {
          const [theme] = positionsToBuy(game.catalog, content)
            .filter((p) => p.kind === 'theme')
            .sort((a, b) => a.price - b.price);
          if (!theme || theme.price > game.balance) break;
          game.purchaseTheme(theme.id);
          stats.themes.push(`${theme.id}@#${n}`);
        }
      }
      // The catalog is exhausted when nothing is left to buy: from then on the coins have no goal.
      if (stats.exhaustedAt === null && positionsToBuy(game.catalog, content).length === 0) {
        stats.exhaustedAt = n;
      }
      stats.rows.push(
        `  ${pad(n, 3)}${pad(order.id, 15)}${pad(order.clientId, 10)}${pad(order.rooms.map((r) => r.wishStyleId).join('+'), 13)}` +
          `${pad(trial ? 'trial' : '-', 6)}${pad(`${result.matched}/${result.total}`, 6)}${pad(result.partial, 5)}` +
          `${pad('★'.repeat(result.stars) || '0', 5)}${pad(`+${result.payout}`, 6)}` +
          `${pad(game.balance, 7)}${opened ? 'house opened' : ''}`,
      );
    }

    out(`## Bot "${name}" — ${ORDERS} orders, bot seed ${BOT_SEED}`);
    out('  #  order          client    wish         trial fav   2nd  stars pay   coins');
    lines.push(...stats.rows);
    const played = stats.stars.reduce((a, b) => a + b, 0);
    out(
      `  stars 0/1/2/3: ${stats.stars.join('/')} | avg payout ${(stats.payout / played).toFixed(1)}` +
        ` | coins now ${game.balance} | trials ${stats.trials} | houses opened ${stats.houses}` +
        ` | interstitials asked ${stats.interstitials}/${played}` +
        ` | streak bonus ${stats.streakBonus} | parcels: ${stats.gifts.join(', ') || 'none'}` +
        ` | unwinnable orders ${stats.unwinnable} | manual out of order ${stats.manualOutOfOrder} | bought: ${stats.bought.join(', ') || 'none'}` +
        ` | themes: ${stats.themes.join(', ') || 'none'} | catalog exhausted: ${stats.exhaustedAt === null ? 'no' : `order ${stats.exhaustedAt}`}`,
    );
    // F11d: coins must not lie without a goal before order 15 (TZ, «Тема мира и полоска цели»).
    if (stats.exhaustedAt !== null && stats.exhaustedAt < IDLE_FROM) {
      warnings.push(
        `bot "${name}": the catalog is bought out at order ${stats.exhaustedAt}, coins have no goal before order ${IDLE_FROM}`,
      );
    }
    // Outside the pace range is a question for the HQ, not a failure: prices are not tuned here.
    PACE.forEach(([min, max], i) => {
      const at = stats.paceRooms[i];
      if (at === undefined || at < min || at > max) {
        warnings.push(
          `bot "${name}": style #${i + 1} bought at room ${at ?? 'never'}, rule ${min}-${max}`,
        );
      }
    });
    if (stats.unwinnable > 0) problems.push(`bot "${name}": ${stats.unwinnable} unwinnable orders`);
    if (stats.manualOutOfOrder > 0) {
      problems.push(`bot "${name}": ${stats.manualOutOfOrder} manual orders came out of order`);
    }
    out();
  }
  // Р7: the sequence of the main styles for 30 orders, without buying and right after a purchase.
  out('## Styles of 30 generated orders (Р7), bot "perfect"');
  for (const buys of [false, true]) {
    const game = await GameSession.create({ content, store: memoryStore() });
    const seq = [];
    let boughtAt = null;
    for (let n = 1; seq.length < 30 && n <= 200; n++) {
      const order = game.startOrder();
      if (!order) break;
      const session = game.activeOrder;
      const preset = new Set(session.presetZones);
      for (const room of session.rooms) {
        for (const task of room.tasks) game.reportCleaning(room.slotId, task.id, 1);
        for (const zone of room.roomType.zones.filter((z) => !preset.has(z.id))) {
          const wish = session.wishStyleOf(room.slotId);
          const options = [...content.variants.values()].filter(
            (v) =>
              v.roomTypeId === room.roomType.id &&
              v.zoneId === zone.id &&
              v.tier === 'standard' &&
              session.isSelectable(v, game.catalog),
          );
          const variant = options.find((v) => v.styleId === wish) ?? options[0];
          game.selectVariant(room.slotId, variant.id);
        }
        if (!session.isOnLastRoom) game.finishRoom();
      }
      game.finishOrder();
      // The manual orders spend the trials of loft and boho; then loft is bought (or not).
      if (n < content.manualOrders.length) continue;
      if (n === content.manualOrders.length) {
        if (buys) {
          game.grantCoins(game.catalog.stylePrice('loft'));
          game.purchaseStyle('loft');
          boughtAt = n;
        }
        continue;
      }
      seq.push(order.rooms.map((r) => r.wishStyleId).join('+'));
    }
    out(
      buys
        ? `  after loft is bought (after order ${boughtAt}): ${seq.join(' ')}`
        : `  no purchase (after the manual orders): ${seq.join(' ')}`,
    );
  }
  out();
  console.log(lines.join('\n'));
  if (warnings.length > 0) {
    console.log(`PACE / GOAL:\n${warnings.map((w) => `  - ${w}`).join('\n')}`);
  }
  if (problems.length > 0) {
    console.error(`sim FAILED:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
    process.exitCode = 1;
  }
} finally {
  await server.close();
}
