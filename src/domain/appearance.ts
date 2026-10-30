import type { StyleId } from './ids';
import type { Rng } from './rng';

/**
 * What a client looks like (STYLE §12): parts by name as in content (`skin_1`; the art file is
 * `skin-1`), a hair colour token and at most one accessory per slot.
 */
export interface Appearance {
  readonly skin: string;
  readonly hair: string;
  /** `hair1`…`hair6`: the colour of the hair and of the beard or moustache. */
  readonly hairColor: string;
  readonly outfit: string;
  /** Accessory ids, in slot order of the config; no slot appears twice. */
  readonly accessories: readonly string[];
}

export interface Accessory {
  readonly id: string;
  readonly slot: string;
  /** Styles whose lovers see this accessory more often (a soft hint of taste). */
  readonly ownBy: readonly StyleId[];
}

/** Generator settings (content/appearance.json). The two chances are TODO(gate) hypotheses. */
export interface AppearanceConfig {
  /** Chance that a slot is filled at all. */
  readonly slotChance: number;
  /** Chance that a filled slot takes one of the client's style accessories, where there are any. */
  readonly ownShare: number;
  readonly skins: readonly string[];
  readonly hairs: readonly string[];
  readonly hairColors: readonly string[];
  readonly outfits: readonly string[];
  /** Accessory slots in the order the generator rolls them. Changing it changes every seed. */
  readonly slots: readonly string[];
  readonly accessories: readonly Accessory[];
  /** i18n keys of the names given to generated clients. */
  readonly nameKeys: readonly string[];
  /**
   * The names that may wear a moustache, a beard or a goatee (slot `facial`); a guest with any
   * other name has that slot empty (Ильяс 30.10.2026: «Вера» with a beard).
   */
  readonly facialNameKeys: readonly string[];
}

/**
 * A client's look from the seed (T5). The order of draws is a contract (STYLE §12): skin, hair,
 * hair colour, outfit; then, for each slot in `config.slots`, "is the slot filled", "own or other"
 * and the pick. The "own or other" roll is spent on every filled slot, also where the style has
 * no accessory of its own (the pick is then among all), so the number of draws does not depend
 * on which accessories the content lists.
 */
export function generateAppearance(
  rng: Rng,
  favoriteStyleId: StyleId,
  config: AppearanceConfig,
): Appearance {
  const skin = rng.pick(config.skins);
  const hair = rng.pick(config.hairs);
  const hairColor = rng.pick(config.hairColors);
  const outfit = rng.pick(config.outfits);
  const accessories: string[] = [];
  for (const slot of config.slots) {
    if (!rng.chance(config.slotChance)) continue;
    const wantsOwn = rng.chance(config.ownShare);
    const inSlot = config.accessories.filter((a) => a.slot === slot);
    const own = inSlot.filter((a) => a.ownBy.includes(favoriteStyleId));
    const other = inSlot.filter((a) => !a.ownBy.includes(favoriteStyleId));
    const pool = own.length === 0 ? inSlot : wantsOwn ? own : other.length > 0 ? other : own;
    accessories.push(rng.pick(pool).id);
  }
  return { skin, hair, hairColor, outfit, accessories };
}
