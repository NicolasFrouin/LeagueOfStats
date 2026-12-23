import type { Position } from "./riot.ts";

// How well a game went next to other players' games: the measures, how they are averaged, and the grades.

/** One player's game, with all the measures need. Minute marks come from the timeline: null without one. */
export interface PerformanceRow {
  duration: number;
  kills: number;
  deaths: number;
  assists: number;
  kp: number;
  damageShare: number;
  damage: number;
  timeDead: number;
  cs: number;
  gold: number;
  cs10: number | null;
  xp10: number | null;
  gold10: number | null;
  gold15: number | null;
  vision: number;
  wardsPlaced: number;
  wardsKilled: number;
  controlWards: number;
  /** Null in games stored before they were extracted. */
  objectiveDamage: number | null;
  ccTime: number | null;
  healShield: number | null;
}

export const METRICS = [
  "kda",
  "kp",
  "damageShare",
  "damagePerDeath",
  "timeAlive",
  "crowdControl",
  "healShield",
  "csPerMin",
  "goldPerMin",
  "cs10",
  "gold10",
  "xp10",
  "gold15",
  "visionPerMin",
  "wardsPlaced",
  "wardsKilled",
  "controlWards",
  "objectiveDamage",
] as const;
export type Metric = (typeof METRICS)[number];

export const PERFORMANCE_GROUPS = ["combat", "income", "map"] as const;
export type PerformanceGroup = (typeof PERFORMANCE_GROUPS)[number];

const MAP_METRICS: Metric[] = ["visionPerMin", "wardsPlaced", "wardsKilled", "controlWards", "objectiveDamage"];
const CARRY: Record<PerformanceGroup, Metric[]> = {
  combat: ["kda", "kp", "damageShare", "damagePerDeath", "timeAlive"],
  income: ["csPerMin", "goldPerMin", "cs10", "xp10", "gold15"],
  map: MAP_METRICS,
};
/** A support is not there for the damage nor the minions. */
const SUPPORT: Record<PerformanceGroup, Metric[]> = {
  combat: ["kda", "kp", "damageShare", "crowdControl", "healShield"],
  income: ["goldPerMin", "gold10", "xp10", "gold15"],
  map: MAP_METRICS,
};
/** What a role is measured on: always the higher the better. */
export const metricsOf = (role: Position): Record<PerformanceGroup, Metric[]> => (role === "UTILITY" ? SUPPORT : CARRY);

/**
 * A measure as a fraction, so several games average the way the rest of the app does: the KDA of ten games is all their
 * kills and assists over all their deaths, gold per minute all the gold over all the minutes. Null when unknown.
 */
export type Parts = [number, number] | null;
const plain = (value: number | null): Parts => (value === null ? null : [value, 1]);

export const PARTS: Record<Metric, (r: PerformanceRow) => Parts> = {
  kda: (r) => [r.kills + r.assists, r.deaths],
  kp: (r) => plain(r.kp),
  damageShare: (r) => plain(r.damageShare),
  damagePerDeath: (r) => [r.damage, r.deaths],
  timeAlive: (r) => [Math.max(0, r.duration - r.timeDead), r.duration],
  crowdControl: (r) => plain(r.ccTime),
  healShield: (r) => plain(r.healShield),
  csPerMin: (r) => [r.cs, r.duration / 60],
  goldPerMin: (r) => [r.gold, r.duration / 60],
  cs10: (r) => plain(r.cs10),
  gold10: (r) => plain(r.gold10),
  xp10: (r) => plain(r.xp10),
  gold15: (r) => plain(r.gold15),
  visionPerMin: (r) => [r.vision, r.duration / 60],
  wardsPlaced: (r) => plain(r.wardsPlaced),
  wardsKilled: (r) => plain(r.wardsKilled),
  controlWards: (r) => plain(r.controlWards),
  objectiveDamage: (r) => (r.objectiveDamage === null ? null : [r.objectiveDamage, r.duration / 60]),
};

/** A game without a death counts as one death, as in the game's own KDA. */
export const metricValue = (parts: Parts): number | null => (parts ? parts[0] / (parts[1] || 1) : null);

export function metricAverage(games: Parts[]): number | null {
  const known = games.filter((g) => g !== null);
  if (!known.length) return null;
  return metricValue([known.reduce((n, g) => n + g[0], 0), known.reduce((n, g) => n + g[1], 0)]);
}

/** From best to worst, with the share of the others' games one must beat to get it. */
export const GRADES = [
  ["S+", 97],
  ["S", 93],
  ["S-", 88],
  ["A+", 80],
  ["A", 71],
  ["A-", 62],
  ["B+", 53],
  ["B", 44],
  ["B-", 35],
  ["C+", 27],
  ["C", 19],
  ["C-", 12],
  ["D+", 7],
  ["D", 3],
  ["D-", 0],
] as const;
export type Grade = (typeof GRADES)[number][0];

/** The grade of a game that did better than `score` % of the others' games, or of the average of several. */
export const gradeOf = (score: number): Grade => (GRADES.find(([, from]) => score >= from) ?? GRADES[GRADES.length - 1])[0];

export const mean = (values: (number | null | undefined)[]): number | null => {
  const known = values.filter((v): v is number => v !== null && v !== undefined);
  return known.length ? known.reduce((n, v) => n + v, 0) / known.length : null;
};

// --- What the API sends ---

/** Shares (0 to 100) of the others' games a game did better than: on each measure, on each group of them, and overall. */
export interface Standing {
  metrics: Partial<Record<Metric, number>>;
  groups: Partial<Record<PerformanceGroup, number>>;
  overall: number | null;
}

/** The other players' games one is compared with: the role's, or only those on the same champion. */
export type Against = "role" | "champion";
export interface OthersDto {
  games: number;
  average: Partial<Record<Metric, number>>;
}

/** Fewer games of others than this on a champion say too little to compare with. */
export const MIN_CHAMPION_GAMES = 20;

export interface PerformanceGameDto {
  matchId: string;
  puuid: string;
  start: number;
  win: boolean;
  queueId: number;
  kills: number;
  deaths: number;
  assists: number;
  values: Partial<Record<Metric, Parts>>;
  standing: Record<Against, Standing | null>;
}

/** A champion's last games in one role, newest first, next to the others'. */
export interface PerformanceDto {
  role: Position | null;
  /** The roles played in the filters, the most played first. */
  roles: { role: Position; games: number }[];
  games: PerformanceGameDto[];
  /** `champion` is null under MIN_CHAMPION_GAMES; `championGames` says how many there are. */
  others: { role: OthersDto | null; champion: OthersDto | null };
  championGames: number;
}

/** One player of a game. `usual`: a followed account's other games on that champion and role. */
export interface MatchPerformanceDto {
  participantId: number;
  role: Position;
  values: Partial<Record<Metric, Parts>>;
  standing: Record<Against, Standing | null>;
  others: { role: OthersDto; champion: OthersDto | null };
  championGames: number;
  usual: { games: number; average: Partial<Record<Metric, number>>; standing: Record<Against, Standing | null> } | null;
}

/** The champion page asks for this many games at most. */
export const PERFORMANCE_GAMES = 50;
