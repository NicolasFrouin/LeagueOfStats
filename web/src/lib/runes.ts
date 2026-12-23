import type { RuneGameDto, RuneStat, StaticDataDto } from "@los/shared";
import { clock, int, one } from "./format.ts";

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

/** "{1}:{2}" is minutes and seconds, "{1}:{2}{3}" has the seconds digit by digit. */
const isTime = (value: string) => /^\{1\}:\{2\}(\{3\})?$/.test(value);
const secondsOf = (value: string, [minutes = 0, a = 0, b = 0]: number[]) => minutes * 60 + (value.endsWith("{3}") ? a * 10 + b : a);
const used = (value: string) => [...value.matchAll(/\{([123])\}/g)].map(([, n]) => Number(n) - 1);
const fill = (value: string, write: (index: number) => string) => value.replace(/\{([123])\}/g, (_, n) => write(Number(n) - 1));

/** Riot's counters overflow now and then: a negative one says nothing. */
const readable = (value: string, vars: number[] | undefined): vars is number[] => !!vars?.length && used(value).every((i) => (vars[i] ?? 0) >= 0);

function write(id: number, value: string, vars: number[]): string | null {
  if (!isTime(value)) return fill(value, (i) => int(vars[i] ?? 0));
  const seconds = secondsOf(value, vars);
  return MOMENTS.has(id) && !seconds ? null : clock(seconds);
}

/** What a rune did in a game, line by line. */
export function runeResults(id: number, stats: RuneStat[] | undefined, vars: number[] | undefined): RuneResult[] {
  return (stats ?? []).filter(({ value }) => readable(value, vars)).map(({ label, value }) => ({ label, value: write(id, value, vars!) }));
}

export interface RuneAverage {
  label: string;
  /** Per game with the rune; for a moment, per game where it came. Null when it never did. */
  average: string | null;
  /** The share of games where a moment came; null for what every game has. */
  reached: number | null;
  /** The largest, or the earliest moment. */
  best: { value: string; matchId: string; puuid: string } | null;
}

export interface RuneAverages {
  id: number;
  games: number;
  lines: RuneAverage[];
}

/** 14.3 stacks, but 1,040 health. */
const mean = (total: number, n: number) => {
  const v = total / n;
  return v < 100 && !Number.isInteger(v) ? one(v) : int(v);
};

/** What each rune does per game, the most played first; runes nothing is counted for are left out. */
export function runeAverages(games: RuneGameDto[], runes: StaticDataDto["runes"]): RuneAverages[] {
  const played = new Map<number, { vars: number[]; game: RuneGameDto }[]>();
  for (const game of games) {
    game.runes.forEach((id, i) => {
      if (!game.runeVars[i]?.length) return;
      if (!played.has(id)) played.set(id, []);
      played.get(id)!.push({ vars: game.runeVars[i], game });
    });
  }
  return [...played]
    .map(([id, all]) => ({
      id,
      games: all.length,
      lines: (runes[id]?.stats ?? []).flatMap(({ label, value }): RuneAverage[] => {
        const known = all.filter((x) => readable(value, x.vars));
        if (!known.length) return [];
        const time = isTime(value);
        const moment = time && MOMENTS.has(id);
        const size = (vars: number[]) => (time ? secondsOf(value, vars) : (vars[used(value)[0]] ?? 0));
        const came = moment ? known.filter((x) => size(x.vars) > 0) : known;
        if (!came.length) return [{ label, average: null, reached: 0, best: null }];
        const top = came.reduce((best, x) => ((moment ? size(x.vars) < size(best.vars) : size(x.vars) > size(best.vars)) ? x : best));
        const total = (i: number) => came.reduce((sum, x) => sum + (x.vars[i] ?? 0), 0);
        return [
          {
            label,
            average: time ? clock(Math.round(came.reduce((sum, x) => sum + size(x.vars), 0) / came.length)) : fill(value, (i) => mean(total(i), came.length)),
            reached: moment ? came.length / known.length : null,
            best: { value: write(id, value, top.vars)!, matchId: top.game.matchId, puuid: top.game.puuid },
          },
        ];
      }),
    }))
    .filter((r) => r.lines.length)
    .sort((a, b) => b.games - a.games);
}
