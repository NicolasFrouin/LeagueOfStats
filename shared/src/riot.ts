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
  return value in PLATFORMS;
}

/** account-v1 is not served from the sea cluster. */
export function accountRegion(platform: Platform): Exclude<Region, "sea"> {
  const region = PLATFORMS[platform].region;
  return region === "sea" ? "asia" : region;
}

export const QUEUE_GROUPS = {
  all: { label: "All queues", queues: null },
  ranked: { label: "Ranked", queues: [420, 440] },
  solo: { label: "Ranked Solo/Duo", queues: [420] },
  flex: { label: "Ranked Flex", queues: [440] },
  normal: { label: "Normal", queues: [400, 430, 490] },
  aram: { label: "ARAM", queues: [450, 100, 720, 2400] },
  arena: { label: "Arena", queues: [1700, 1710] },
  other: { label: "Other modes", queues: null },
} as const satisfies Record<string, { label: string; queues: readonly number[] | null }>;

export type QueueGroup = keyof typeof QUEUE_GROUPS;

export function isQueueGroup(value: string): value is QueueGroup {
  return value in QUEUE_GROUPS;
}

/** Queues listed by name in some group; "other" is everything else. */
export const GROUPED_QUEUES: readonly number[] = [
  ...new Set(Object.values(QUEUE_GROUPS).flatMap((g) => g.queues ?? [])),
];

export const RANKED_QUEUE_TYPES = {
  420: "RANKED_SOLO_5x5",
  440: "RANKED_FLEX_SR",
} as const;

export type RankedQueueType = (typeof RANKED_QUEUE_TYPES)[keyof typeof RANKED_QUEUE_TYPES];

export const POSITIONS = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"] as const;
export type Position = (typeof POSITIONS)[number];

export const POSITION_LABELS: Record<Position, string> = {
  TOP: "Top",
  JUNGLE: "Jungle",
  MIDDLE: "Mid",
  BOTTOM: "Bot",
  UTILITY: "Support",
};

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

const DIVISIONS = ["IV", "III", "II", "I"] as const;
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

export function ladderLabel(value: number): string {
  if (value >= APEX_BASE) return `Master+ ${Math.round(value - APEX_BASE)} LP`;
  const tier = TIERS[Math.floor(value / 400)] ?? "IRON";
  const division = DIVISIONS[Math.floor((value % 400) / 100)] ?? "IV";
  return `${titleCase(tier)} ${division} ${Math.round(value % 100)} LP`;
}

export function rankLabel(tier: string, division: string): string {
  return TIERS.indexOf(tier as Tier) >= 7 ? titleCase(tier) : `${titleCase(tier)} ${division}`;
}

export function titleCase(value: string): string {
  return value.charAt(0) + value.slice(1).toLowerCase();
}

/** Tick values for a ladder axis: the start of each tier between min and max. */
export function tierTicks(min: number, max: number): number[] {
  const ticks: number[] = [];
  for (let v = Math.floor(min / 400) * 400; v <= Math.min(max, APEX_BASE); v += 400) ticks.push(v);
  return ticks;
}

export const MAX_ACCOUNTS = 5;
