import type { GameRow } from "@los/shared";

export const PROGRESS_METRICS = ["csPerMin", "gd10", "damagePerMin", "visionPerMin", "deaths", "kp", "pings"] as const;
export type ProgressMetric = (typeof PROGRESS_METRICS)[number];

/** Metrics where less is better. */
export const LOWER_IS_BETTER: readonly ProgressMetric[] = ["deaths"];
/** Metrics that are neither better nor worse higher up: the chart only says which way they went. */
export const NEUTRAL: readonly ProgressMetric[] = ["pings"];

/** Null when the game has no such number: no lane opponent, or Arena, without minions nor wards. */
export function metricOf(r: GameRow, metric: ProgressMetric): number | null {
  const minutes = r.duration / 60;
  switch (metric) {
    case "csPerMin":
      return minutes && r.placement === null ? r.cs / minutes : null;
    case "gd10":
      return r.goldDiff10;
    case "damagePerMin":
      return minutes ? r.damage / minutes : null;
    case "visionPerMin":
      return minutes && r.placement === null ? r.vision / minutes : null;
    case "deaths":
      return r.deaths;
    case "kp":
      return r.kp;
    case "pings":
      return r.pings;
  }
}

export interface ProgressPoint {
  t: number;
  matchId: string;
  championId: number;
  win: boolean;
  value: number;
  /** Mean of this game and the ones before it, `window` games at most; null until there are enough. */
  rolling: number | null;
}

/**
 * One series per account, oldest game first: each player's own trend, not a mix of several. Pass the games before
 * the period too, with the period's start as `from`, so its first games already have a full rolling mean.
 */
export function progress(rows: GameRow[], metric: ProgressMetric, window = 20, from: number | null = null): { puuid: string; points: ProgressPoint[] }[] {
  const byAccount = Map.groupBy(rows, (r) => r.puuid);
  return [...byAccount.entries()].map(([puuid, list]) => {
    const values = list
      .map((r) => ({ t: r.start, matchId: r.matchId, championId: r.championId, win: r.win, value: metricOf(r, metric) }))
      .filter((p): p is Omit<ProgressPoint, "rolling"> => p.value !== null && Number.isFinite(p.value))
      .sort((a, b) => a.t - b.t);
    const size = Math.min(window, values.length);
    let sum = 0;
    const points = values.map((p, i) => {
      sum += p.value;
      if (i >= window) sum -= values[i - window].value;
      return { ...p, rolling: i >= size - 1 ? sum / Math.min(i + 1, window) : null };
    });
    // Games before `from` only feed the first rolling means: a period's line starts with its first game.
    return { puuid, points: from === null ? points : points.filter((p) => p.t >= from) };
  });
}

/** Mean of the first and of the last `n` games (halves when there are fewer than 2n); null below 10 games. */
export function firstVsLast(points: ProgressPoint[], n = 20): { n: number; first: number; last: number } | null {
  if (points.length < 10) return null;
  const size = Math.min(n, Math.floor(points.length / 2));
  const mean = (list: ProgressPoint[]) => list.reduce((s, p) => s + p.value, 0) / list.length;
  return { n: size, first: mean(points.slice(0, size)), last: mean(points.slice(-size)) };
}
