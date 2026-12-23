import {
  mean,
  METRICS,
  metricAverage,
  metricsOf,
  metricValue,
  MIN_CHAMPION_GAMES,
  PARTS,
  PERFORMANCE_GROUPS,
  type Metric,
  type OthersDto,
  type Parts,
  type PerformanceGroup,
  type PerformanceRow,
  type Position,
  type Standing,
} from "@los/shared";
import type { Db } from "./db/client.ts";
import { extractedVersion } from "./ingest/upgrade.ts";

/** The columns of `participants p JOIN matches m` a PerformanceRow is read from. */
export const PERFORMANCE_COLUMNS = `
  m.game_duration AS duration, p.kills, p.deaths, p.assists, p.kp, p.damage_share AS damageShare, p.damage, p.time_dead AS timeDead,
  p.cs, p.gold, p.cs10, p.xp10, p.gold10, p.gold15, p.vision, p.wards_placed AS wardsPlaced, p.wards_killed AS wardsKilled,
  p.control_wards AS controlWards, p.objective_damage AS objectiveDamage, p.cc_time AS ccTime, p.heal_shield AS healShield`;

/** Only the full games of Summoner's Rift compare: Swiftplay and URF give gold and levels at another pace. */
export const COMPARABLE = "m.map_id = 11 AND m.game_mode = 'CLASSIC' AND m.is_remake = 0 AND p.position != ''";

export const partsOf = (row: PerformanceRow, role: Position): Partial<Record<Metric, Parts>> =>
  Object.fromEntries(PERFORMANCE_GROUPS.flatMap((group) => metricsOf(role)[group]).map((metric) => [metric, PARTS[metric](row)]));

/** Share of the sorted values below `value`, ties counting for half, from 0 to 100. */
export function percentile(sorted: ArrayLike<number>, value: number): number {
  const bound = (after: boolean) => {
    let lo = 0;
    let hi = sorted.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (sorted[mid] < value || (after && sorted[mid] === value)) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  return sorted.length ? (50 * (bound(false) + bound(true))) / sorted.length : 50;
}

/** The other players' games in a role, or on one champion in it, sorted on each measure. */
export class Others {
  readonly dto: OthersDto;
  private readonly role: Position;
  private readonly sorted = new Map<Metric, Float64Array>();
  /** The same games by the mean of their percentiles in each group: a game's rank among them is its score. */
  private readonly groups = new Map<PerformanceGroup, Float64Array>();
  private readonly overall: Float64Array;

  constructor(role: Position, rows: PerformanceRow[]) {
    this.role = role;
    const games = rows.map((row) => partsOf(row, role));
    const average: OthersDto["average"] = {};
    for (const metric of METRICS) {
      const parts = games.map((g) => g[metric] ?? null).filter((x) => x !== null);
      if (!parts.length) continue;
      average[metric] = metricAverage(parts)!;
      this.sorted.set(metric, Float64Array.from(parts, (x) => metricValue(x)!).sort());
    }
    this.dto = { games: rows.length, average };
    const metrics = games.map((g) => this.percentiles(g));
    for (const group of PERFORMANCE_GROUPS) this.groups.set(group, Float64Array.from(metrics.map((m) => this.raw(m, group)).filter((v) => v !== null)).sort());
    this.overall = Float64Array.from(metrics.map((m) => mean(Object.values(this.scores(m)))).filter((v) => v !== null)).sort();
  }

  private percentiles(values: Partial<Record<Metric, Parts>>): Standing["metrics"] {
    const result: Standing["metrics"] = {};
    for (const [metric, sorted] of this.sorted) {
      const value = metricValue(values[metric] ?? null);
      if (value !== null) result[metric] = percentile(sorted, value);
    }
    return result;
  }

  private raw = (metrics: Standing["metrics"], group: PerformanceGroup) => mean(metricsOf(this.role)[group].map((metric) => metrics[metric]));

  private scores(metrics: Standing["metrics"]): Standing["groups"] {
    const result: Standing["groups"] = {};
    for (const [group, sorted] of this.groups) {
      const raw = this.raw(metrics, group);
      if (raw !== null) result[group] = percentile(sorted, raw);
    }
    return result;
  }

  /** Where a game stands among these. */
  standing(values: Partial<Record<Metric, Parts>>): Standing {
    const metrics = this.percentiles(values);
    const groups = this.scores(metrics);
    const raw = mean(Object.values(groups));
    return { metrics, groups, overall: raw === null ? null : percentile(this.overall, raw) };
  }
}

interface Snapshot {
  key: string;
  extracted: number;
  takenAt: number;
  others: Map<string, Others>;
}
const snapshots = new WeakMap<Db, Snapshot>();
/** A few more games hardly move thousands: they join the comparison at the next refresh. */
const REFRESH_MS = 10 * 60_000;

/**
 * The games to compare with, from everyone met in the stored games, the followed accounts left out. Kept in memory: a
 * role is thousands of games to sort. Only averages and ranks ever leave the server, so every stored game may count,
 * whoever is asking.
 */
export function othersOf(db: Db, role: Position, championId: number | null = null): Others {
  const extracted = extractedVersion(db);
  let snapshot = snapshots.get(db);
  const stale = !snapshot || snapshot.extracted !== extracted || Date.now() - snapshot.takenAt > REFRESH_MS;
  if (!snapshot || stale) {
    const { n } = db.$client.query("SELECT COUNT(*) AS n FROM matches").get() as { n: number };
    const key = `${extracted}:${n}`;
    snapshot = { key, extracted, takenAt: Date.now(), others: snapshot?.key === key ? snapshot.others : new Map() };
    snapshots.set(db, snapshot);
  }
  const id = `${role}:${championId ?? ""}`;
  let others = snapshot.others.get(id);
  if (!others) {
    const rows = db.$client
      .query(
        `SELECT ${PERFORMANCE_COLUMNS} FROM participants p JOIN matches m ON m.match_id = p.match_id
         WHERE ${COMPARABLE} AND p.position = ? ${championId === null ? "" : "AND p.champion_id = ?"} AND p.puuid NOT IN (SELECT puuid FROM accounts)`,
      )
      .all(...(championId === null ? [role] : [role, championId])) as PerformanceRow[];
    others = new Others(role, rows);
    snapshot.others.set(id, others);
  }
  return others;
}

/** The same, or null when too few others played the champion there. */
export const enough = (others: Others) => (others.dto.games >= MIN_CHAMPION_GAMES ? others : null);
