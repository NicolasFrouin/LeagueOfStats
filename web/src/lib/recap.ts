import { PINGS, QUEUE_GROUPS, type GameRow, type Ping, type RecapGameDto } from "@los/shared";
import { distinctGames, groupSummaries, streaks, summarize, type Summary } from "./stats.ts";

export interface RecordGame {
  row: GameRow;
  value: number;
}

export interface Recap {
  year: number;
  summary: Summary;
  /** Days with at least one game. */
  days: number;
  champions: { championId: number; summary: Summary }[];
  /** Distinct champions played. */
  championCount: number;
  months: { month: number; games: number; wins: number; seconds: number }[];
  bestMonth: number | null;
  records: Record<"kills" | "kda" | "damage" | "cs" | "vision" | "longest" | "fastestWin" | "timeDead", RecordGame | null>;
  streaks: { longestWin: number; longestLoss: number };
  totals: { kills: number; deaths: number; assists: number; timeDead: number; gold: number; firstBloods: number; soloKills: number };
  role: { position: string; share: number } | null;
  hour: number | null;
  weekday: number | null;
  /** Share of games started between 23:00 and 5:59. */
  night: number;
}

export const yearStart = (year: number) => new Date(year, 0, 1).getTime();
export const yearEnd = (year: number) => new Date(year + 1, 0, 1).getTime();

/** Years with games, newest first. */
export function yearsOf(rows: GameRow[]): number[] {
  return [...new Set(rows.map((r) => new Date(r.start).getFullYear()))].sort((a, b) => b - a);
}

function best(rows: GameRow[], value: (r: GameRow) => number | null, lowest = false): RecordGame | null {
  let top: RecordGame | null = null;
  for (const row of rows) {
    const v = value(row);
    if (v === null) continue;
    if (!top || (lowest ? v < top.value : v > top.value)) top = { row, value: v };
  }
  return top;
}

const mostCommon = <T,>(values: T[]): T | null => {
  const counts = new Map<T, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
};

/**
 * A year in numbers. Games, time and results count each game once; records and totals are per player, so two
 * tracked accounts in one game each bring their own line.
 */
export function recap(all: GameRow[], year: number): Recap {
  const from = yearStart(year);
  const to = yearEnd(year);
  const rows = all.filter((r) => r.start >= from && r.start < to);
  const games = distinctGames(rows);

  const months = Array.from({ length: 12 }, (_, month) => ({ month, games: 0, wins: 0, seconds: 0 }));
  for (const g of games) {
    const m = months[new Date(g.start).getMonth()];
    m.games++;
    if (g.win) m.wins++;
    m.seconds += g.duration;
  }
  const bestMonth = games.length ? months.reduce((a, b) => (b.games > a.games ? b : a)).month : null;

  const sum = (pick: (r: GameRow) => number) => rows.reduce((s, r) => s + pick(r), 0);
  const positions = rows.map((r) => r.position).filter(Boolean);
  const role = mostCommon(positions);
  const hours = games.map((g) => new Date(g.start).getHours());

  return {
    year,
    summary: summarize(rows),
    days: new Set(games.map((g) => new Date(g.start).toDateString())).size,
    champions: groupSummaries(rows, (r) => r.championId)
      .slice(0, 5)
      .map((c) => ({ championId: c.key, summary: c.summary })),
    championCount: new Set(rows.map((r) => r.championId)).size,
    months,
    bestMonth,
    records: {
      kills: best(rows, (r) => r.kills),
      kda: best(rows, (r) => (r.kills + r.assists) / Math.max(1, r.deaths) + r.kills / 1000),
      damage: best(rows, (r) => r.damage),
      cs: best(rows, (r) => r.cs),
      vision: best(rows, (r) => r.vision || null),
      longest: best(rows, (r) => r.duration),
      fastestWin: best(rows, (r) => (r.win ? r.duration : null), true),
      timeDead: best(rows, (r) => r.timeDead || null),
    },
    streaks: streaks(rows),
    totals: {
      kills: sum((r) => r.kills),
      deaths: sum((r) => r.deaths),
      assists: sum((r) => r.assists),
      timeDead: sum((r) => r.timeDead),
      gold: sum((r) => r.gold),
      firstBloods: rows.filter((r) => r.firstBlood).length,
      soloKills: sum((r) => r.soloKills),
    },
    role: role ? { position: role, share: positions.filter((p) => p === role).length / positions.length } : null,
    hour: mostCommon(hours),
    weekday: mostCommon(games.map((g) => (new Date(g.start).getDay() + 6) % 7)),
    night: games.length ? hours.filter((h) => h >= 23 || h < 6).length / games.length : 0,
  };
}

