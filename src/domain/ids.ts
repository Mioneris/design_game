declare const brand: unique symbol;
type Brand<T, B extends string> = T & { readonly [brand]: B };

export type StyleId = Brand<string, 'StyleId'>;
/** A world theme (TZ, «Тема мира»): `day` is free, the others are bought. */
export type ThemeId = string;
export type ZoneId = Brand<string, 'ZoneId'>;
export type VariantId = Brand<string, 'VariantId'>;
export type PaletteId = Brand<string, 'PaletteId'>;
export type RoomTypeId = Brand<string, 'RoomTypeId'>;
export type SlotId = Brand<string, 'SlotId'>;
export type RecipeId = Brand<string, 'RecipeId'>;
/** A slot of a zone (legs, frame, pattern...), not a room slot in a house. */
export type PartSlotId = Brand<string, 'PartSlotId'>;
export type HouseId = Brand<string, 'HouseId'>;
export type ClientId = Brand<string, 'ClientId'>;
export type OrderId = Brand<string, 'OrderId'>;
export type TemplateId = Brand<string, 'TemplateId'>;

export const styleId = (raw: string): StyleId => raw as StyleId;
export const zoneId = (raw: string): ZoneId => raw as ZoneId;
export const variantId = (raw: string): VariantId => raw as VariantId;
export const paletteId = (raw: string): PaletteId => raw as PaletteId;
export const roomTypeId = (raw: string): RoomTypeId => raw as RoomTypeId;
export const slotId = (raw: string): SlotId => raw as SlotId;
export const recipeId = (raw: string): RecipeId => raw as RecipeId;
export const partSlotId = (raw: string): PartSlotId => raw as PartSlotId;
export const houseId = (raw: string): HouseId => raw as HouseId;
export const clientId = (raw: string): ClientId => raw as ClientId;
export const orderId = (raw: string): OrderId => raw as OrderId;
export const templateId = (raw: string): TemplateId => raw as TemplateId;

/** Unsigned 32-bit seed. */
export type Seed = number;
export type Coins = number;
export type Stars = 0 | 1 | 2 | 3;
export type Emotion = 'neutral' | 'happy' | 'doubtful' | 'delighted' | 'unhappy';
