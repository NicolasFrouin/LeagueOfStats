import type { RuneGameDto, RuneStat } from "@los/shared";
import { int } from "./format.ts";

export interface Tally {
  key: string;
  games: number;
  wins: number;
}

export interface RunePageStat extends Tally {
  keystone: number;
  runes: number[];
  shards: number[];
}

export interface RuneSummary {
  games: number;
  keystones: (Tally & { id: number })[];
  /** Primary and secondary tree pairs. */
  trees: (Tally & { primary: number; sub: number })[];
  /** Every rune but the keystones. */
  runes: (Tally & { id: number })[];
  /** Offense, flex and defense rows. */
  shards: (Tally & { id: number })[][];
  /** Whole pages: the same six runes and three shards. */
  pages: RunePageStat[];
}

class Counter<T extends object> {
  private map = new Map<string, Tally & T>();
  add(key: string, win: boolean, extra: T) {
    const entry = this.map.get(key) ?? ({ key, games: 0, wins: 0, ...extra } as Tally & T);
    entry.games++;
    if (win) entry.wins++;
    this.map.set(key, entry);
  }
  list() {
    return [...this.map.values()].sort((a, b) => b.games - a.games || b.wins - a.wins);
  }
}

/** Rune stats over one player-game per row. */
export function runeSummary(games: RuneGameDto[]): RuneSummary {
  const keystones = new Counter<{ id: number }>();
  const trees = new Counter<{ primary: number; sub: number }>();
  const runes = new Counter<{ id: number }>();
  const shards = [0, 1, 2].map(() => new Counter<{ id: number }>());
  const pages = new Counter<{ keystone: number; runes: number[]; shards: number[] }>();

  for (const g of games) {
    keystones.add(String(g.keystone), g.win, { id: g.keystone });
    trees.add(`${g.primaryStyle}/${g.subStyle}`, g.win, { primary: g.primaryStyle, sub: g.subStyle });
    for (const id of g.runes.slice(1)) runes.add(String(id), g.win, { id });
    g.shards.forEach((id, row) => shards[row]?.add(String(id), g.win, { id }));
    pages.add([...g.runes, ...g.shards].join("-"), g.win, { keystone: g.keystone, runes: g.runes, shards: g.shards });
  }
  return {
    games: games.length,
    keystones: keystones.list(),
    trees: trees.list(),
    runes: runes.list(),
    shards: shards.map((s) => s.list()),
    pages: pages.list(),
  };
}

/** Runes whose time is a moment of the game rather than a length: 0:00 is a stack never filled, or boots never received. */
const MOMENTS = new Set([8304, 9103, 9104, 9105]);

export interface RuneResult {
  label: string;
  /** Null is a moment that never came. */
  value: string | null;
}

/** What a rune did in a game, line by line. */
export function runeResults(id: number, stats: RuneStat[] | undefined, vars: number[] | undefined): RuneResult[] {
  if (!stats || !vars) return [];
  return stats.flatMap(({ label, value }): RuneResult[] => {
    const at = (n: string) => vars[Number(n) - 1] ?? 0;
    // Riot's counters overflow now and then: a negative one says nothing.
    if ([...value.matchAll(/\{([123])\}/g)].some(([, n]) => at(n) < 0)) return [];
    // "{1}:{2}" is minutes and seconds, "{1}:{2}{3}" has the seconds digit by digit.
    if (/^\{1\}:\{2\}(\{3\})?$/.test(value)) {
      const seconds = value.endsWith("{3}") ? vars[1] * 10 + vars[2] : vars[1];
      if (MOMENTS.has(id) && vars[0] === 0 && seconds === 0) return [{ label, value: null }];
      return [{ label, value: `${vars[0]}:${String(seconds).padStart(2, "0")}` }];
    }
    return [{ label, value: value.replace(/\{([123])\}/g, (_, n) => int(at(n))) }];
  });
}
