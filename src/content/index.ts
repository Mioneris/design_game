import { buildContent, type RawContent } from '../application/content';
import type { GameContent } from '../domain/content';
import appearance from './appearance.json';
import clients from './clients.json';
import economy from './economy.json';
import houses from './houses.json';
import manualOrders from './orders.manual.json';
import orderTemplates from './order-templates.json';
import recipes from './recipes.json';
import rooms from './rooms.json';
import styles from './styles.json';
import variants from './variants.json';

/** All gameplay content, indexed. Texts live in i18n/*.json and are not part of this. */
export function loadGameContent(): GameContent {
  const raw: RawContent = {
    styles,
    rooms,
    recipes,
    variants,
    appearance,
    clients,
    orderTemplates,
    manualOrders,
    houses,
    economy,
  };
  return buildContent(raw);
}
