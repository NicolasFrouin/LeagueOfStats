import type { ItemGameDto, ItemKind } from "@los/shared";

/** Purchases made before this many seconds are the starting items. */
export const START_SECONDS = 90;
/** First finished item timing buckets, in minutes: [from, to). */
export const TIMING_BUCKETS: [number, number][] = [
  [0, 10],
  [10, 12],
  [12, 14],
  [14, 16],
  [16, Infinity],
];

export interface ItemStat {
  itemId: number;
  games: number;
  wins: number;
  /** Mean purchase time in seconds, over the games with a timeline; null without any. */
  at: number | null;
}

export interface StartStat {
  key: string;
  items: { itemId: number; count: number }[];
  games: number;
  wins: number;
}

export interface ItemSummary {
  games: number;
  /** Games with a timeline: the only ones with purchase times and order. */
  timed: number;
  built: ItemStat[];
  first: ItemStat[];
  boots: ItemStat[];
  starts: StartStat[];
  /** 1st, 2nd and 3rd finished item: mean time in seconds and how many games got there. */
  milestones: { at: number | null; reached: number }[];
  finishedPerGame: number | null;
  timing: { from: number; to: number; games: number; wins: number }[];
}

class Tally {
  private map = new Map<number, { games: number; wins: number; times: number[] }>();
  add(itemId: number, win: boolean, at: number | null) {
    const entry = this.map.get(itemId) ?? { games: 0, wins: 0, times: [] };
    entry.games++;
    if (win) entry.wins++;
    if (at !== null) entry.times.push(at);
    this.map.set(itemId, entry);
  }
  list(): ItemStat[] {
    return [...this.map.entries()]
      .map(([itemId, e]) => ({ itemId, games: e.games, wins: e.wins, at: e.times.length ? mean(e.times) : null }))
      .sort((a, b) => b.games - a.games || b.wins - a.wins);
  }
}

const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;

/** Each item once per game, at its first purchase. */
function firstOf(buys: [number, number][], keep: (id: number) => boolean) {
  const seen = new Map<number, number>();
  for (const [id, at] of buys) if (keep(id) && !seen.has(id)) seen.set(id, at);
  return [...seen.entries()];
}

/** The finished items of a game, sold ones included; without a timeline, those left at the end. */
export const builtItems = (g: ItemGameDto, kindOf: (itemId: number) => ItemKind | undefined) =>
  new Set((g.buys ? g.buys.map(([id]) => id) : g.items).filter((id) => kindOf(id) === "legendary"));

/**
 * Item stats over one player-game per row: two tracked accounts in the same game each count with their own build.
 * Without a timeline, a game still counts its final inventory, but has no times, order or starting items.
 */
export function itemSummary(games: ItemGameDto[], kindOf: (itemId: number) => ItemKind | undefined): ItemSummary {
  const built = new Tally();
  const first = new Tally();
  const boots = new Tally();
  const starts = new Map<string, StartStat>();
  const milestones = [[], [], []] as number[][];
  const timing = TIMING_BUCKETS.map(([from, to]) => ({ from, to, games: 0, wins: 0 }));
  let timed = 0;
  let finished = 0;

  const isLegendary = (id: number) => kindOf(id) === "legendary";
  const isBoots = (id: number) => kindOf(id) === "boots";

  for (const g of games) {
    finished += g.items.filter(isLegendary).length;
    if (!g.buys) {
      for (const id of new Set(g.items.filter(isLegendary))) built.add(id, g.win, null);
      for (const id of new Set(g.items.filter(isBoots))) boots.add(id, g.win, null);
      continue;
    }
    timed++;
    const legendaries = firstOf(g.buys, isLegendary);
    for (const [id, at] of legendaries) built.add(id, g.win, at);
    for (const [id, at] of firstOf(g.buys, isBoots)) boots.add(id, g.win, at);
    legendaries.slice(0, 3).forEach(([, at], i) => milestones[i].push(at));
    if (legendaries[0]) {
      const [id, at] = legendaries[0];
      first.add(id, g.win, at);
      const bucket = timing.find((b) => at / 60 >= b.from && at / 60 < b.to)!;
      bucket.games++;
      if (g.win) bucket.wins++;
    }

    const counts = new Map<number, number>();
    for (const [id, at] of g.buys) if (at < START_SECONDS) counts.set(id, (counts.get(id) ?? 0) + 1);
    if (counts.size) {
      const items = [...counts.entries()].sort(([a], [b]) => a - b).map(([itemId, count]) => ({ itemId, count }));
      const key = items.map((i) => `${i.itemId}x${i.count}`).join("+");
      const entry = starts.get(key) ?? { key, items, games: 0, wins: 0 };
      entry.games++;
      if (g.win) entry.wins++;
      starts.set(key, entry);
    }
  }

  return {
    games: games.length,
    timed,
    built: built.list(),
    first: first.list(),
    boots: boots.list(),
    starts: [...starts.values()].sort((a, b) => b.games - a.games),
    milestones: milestones.map((times) => ({ at: times.length ? mean(times) : null, reached: times.length })),
    finishedPerGame: games.length ? finished / games.length : null,
    timing,
  };
}
