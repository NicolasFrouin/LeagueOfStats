/** Where the images come from: the browser is told to load them from nowhere else (Content-Security-Policy). */
export const DATA_DRAGON = "https://ddragon.leagueoflegends.com";
export const COMMUNITY_DRAGON = "https://raw.communitydragon.org";

/** Game servers ("platforms") and the regional cluster that serves their match history. */
export const PLATFORMS = {
  euw1: { label: "EUW", region: "europe" },
  eun1: { label: "EUNE", region: "europe" },
  tr1: { label: "TR", region: "europe" },
  ru: { label: "RU", region: "europe" },
  me1: { label: "ME", region: "europe" },
  na1: { label: "NA", region: "americas" },
  br1: { label: "BR", region: "americas" },
  la1: { label: "LAN", region: "americas" },
  la2: { label: "LAS", region: "americas" },
  kr: { label: "KR", region: "asia" },
  jp1: { label: "JP", region: "asia" },
  oc1: { label: "OCE", region: "sea" },
  sg2: { label: "SEA", region: "sea" },
  tw2: { label: "TW", region: "sea" },
  vn2: { label: "VN", region: "sea" },
} as const;

export type Platform = keyof typeof PLATFORMS;
export type Region = (typeof PLATFORMS)[Platform]["region"];

export function isPlatform(value: string): value is Platform {
  return Object.hasOwn(PLATFORMS, value);
}

/** Riot allows 16 + 5 characters today; older names were a little longer. */
const RIOT_ID_LENGTH = 40;

/** "Name#EUW" in its two parts, or null when it is not a full Riot ID. */
export function parseRiotId(value: unknown): { gameName: string; tagLine: string } | null {
  const [gameName, tagLine] = String(value ?? "").split("#").map((s) => s.trim());
  return gameName && tagLine && gameName.length + tagLine.length <= RIOT_ID_LENGTH ? { gameName, tagLine } : null;
}

/** account-v1 is not served from the sea cluster. */
export function accountRegion(platform: Platform): Exclude<Region, "sea"> {
  const region = PLATFORMS[platform].region;
  return region === "sea" ? "asia" : region;
}

/** Riot's name for Arena's game mode: several small teams (six of three since 2025, eight of two before) ranked by the round they fell in. */
export const ARENA_MODE = "CHERRY";

/**
 * Queue filters. Their names are translated in the UI. A group may also match by game mode: Riot opens new Arena
 * queues (1750…) before listing them, but every Arena game is mode CHERRY.
 */
export const QUEUE_GROUPS = {
  all: { queues: null },
  ranked: { queues: [420, 440] },
  solo: { queues: [420] },
  flex: { queues: [440] },
  normal: { queues: [400, 430, 480, 490] },
  aram: { queues: [450, 100, 720, 2400] },
  // Riot gives each URF event its own queue, some never listed: the game mode catches those.
  urf: { queues: [318, 900, 1010, 1900], modes: ["URF"] },
  arena: { queues: [1700, 1710, 1740, 1750], modes: [ARENA_MODE] },
  other: { queues: null },
} as const satisfies Record<string, { queues: readonly number[] | null; modes?: readonly string[] }>;

export type QueueGroup = keyof typeof QUEUE_GROUPS;

export function isQueueGroup(value: string): value is QueueGroup {
  return Object.hasOwn(QUEUE_GROUPS, value);
}

/** Queues listed by name in some group; "other" is everything else. */
export const GROUPED_QUEUES: readonly number[] = [
  ...new Set(Object.values(QUEUE_GROUPS).flatMap((g) => g.queues ?? [])),
];
/** Game modes some group matches whatever the queue. */
export const GROUPED_MODES: readonly string[] = [
  ...new Set(Object.values(QUEUE_GROUPS).flatMap((g) => ("modes" in g ? g.modes : []))),
];

export const RANKED_QUEUE_TYPES = {
  420: "RANKED_SOLO_5x5",
  440: "RANKED_FLEX_SR",
} as const;

export type RankedQueueType = (typeof RANKED_QUEUE_TYPES)[keyof typeof RANKED_QUEUE_TYPES];

export const POSITIONS = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"] as const;
export type Position = (typeof POSITIONS)[number];
/** Role quests follow the five positions. */
export type QuestRole = Position;

export const TIERS = [
  "IRON",
  "BRONZE",
  "SILVER",
  "GOLD",
  "PLATINUM",
  "EMERALD",
  "DIAMOND",
  "MASTER",
  "GRANDMASTER",
  "CHALLENGER",
] as const;
export type Tier = (typeof TIERS)[number];

export const DIVISIONS = ["IV", "III", "II", "I"] as const;
const APEX_BASE = 7 * 400;

/**
 * One number for a rank, so LP can be plotted and diffed across promotions:
 * every tier below Master spans 400 (4 divisions x 100 LP); Master and above share one LP scale.
 */
export function ladderValue(tier: string, division: string, lp: number): number {
  const tierIndex = TIERS.indexOf(tier as Tier);
  if (tierIndex < 0) return 0;
  if (tierIndex >= 7) return APEX_BASE + lp;
  const divisionIndex = Math.max(0, DIVISIONS.indexOf(division as (typeof DIVISIONS)[number]));
  return tierIndex * 400 + divisionIndex * 100 + lp;
}

