/**
 * Where the damage before a kill came from: the attacker's basic attacks, passive, abilities and summoner spells;
 * items, runes and what Riot leaves unnamed as "other"; then what no champion dealt. Stored by index: only append.
 */
export const DAMAGE_SOURCES = ["attack", "passive", "q", "w", "e", "r", "summoner", "other", "tower", "minion", "monster"] as const;
export type DamageSource = (typeof DAMAGE_SOURCES)[number];
/** The sources a champion can deal. */
export const CHAMPION_SOURCES = DAMAGE_SOURCES.slice(0, 8);

/**
 * What gets counted game after game, in the spirit of the Eternals (which Riot's API does not give), by subject and in
 * the order the pages list them.
 */
export const FEAT_GROUPS = {
  fighting: [
    "soloKills",
    "outnumberedKills",
    "towerDives",
    "underTowerKills",
    "fountainTakedowns",
    "oneSpellMultikills",
    "flashMultikills",
    "elderMultikills",
    "killingSpree",
    "fastestLegendary",
    "criticalStrike",
    "bountyGold",
  ],
  skill: ["skillshotsHit", "skillshotsDodged", "jukes", "immobilizations", "quickCleanses", "closeCalls", "hugeDamageSurvived"],
  team: ["alliesSaved", "healShield", "brushTakedowns", "knockbacks", "flawlessAces", "comeback", "fistBumps"],
  map: ["csLead", "levelLead", "turretPlates", "epicSteals", "smitelessSteals", "buffsStolen", "blastCones", "infernalCinders", "itemsBought"],
} as const;
export type FeatGroup = keyof typeof FEAT_GROUPS;
export type Feat = (typeof FEAT_GROUPS)[FeatGroup][number];
export const FEATS: readonly Feat[] = Object.values(FEAT_GROUPS).flat();
/** Only the best game (and the average) means something for these: adding them up does not. */
export const RECORD_FEATS: readonly Feat[] = ["killingSpree", "criticalStrike", "csLead", "levelLead", "comeback", "fastestLegendary"];
/** A moment of the game, in seconds: the earliest is the best. */
export const TIME_FEATS: readonly Feat[] = ["fastestLegendary"];
/** Whether `value` is a better game than `best`; 0 is a feat that did not happen. */
export const beats = (feat: Feat, value: number, best: number) => value > 0 && (!best || (TIME_FEATS.includes(feat) ? value < best : value > best));

/** Damage dealt to the champions killed: how many kills Riot detailed, and the damage per CHAMPION_SOURCES. */
export interface TakedownDamage {
  n: number;
  damage: number[];
}

/**
 * What an item dealt to the champions killed, as far as it can be told: [item, kills and assists with it held, those where
 * its damage could be told apart, its damage in them, the player's whole damage in them].
 */
export type ItemDamage = [itemId: number, held: number, told: number, damage: number, of: number];

/** What one player's game adds to their champion's feats. A count is missing when Riot did not send it. */
export interface ParticipantFeats {
  counts?: Partial<Record<Feat, number>>;
  /** Kayn's form at the end: 1 Rhaast, 2 Shadow Assassin. */
  form?: 1 | 2;
  kills?: TakedownDamage;
  assists?: TakedownDamage;
  /** Damage taken before each death: [enemy champion (0 for none), index in DAMAGE_SOURCES, damage]. */
  deaths?: { n: number; damage: [number, number, number][] };
  /** An estimate: Riot does not say what items deal. Missing in Arena and in games older than the measure. */
  items?: ItemDamage[];
}

/** A stat over the filtered games: its sum, the games Riot sent it for, and the best of them (the newest, on a tie). */
export interface FeatTotal {
  total: number;
  games: number;
  best: { matchId: string; puuid: string; start: number; value: number } | null;
}

/** Multikills and feats added up, over one account's games or everyone's. */
export interface FeatSums {
  games: number;
  /** Doubles, triples, quadras and pentas, as Riot counts them: a triple is also a double. */
  multikills: FeatTotal[];
  feats: Partial<Record<Feat, FeatTotal>>;
}

/** The damage taken in the fights lost, ranked three ways; `total` counts all of it. */
export interface DeathDamage {
  total: number;
  /** Enemy abilities and attacks, towers, minions, monsters. Items and runes are left out: "items of Ahri" says little. */
  sources: { championId: number; source: DamageSource; damage: number }[];
  /** Enemy champions, with everything they dealt. */
  champions: { championId: number; damage: number }[];
  /** Every kind of damage, whoever dealt it. */
  types: { source: DamageSource; damage: number }[];
}

export interface FeatsDto extends FeatSums {
  /** The same for each account that played, to compare them. */
  accounts: (FeatSums & { puuid: string })[];
  /** Q, W, E and R casts, over the games Riot sent them for. */
  casts: { games: number; total: number[] };
  kills: TakedownDamage;
  assists: TakedownDamage;
  deaths: { n: number } & DeathDamage;
  /** Each enemy champion met: the games against it (with a timeline, Arena left out) and the deaths it caused in them. */
  nemeses: { championId: number; games: number; deaths: number }[];
  /** Kayn only. */
  forms: { form: 1 | 2; games: number; wins: number }[];
}

const ranked = <T extends { damage: number }>(items: Iterable<T>, limit?: number) => [...items].sort((a, b) => b.damage - a.damage).slice(0, limit);

/** Adds up every ParticipantFeats.deaths entry given; `limit` keeps the biggest abilities and enemies. */
export function deathDamage(damage: Iterable<[number, number, number]>, limit = 10): DeathDamage {
  let total = 0;
  const sources = new Map<string, DeathDamage["sources"][number]>();
  const champions = new Map<number, DeathDamage["champions"][number]>();
  const types = new Map<number, DeathDamage["types"][number]>();
  const add = <K, T extends { damage: number }>(to: Map<K, T>, key: K, item: T) => {
    const sum = to.get(key);
    if (sum) sum.damage += item.damage;
    else to.set(key, item);
  };
  for (const [championId, index, amount] of damage) {
    const source = DAMAGE_SOURCES[index];
    total += amount;
    add(types, index, { source, damage: amount });
    if (championId) add(champions, championId, { championId, damage: amount });
    if (source !== "other") add(sources, `${championId}:${index}`, { championId, source, damage: amount });
  }
  return { total, sources: ranked(sources.values(), limit), champions: ranked(champions.values(), limit), types: ranked(types.values()) };
}
