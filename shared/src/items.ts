/**
 * What an item is for the stats: a finished item (legendary), boots, a consumable, a trinket, or a component on the
 * way to something else. Read from Data Dragon's own fields, so new items sort themselves.
 */
export type ItemKind = "legendary" | "boots" | "consumable" | "trinket" | "component";

/** The Data Dragon item fields the sorting reads. */
export interface DDragonItemFields {
  tags?: string[];
  into?: string[];
  consumed?: boolean;
  gold: { total: number; purchasable?: boolean };
}

/** Legendary items cost about 2,200 gold and more; the cheapest finished items still pass 2,000. */
const LEGENDARY_GOLD = 2000;

/**
 * Finished means expensive and not a step towards something you can buy: Manamune (which turns into Muramana by
 * itself) is finished, and so are items Riot removed from the shop since, which older games still hold.
 */
export function itemKind(id: number, item: DDragonItemFields, all: Record<string, DDragonItemFields>): ItemKind {
  const tags = item.tags ?? [];
  if (tags.includes("Trinket")) return "trinket";
  if (item.consumed || tags.includes("Consumable")) return "consumable";
  if (tags.includes("Boots")) return id === 1001 ? "component" : "boots";
  const buildsInto = (item.into ?? []).some((next) => all[next]?.gold.purchasable !== false);
  return item.gold.total >= LEGENDARY_GOLD && !buildsInto ? "legendary" : "component";
}