const SUMMONERS_RIFT = 11;
const EARLY_SURRENDER_SECONDS = 20 * 60;

/** Vision counters, in the order the vision card lists them. */
export const VISION_STATS = ["score", "wardsPlaced", "controlWards", "wardsKilled", "controlBought", "wardTakedowns", "wardTakedownsEarly", "wardsGuarded", "unseenRecalls", "visionDiff"] as const;
export type VisionStat = (typeof VISION_STATS)[number];

export interface VisionSummary {
  /** Player games on Summoner's Rift, and their minutes. */
  games: number;
  minutes: number;
  /** Each counter's total, and the games that had it: Riot added some later, and a lane opponent is not always known. */
  stats: Record<VisionStat, { sum: number; games: number }>;
}

export interface RecapExtras {
  /** Player games that came with ping counts (Riot sends them since 2023). */
  pingGames: number;
  pingTotal: number;
  /** Ping types used at least once, most used first. */
  pings: { ping: Ping; count: number }[];
  /** Doubles, triples, quadras, pentas. */
  multikills: [number, number, number, number];
  killingSprees: number;
  earlyTakedowns: number;
  /** Damage to champions: physical, magic, true. */
  damageByType: [number, number, number];
  /** Gold spent, and earned in the same games. */
  gold: { spent: number; earned: number };
  casts: { abilities: number; summoners: number; skillshotsHit: number; skillshotsDodged: number };
  /** The abilities cast most, one champion and one key (0 = Q … 3 = R) each. */
  topAbilities: { championId: number; slot: number; count: number }[];
  scuttles: number;
  /** ARAM games, and what only ARAM counts. */
  aram: { games: number; snowballsHit: number; poros: number };
  /** Summoner levels gained over the year, all tracked accounts together; null without levels. */
  levels: number | null;
  /** Objectives the player's team took on Summoner's Rift, each game once. */
  team: { dragon: number; horde: number; riftHerald: number; baron: number; atakhan: number; tower: number };
  sides: { blue: { games: number; wins: number }; red: { games: number; wins: number } };
  surrenders: { ours: number; oursEarly: number; theirs: number };
  vision: VisionSummary;
}

const ARAM_QUEUES = new Set<number>(QUEUE_GROUPS.aram.queues);

/**
 * The recap's extra facts. Like the other totals, pings, casts and multikills are per player; the team's objectives,
 * sides and surrenders count each game once even when two tracked accounts were in it.
 */