/** The rank a ladder value stands for. Master and above share one scale, so they read as Master here. */
export function ladderParts(value: number): { tier: Tier; division: string | null; lp: number } {
  if (value >= APEX_BASE) return { tier: "MASTER", division: null, lp: Math.round(value - APEX_BASE) };
  const v = Math.max(0, value);
  return { tier: TIERS[Math.floor(v / 400)], division: DIVISIONS[Math.floor((v % 400) / 100)], lp: Math.round(v % 100) };
}

/** Apex tiers have no divisions. */
export function isApex(tier: string): boolean {
  return TIERS.indexOf(tier as Tier) >= 7;
}

/** Tick values for a ladder axis: the start of each tier between min and max. */
export function tierTicks(min: number, max: number): number[] {
  const ticks: number[] = [];
  for (let v = Math.floor(min / 400) * 400; v <= Math.min(max, APEX_BASE); v += 400) ticks.push(v);
  return ticks;
}

/** The palette colors an account can take (they follow the light or dark theme); a custom "#rrggbb" works too. */
export const PALETTE_COLORS = ["s1", "s2", "s3", "s4", "s5", "s6", "s7", "s8"] as const;
export const isAccountColor = (value: unknown): value is string => typeof value === "string" && (/^s[1-8]$/.test(value) || /^#[0-9a-f]{6}$/i.test(value));

/**
 * The per-player end-of-game stats the match page lists, by group, as Riot names them in match-v5.
 * Times are in seconds; everything else is a count or an amount.
 */
export const PARTICIPANT_STAT_GROUPS = {
  combat: ["kills", "deaths", "assists", "largestKillingSpree", "largestMultiKill", "doubleKills", "tripleKills", "quadraKills", "pentaKills", "longestTimeSpentLiving", "totalTimeSpentDead"],
  damageToChampions: ["totalDamageDealtToChampions", "physicalDamageDealtToChampions", "magicDamageDealtToChampions", "trueDamageDealtToChampions", "largestCriticalStrike"],
  damageDealt: ["totalDamageDealt", "physicalDamageDealt", "magicDamageDealt", "trueDamageDealt", "damageDealtToBuildings", "damageDealtToTurrets", "damageDealtToObjectives", "damageDealtToEpicMonsters"],
  defense: ["totalDamageTaken", "physicalDamageTaken", "magicDamageTaken", "trueDamageTaken", "damageSelfMitigated", "totalHeal", "totalHealsOnTeammates", "totalDamageShieldedOnTeammates"],
  control: ["timeCCingOthers", "totalTimeCCDealt"],
  vision: ["visionScore", "wardsPlaced", "wardsKilled", "visionWardsBoughtInGame", "detectorWardsPlaced"],
  income: ["goldEarned", "goldSpent", "totalMinionsKilled", "neutralMinionsKilled", "totalAllyJungleMinionsKilled", "totalEnemyJungleMinionsKilled"],
  objectives: ["turretTakedowns", "turretKills", "inhibitorKills", "dragonKills", "baronKills", "objectivesStolen"],
  abilities: ["spell1Casts", "spell2Casts", "spell3Casts", "spell4Casts", "summoner1Casts", "summoner2Casts"],
  pings: [
    "onMyWayPings",
    "enemyMissingPings",
    "assistMePings",
    "dangerPings",
    "getBackPings",
    "pushPings",
    "allInPings",
    "enemyVisionPings",
    "needVisionPings",
    "visionClearedPings",
    "holdPings",
    "baitPings",
    "commandPings",
    "basicPings",
    "retreatPings",
  ],
} as const;
export type ParticipantStatGroup = keyof typeof PARTICIPANT_STAT_GROUPS;
export type ParticipantStatKey = (typeof PARTICIPANT_STAT_GROUPS)[ParticipantStatGroup][number];
export const PARTICIPANT_STAT_KEYS = Object.values(PARTICIPANT_STAT_GROUPS).flat() as ParticipantStatKey[];
/** Ping types, as match-v5 names its counters without the "Pings" suffix. Riot started sending them in 2023. */
export const PINGS = ["onMyWay", "enemyMissing", "assistMe", "danger", "getBack", "push", "allIn", "enemyVision", "needVision", "visionCleared", "hold", "bait", "command", "basic", "retreat"] as const;
export type Ping = (typeof PINGS)[number];
/** Stats counted in seconds. */
export const TIME_STATS: readonly ParticipantStatKey[] = ["longestTimeSpentLiving", "totalTimeSpentDead", "totalTimeCCDealt"];

/** UI languages: the Data Dragon locale for game names, and the Intl locale for dates and numbers. */
export const LANGUAGES = {
  en: { label: "English", ddragon: "en_US", intl: "en-GB" },
  fr: { label: "Français", ddragon: "fr_FR", intl: "fr-FR" },
} as const;
export type Language = keyof typeof LANGUAGES;
export const DDRAGON_LOCALES: readonly string[] = Object.values(LANGUAGES).map((l) => l.ddragon);
export const DEFAULT_DDRAGON_LOCALE = LANGUAGES.en.ddragon;
