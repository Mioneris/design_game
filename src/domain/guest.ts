import { generateAppearance } from './appearance';
import type { Client, GameContent } from './content';
import { DomainError } from './errors';
import { clientId, type ClientId, type Seed, type StyleId } from './ids';
import { mainStyleOf, type Order } from './order';
import { Rng } from './rng';

/**
 * A one-off client made from a seed (T5): same seed and favorite style, same client. The look comes
 * first (its draw order is fixed), then the second style and the name from the pool.
 */
export function generateGuest(
  id: ClientId,
  seed: Seed,
  favoriteStyleId: StyleId,
  content: GameContent,
): Client {
  const rng = new Rng(seed);
  const portrait = generateAppearance(rng, favoriteStyleId, content.appearance);
  const others = [...content.styles.keys()].filter((s) => s !== favoriteStyleId);
  if (others.length === 0) throw new DomainError('INVALID_ARGUMENT', 'A guest needs two styles');
  const secondaryStyleId = rng.pick(others);
  const nameKey = rng.pick(content.appearance.nameKeys);
  return {
    id,
    nameKey,
    portrait: fitToName(portrait, nameKey, content.appearance),
    favoriteStyleId,
    secondaryStyleId,
  };
}

/**
 * The look agrees with the name: facial hair only for the names that may wear it. Applied after
 * every draw, so the seed gives the same skin, hair, outfit and other accessories as before.
 */
function fitToName(
  portrait: Client['portrait'],
  nameKey: string,
  config: GameContent['appearance'],
): Client['portrait'] {
  if (config.facialNameKeys.includes(nameKey)) return portrait;
  const facial = new Set(config.accessories.filter((a) => a.slot === 'facial').map((a) => a.id));
  return { ...portrait, accessories: portrait.accessories.filter((id) => !facial.has(id)) };
}

export const guestId = (index: number): ClientId => clientId(`guest_${index}`);

/** The client of an order: a named one from content, or the guest its `guestSeed` stands for. */
export function clientOf(order: Order, content: GameContent): Client {
  if (order.guestSeed !== null) {
    return generateGuest(order.clientId, order.guestSeed, mainStyleOf(order), content);
  }
  const client = content.clients.get(order.clientId);
  if (!client) throw new DomainError('UNKNOWN_REF', `Client ${order.clientId}`);
  return client;
}
