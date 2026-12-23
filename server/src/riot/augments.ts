import type { Augment, AugmentRarity } from "@los/shared";

/** The client's list of augments, Arena's and the ARAM ones Arena borrows: names, icons and rarity. */
export interface ClientAugment {
  id: number;
  nameTRA: string;
  augmentSmallIconPath: string;
  rarity: string;
}

/** CommunityDragon's Arena data: what each augment does, with the numbers its text leaves blank, by level from 0. */
export interface ArenaAugment {
  id: number;
  desc: string;
  dataValues: Record<string, number[]>;
}

const RARITIES: Record<string, AugmentRarity> = { kSilver: "silver", kGold: "gold", kPrismatic: "prismatic" };
const ABILITIES = ["Q", "W", "E", "R"];

/**
 * An augment's text with its numbers filled in: "Gain @Health@ Health", "@Reduction*100@%". Some are worked out by the
 * game from the champion's stats, and are not in the data: a text with a hole says nothing useful, so there is none.
 */
export function augmentText({ desc, dataValues }: ArenaAugment, locale: string): string | undefined {
  const number = new Intl.NumberFormat(locale.replace("_", "-"), { maximumFractionDigits: 2 });
  const values = new Map(Object.entries(dataValues).map(([name, byLevel]) => [name.toLowerCase(), byLevel[1] ?? byLevel[0]]));
  const text = desc
    .replace(/%i:\w+%\s*/g, "")
    .replace(/@spell([1-4])KeyBind@/gi, (_, slot: string) => ABILITIES[Number(slot) - 1])
    .replace(/@(\w+)(?:\*(-?[\d.]+))?@/g, (hole, name: string, factor = "1") => {
      const value = values.get(name.toLowerCase());
      return value === undefined ? hole : number.format(value * Number(factor));
    })
    .replace(/(?:<br\s*\/?>\s*)+$/i, "")
    .trim();
  return text && !/@|\{\{/.test(text) ? text : undefined;
}

export function augmentsOf(client: ClientAugment[], arena: ArenaAugment[], locale: string): Record<number, Augment> {
  const texts = new Map(arena.map((a) => [a.id, augmentText(a, locale)]));
  return Object.fromEntries(
    client.map((a) => {
      const augment: Augment = {
        name: a.nameTRA,
        // "/lol-game-data/assets/ASSETS/UX/Cherry/…": the game's files are all in lower case.
        icon: a.augmentSmallIconPath.toLowerCase().replace(/^\/lol-game-data\/assets\/assets\//, ""),
        rarity: RARITIES[a.rarity] ?? null,
      };
      const desc = texts.get(a.id);
      return [a.id, desc ? { ...augment, desc } : augment];
    }),
  );
}
