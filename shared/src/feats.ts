/**
 * Where the damage before a kill came from: the attacker's basic attacks, passive, abilities and summoner spells;
 * items, runes and what Riot leaves unnamed as "other"; then what no champion dealt. Stored by index: only append.
 */
export const DAMAGE_SOURCES = ["attack", "passive", "q", "w", "e", "r", "summoner", "other", "tower", "minion", "monster"] as const;
export type DamageSource = (typeof DAMAGE_SOURCES)[number];
/** The sources a champion can deal. */
export const CHAMPION_SOURCES = DAMAGE_SOURCES.slice(0, 8);

/** What the champion page adds up, game after game, like the Eternals (which Riot's API does not give). */
export const FEATS = [
  "soloKills",
  "outnumberedKills",
  "towerDives",
  "underTowerKills",
  "oneSpellMultikills",
  "flashMultikills",
  "skillshotsHit",
  "skillshotsDodged",
  "immobilizations",
  "alliesSaved",
  "healShield",
  "epicSteals",
  "buffsStolen",
  "closeCalls",
  "killingSpree",
  "criticalStrike",
] as const;
export type Feat = (typeof FEATS)[number];
/** Only the best game means something for these: adding them up does not. */
export const RECORD_FEATS: readonly Feat[] = ["killingSpree", "criticalStrike"];

/** Damage dealt to the champions killed: how many kills Riot detailed, and the damage per CHAMPION_SOURCES. */
export interface TakedownDamage {
  n: number;
  damage: number[];
}

/** What one player's game adds to their champion's feats. A count is missing when Riot did not send it. */
export interface ParticipantFeats {
  counts?: Partial<Record<Feat, number>>;
  /** Kayn's form at the end: 1 Rhaast, 2 Shadow Assassin. */
  form?: 1 | 2;
  kills?: TakedownDamage;
  assists?: TakedownDamage;
  /** Damage taken before each death: [enemy champion (0 for none), index in DAMAGE_SOURCES, damage]. */
  deaths?: { n: number; damage: [number, number, number][] };
}

/** A stat over the filtered games: its sum, the games Riot sent it for, and the best of them (the newest, on a tie). */
export interface FeatTotal {
  total: number;
  games: number;
  best: { matchId: string; puuid: string; start: number; value: number } | null;
}

export interface ChampionFeatsDto {
  games: number;
  /** Doubles, triples, quadras and pentas, as Riot counts them: a triple is also a double. */
  multikills: FeatTotal[];
  feats: Partial<Record<Feat, FeatTotal>>;
  /** Q, W, E and R casts, over the games Riot sent them for. */
  casts: { games: number; total: number[] };
  kills: TakedownDamage;
  assists: TakedownDamage;
  /** The enemies' abilities (and towers, minions, monsters) that hurt the most before dying, biggest first; `total` counts them all. */
  deaths: { n: number; total: number; sources: { championId: number; source: DamageSource; damage: number }[] };
  /** Kayn only. */
  forms: { form: 1 | 2; games: number; wins: number }[];
}

/**
 * What hurt the most before the deaths, from every ParticipantFeats.deaths entry given, merged by enemy and source.
 * "Items and runes of Ahri" says little, so those only count in the total: the list is about abilities and attacks.
 */
export function deathSources(damage: Iterable<[number, number, number]>, limit = 10): Pick<ChampionFeatsDto["deaths"], "total" | "sources"> {
  let total = 0;
  const merged = new Map<string, { championId: number; source: DamageSource; damage: number }>();
  for (const [championId, index, amount] of damage) {
    total += amount;
    const source = DAMAGE_SOURCES[index];
    if (source === "other") continue;
    const key = `${championId}:${index}`;
    const sum = merged.get(key) ?? { championId, source, damage: 0 };
    sum.damage += amount;
    merged.set(key, sum);
  }
  return { total, sources: [...merged.values()].sort((a, b) => b.damage - a.damage).slice(0, limit) };
}
