import type { GameRow } from "@los/shared";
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
  months: { month: number; games: number; wins: number; seconds: number }[];
  bestMonth: number | null;
  records: Record<"kills" | "kda" | "damage" | "cs" | "longest" | "fastestWin", RecordGame | null>;
  streaks: { longestWin: number; longestLoss: number };
  multikills: { quadra: number; penta: number };
  totals: { kills: number; deaths: number; assists: number; timeDead: number; gold: number; wards: number; firstBloods: number; soloKills: number };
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
    months,
    bestMonth,
    records: {
      kills: best(rows, (r) => r.kills),
      kda: best(rows, (r) => (r.kills + r.assists) / Math.max(1, r.deaths) + r.kills / 1000),
      damage: best(rows, (r) => r.damage),
      cs: best(rows, (r) => r.cs),
      longest: best(rows, (r) => r.duration),
      fastestWin: best(rows, (r) => (r.win ? r.duration : null), true),
    },
    streaks: streaks(rows),
    multikills: { quadra: rows.filter((r) => r.largestMultiKill === 4).length, penta: sum((r) => r.pentaKills) },
    totals: {
      kills: sum((r) => r.kills),
      deaths: sum((r) => r.deaths),
      assists: sum((r) => r.assists),
      timeDead: sum((r) => r.timeDead),
      gold: sum((r) => r.gold),
      wards: sum((r) => r.wardsPlaced),
      firstBloods: rows.filter((r) => r.firstBlood).length,
      soloKills: sum((r) => r.soloKills),
    },
    role: role ? { position: role, share: positions.filter((p) => p === role).length / positions.length } : null,
    hour: mostCommon(hours),
    weekday: mostCommon(games.map((g) => (new Date(g.start).getDay() + 6) % 7)),
    night: games.length ? hours.filter((h) => h >= 23 || h < 6).length / games.length : 0,
  };
}
