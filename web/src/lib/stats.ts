import type { GameRow } from "@los/shared";

export interface Summary {
  /** Distinct games: a game two tracked accounts played together counts once. */
  games: number;
  /** One per account per game: what per-player averages (KDA, CS...) are computed over. */
  results: number;
  wins: number;
  losses: number;
  winRate: number;
  kills: number;
  deaths: number;
  assists: number;
  kda: number;
  /** Arena has no minions nor wards: its games are left out of these two, null when there are no others. */
  csPerMin: number | null;
  goldPerMin: number;
  damagePerMin: number;
  visionPerMin: number | null;
  kp: number;
  damageShare: number;
  seconds: number;
  pentaKills: number;
  goldDiff10: number | null;
  csDiff10: number | null;
  xpDiff10: number | null;
  /** Over the games that reached 15 minutes. */
  goldDiff15: number | null;
  lastPlayed: number;
  /** Share of games with a role quest where it was completed. */
  questRate: number | null;
  /** Average completion time, ms into the game. */
  questAt: number | null;
  /** Average of (own completion − lane opponent's), ms; negative is faster. */
  questVsOpponent: number | null;
}

const avg = (values: number[]) => (values.length ? values.reduce((s, v) => s + v, 0) / values.length : 0);

/** Each game once, keeping the first row (rows come newest first; a shared game keeps its first account's result). */
export function distinctGames<T extends { matchId: string }>(rows: T[]): T[] {
  const seen = new Set<string>();
  return rows.filter((r) => !seen.has(r.matchId) && (seen.add(r.matchId), true));
}

export function summarize(rows: GameRow[]): Summary {
  const distinct = distinctGames(rows);
  const games = distinct.length;
  const results = rows.length;
  const wins = distinct.filter((r) => r.win).length;
  const minutes = rows.reduce((s, r) => s + r.duration, 0) / 60 || 1;
  const sum = (pick: (r: GameRow) => number) => rows.reduce((s, r) => s + pick(r), 0);
  const farmed = rows.filter((r) => r.placement === null);
  const perFarmedMinute = (pick: (r: GameRow) => number) => (farmed.length ? farmed.reduce((s, r) => s + pick(r), 0) / (farmed.reduce((s, r) => s + r.duration, 0) / 60 || 1) : null);
  const kills = sum((r) => r.kills);
  const deaths = sum((r) => r.deaths);
  const assists = sum((r) => r.assists);
  const lane = rows.filter((r) => r.goldDiff10 !== null);
  const lane15 = rows.filter((r) => r.goldDiff15 !== null);
  const quests = rows.filter((r) => r.questDone !== null);
  const timed = rows.filter((r) => r.questAt !== null);
  const raced = timed.filter((r) => r.opponentQuestAt !== null);
  return {
    games,
    results,
    wins,
    losses: games - wins,
    winRate: games ? wins / games : 0,
    kills: results ? kills / results : 0,
    deaths: results ? deaths / results : 0,
    assists: results ? assists / results : 0,
    kda: deaths ? (kills + assists) / deaths : kills + assists,
    csPerMin: perFarmedMinute((r) => r.cs),
    goldPerMin: sum((r) => r.gold) / minutes,
    damagePerMin: sum((r) => r.damage) / minutes,
    visionPerMin: perFarmedMinute((r) => r.vision),
    kp: avg(rows.map((r) => r.kp)),
    damageShare: avg(rows.map((r) => r.damageShare)),
    seconds: distinct.reduce((s, r) => s + r.duration, 0),
    pentaKills: sum((r) => r.pentaKills),
    goldDiff10: lane.length ? avg(lane.map((r) => r.goldDiff10!)) : null,
    csDiff10: lane.length ? avg(lane.map((r) => r.csDiff10!)) : null,
    xpDiff10: lane.length ? avg(lane.map((r) => r.xpDiff10!)) : null,
    goldDiff15: lane15.length ? avg(lane15.map((r) => r.goldDiff15!)) : null,
    lastPlayed: rows.reduce((m, r) => Math.max(m, r.start), 0),
    questRate: quests.length ? quests.filter((r) => r.questDone).length / quests.length : null,
    questAt: timed.length ? avg(timed.map((r) => r.questAt!)) : null,
    questVsOpponent: raced.length ? avg(raced.map((r) => r.questAt! - r.opponentQuestAt!)) : null,
  };
}

export function groupSummaries<K>(rows: GameRow[], key: (r: GameRow) => K | null): { key: K; summary: Summary; rows: GameRow[] }[] {
  const groups = new Map<K, GameRow[]>();
  for (const r of rows) {
    const k = key(r);
    if (k === null) continue;
    const list = groups.get(k);
    if (list) list.push(r);
    else groups.set(k, [r]);
  }
  return [...groups.entries()]
    .map(([k, list]) => ({ key: k, summary: summarize(list), rows: list }))
    .sort((a, b) => b.summary.games - a.summary.games);
}

export interface TimeBucket {
  start: number;
  wins: number;
  losses: number;
  seconds: number;
}

function startOfDay(ms: number) {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d;
}

function startOfWeek(ms: number) {
  const d = startOfDay(ms);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
}