export function recapExtras(rows: RecapGameDto[]): RecapExtras {
  const pings = new Map<Ping, number>();
  const multikills: [number, number, number, number] = [0, 0, 0, 0];
  const damageByType: [number, number, number] = [0, 0, 0];
  const casts = { abilities: 0, summoners: 0, skillshotsHit: 0, skillshotsDodged: 0 };
  const gold = { spent: 0, earned: 0 };
  const abilities = new Map<string, { championId: number; slot: number; count: number }>();
  const levels = new Map<string, { min: number; max: number }>();
  const aram = { games: 0, snowballsHit: 0, poros: 0 };
  const vision: VisionSummary = { games: 0, minutes: 0, stats: Object.fromEntries(VISION_STATS.map((s) => [s, { sum: 0, games: 0 }])) as VisionSummary["stats"] };
  const tally = (stat: VisionStat, value: number | undefined) => {
    if (value === undefined) return;
    vision.stats[stat].sum += value;
    vision.stats[stat].games++;
  };
  let pingGames = 0;
  let killingSprees = 0;
  let earlyTakedowns = 0;
  let scuttles = 0;

  for (const r of rows) {
    const x = r.extras;
    if (x.pings) {
      pingGames++;
      for (const ping of PINGS) if (x.pings[ping]) pings.set(ping, (pings.get(ping) ?? 0) + x.pings[ping]!);
    }
    x.multikills?.forEach((n, i) => (multikills[i] += n));
    x.damageByType?.forEach((n, i) => (damageByType[i] += n));
    killingSprees += x.killingSprees ?? 0;
    earlyTakedowns += x.earlyTakedowns ?? 0;
    scuttles += x.scuttles ?? 0;
    if (x.goldSpent !== undefined) {
      gold.spent += x.goldSpent;
      gold.earned += r.gold;
    }
    casts.summoners += x.summonerCasts ?? 0;
    casts.skillshotsHit += x.skillshotsHit ?? 0;
    casts.skillshotsDodged += x.skillshotsDodged ?? 0;
    x.casts?.forEach((n, slot) => {
      casts.abilities += n;
      const key = `${r.championId}:${slot}`;
      const a = abilities.get(key) ?? abilities.set(key, { championId: r.championId, slot, count: 0 }).get(key)!;
      a.count += n;
    });
    if (ARAM_QUEUES.has(r.queueId)) {
      aram.games++;
      aram.snowballsHit += x.snowballsHit ?? 0;
      aram.poros += x.poros ?? 0;
    }
    // Wards only matter on Summoner's Rift; ARAM and Arena would only pull the averages down.
    if (r.mapId === SUMMONERS_RIFT) {
      vision.games++;
      vision.minutes += r.duration / 60;
      tally("score", r.vision);
      tally("wardsPlaced", r.wardsPlaced);
      tally("controlWards", r.controlWards);
      tally("wardsKilled", r.wardsKilled);
      tally("controlBought", x.controlWardsBought);
      tally("wardTakedowns", x.wardTakedowns);
      tally("wardTakedownsEarly", x.wardTakedownsEarly);
      tally("wardsGuarded", x.wardsGuarded);
      tally("unseenRecalls", x.unseenRecalls);
      tally("visionDiff", x.visionDiff);
    }
    if (x.summonerLevel) {
      const l = levels.get(r.puuid);
      levels.set(r.puuid, { min: Math.min(l?.min ?? Infinity, x.summonerLevel), max: Math.max(l?.max ?? 0, x.summonerLevel) });
    }
  }

  const team = { dragon: 0, horde: 0, riftHerald: 0, baron: 0, atakhan: 0, tower: 0 };
  const sides = { blue: { games: 0, wins: 0 }, red: { games: 0, wins: 0 } };
  const surrenders = { ours: 0, oursEarly: 0, theirs: 0 };
  const seen = new Set<string>();
  for (const r of rows) {
    const key = `${r.matchId}:${r.teamId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (r.extras.surrender) {
      if (r.win) surrenders.theirs++;
      else {
        surrenders.ours++;
        if (r.duration < EARLY_SURRENDER_SECONDS) surrenders.oursEarly++;
      }
    }
    if (r.mapId !== SUMMONERS_RIFT) continue;
    for (const k of Object.keys(team) as (keyof typeof team)[]) team[k] += r.team[k];
    const side = r.teamId === 100 ? sides.blue : r.teamId === 200 ? sides.red : null;
    if (side) {
      side.games++;
      if (r.win) side.wins++;
    }
  }

  const pingList = [...pings.entries()].map(([ping, count]) => ({ ping, count })).sort((a, b) => b.count - a.count);
  return {
    pingGames,
    pingTotal: pingList.reduce((s, p) => s + p.count, 0),
    pings: pingList,
    multikills,
    killingSprees,
    earlyTakedowns,
    damageByType,
    gold,
    casts,
    topAbilities: [...abilities.values()].sort((a, b) => b.count - a.count).slice(0, 5),
    scuttles,
    aram,
    levels: levels.size ? [...levels.values()].reduce((s, l) => s + l.max - l.min, 0) : null,
    team,
    sides,
    surrenders,
    vision,
  };
}