/** Games per day (spans up to ~10 weeks) or per week, with empty buckets filled in so gaps show. */
/** Games per day (up to 70 days) or per week, over the period: up to now, or up to `to` (excluded) when zoomed in. */
export function timeBuckets(all: GameRow[], period: { from: number | null; to: number | null }): { unit: "day" | "week"; buckets: TimeBucket[] } {
  const rows = distinctGames(all);
  if (!rows.length) return { unit: "day", buckets: [] };
  const first = period.from ?? Math.min(...rows.map((r) => r.start));
  const last = period.to !== null ? Math.min(period.to - 1, Date.now()) : Date.now();
  const unit = last - first <= 70 * 86_400_000 ? "day" : "week";
  const floor = unit === "day" ? startOfDay : startOfWeek;
  const buckets = new Map<number, TimeBucket>();
  for (let d = floor(first); d.getTime() <= last; unit === "day" ? d.setDate(d.getDate() + 1) : d.setDate(d.getDate() + 7)) {
    buckets.set(d.getTime(), { start: d.getTime(), wins: 0, losses: 0, seconds: 0 });
  }
  for (const r of rows) {
    const b = buckets.get(floor(r.start).getTime());
    if (!b) continue;
    if (r.win) b.wins++;
    else b.losses++;
    b.seconds += r.duration;
  }
  return { unit, buckets: [...buckets.values()] };
}

/**
 * Win rate over the last `window` games, at each game (oldest first). With `from`, the games before it only feed the
 * first windows, and the points kept are numbered from 1.
 */
export function rollingWinRate(rows: GameRow[], window = 20, from: number | null = null) {
  const sorted = distinctGames(rows).sort((a, b) => a.start - b.start);
  const points: { t: number; winRate: number; index: number }[] = [];
  let wins = 0;
  sorted.forEach((r, i) => {
    wins += r.win ? 1 : 0;
    if (i >= window) wins -= sorted[i - window].win ? 1 : 0;
    if (i >= Math.min(window, sorted.length) - 1) points.push({ t: r.start, winRate: wins / Math.min(i + 1, window), index: i + 1 });
  });
  if (from === null) return points;
  return points.filter((p) => p.t >= from).map((p, i) => ({ ...p, index: i + 1 }));
}

/** 7 x 24 grid (Monday first) of games and wins by local start time. */
export function hourWeekday(rows: GameRow[]) {
  const grid = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => ({ games: 0, wins: 0 })));
  for (const r of distinctGames(rows)) {
    const d = new Date(r.start);
    const cell = grid[(d.getDay() + 6) % 7][d.getHours()];
    cell.games++;
    if (r.win) cell.wins++;
  }
  return grid;
}

/** Games per local day, keyed by midnight timestamp. */
export function perDay(rows: GameRow[]) {
  const days = new Map<number, { games: number; wins: number; seconds: number }>();
  for (const r of distinctGames(rows)) {
    const key = startOfDay(r.start).getTime();
    const day = days.get(key) ?? { games: 0, wins: 0, seconds: 0 };
    day.games++;
    if (r.win) day.wins++;
    day.seconds += r.duration;
    days.set(key, day);
  }
  return days;
}

export interface Session {
  puuid: string;
  start: number;
  end: number;
  games: GameRow[];
}

/** Back-to-back games of one account; a break longer than `gapMinutes` starts a new session. */
export function sessions(rows: GameRow[], gapMinutes = 45): Session[] {
  const byAccount = Map.groupBy([...rows].sort((a, b) => a.start - b.start), (r) => r.puuid);
  const result: Session[] = [];
  for (const [puuid, list] of byAccount) {
    let current: Session | null = null;
    for (const r of list) {
      if (current && r.start - current.end <= gapMinutes * 60_000) {
        current.games.push(r);
        current.end = r.start + r.duration * 1000;
      } else {
        current = { puuid, start: r.start, end: r.start + r.duration * 1000, games: [r] };
        result.push(current);
      }
    }
  }
  return result.sort((a, b) => b.start - a.start);
}

/** Win rate of the Nth game of a session (the last bucket gathers N and above). */
export function winRateBySessionGame(list: Session[], maxIndex = 6) {
  const buckets = Array.from({ length: maxIndex }, (_, i) => ({ index: i + 1, games: 0, wins: 0 }));
  for (const s of list) {
    s.games.forEach((g, i) => {
      const b = buckets[Math.min(i, maxIndex - 1)];
      b.games++;
      if (g.win) b.wins++;
    });
  }
  return buckets;
}

/** Win rate of the game right after a win, and right after a loss, within a session. */
export function afterResult(list: Session[]) {
  const afterWin = { games: 0, wins: 0 };
  const afterLoss = { games: 0, wins: 0 };
  for (const s of list) {
    for (let i = 1; i < s.games.length; i++) {
      const target = s.games[i - 1].win ? afterWin : afterLoss;
      target.games++;
      if (s.games[i].win) target.wins++;
    }
  }
  return { afterWin, afterLoss };
}

export function streaks(rows: GameRow[]) {
  const sorted = distinctGames(rows).sort((a, b) => a.start - b.start);
  let longestWin = 0;
  let longestLoss = 0;
  let run = 0;
  let last: boolean | null = null;
  for (const r of sorted) {
    run = r.win === last ? run + 1 : 1;
    last = r.win;
    if (r.win) longestWin = Math.max(longestWin, run);
    else longestLoss = Math.max(longestLoss, run);
  }
  return { longestWin, longestLoss, current: last === null ? 0 : last ? run : -run };
}
