import { QUEUE_GROUPS, type GameRow, type ItemGameDto, type ItemKind } from "@los/shared";
import { builtItems } from "./items.ts";

/** Fewer games than this on either side say nothing about an item; games that weigh little count for less than one. */
const MIN_COMPARED = 8;
/** Beyond this many finished items, games are alike enough. */
const MOST_ITEMS = 4;

export interface Side {
  winRate: number;
  damagePerMin: number;
  kda: number;
}

export interface ItemImpact {
  itemId: number;
  /** Games with the item; those of them that have similar games without it, and these. */
  games: number;
  compared: number;
  others: number;
  /** Over the games compared only. */
  with: Side;
  without: Side;
  /** Whether the gap is wider than what luck usually does with that few games. */
  clear: { winRate: boolean; damagePerMin: boolean };
}

interface Game {
  row: GameRow;
  damagePerMin: number;
  built: Set<number>;
  /** Games of one kind compare with each other. */
  kind: string;
}

/** The same map and rules: damage in ARAM or URF is nothing like the Rift's. */
function modeOf(queueId: number) {
  const { ranked, normal, aram, urf } = QUEUE_GROUPS;
  if ([...ranked.queues, ...normal.queues].some((q) => q === queueId)) return "rift";
  if (aram.queues.some((q) => q === queueId)) return "aram";
  if (urf.queues.some((q) => q === queueId)) return "urf";
  return String(queueId);
}

const total = (weights: number[]) => weights.reduce((sum, w) => sum + w, 0);
const mean = (values: number[], weights: number[]) => values.reduce((sum, v, i) => sum + v * weights[i], 0) / total(weights);

function sideOf(games: Game[], weights: number[]): Side {
  const sum = (pick: (r: GameRow) => number) => games.reduce((s, g, i) => s + pick(g.row) * weights[i], 0);
  return {
    winRate: mean(games.map((g) => (g.row.win ? 1 : 0)), weights),
    damagePerMin: mean(games.map((g) => g.damagePerMin), weights),
    kda: sum((r) => r.kills + r.assists) / Math.max(1, sum((r) => r.deaths)),
  };
}

/** How many equal games would say as much as these. */
const sizeOf = (weights: number[]) => total(weights) ** 2 / total(weights.map((w) => w * w));
const variance = (values: number[], weights: number[]) => {
  const m = mean(values, weights);
  return mean(values.map((v) => (v - m) ** 2), weights);
};

/**
 * Each finished item, in the games where it was built next to similar ones where it was not: the same player on the same
 * champion, in the same mode, with as many finished items (a long game has more of everything, and a won one too). Both
 * sides give each kind of game the same weight, which its smaller side limits (Mantel-Haenszel): one lost game without an
 * item built in all the others does not speak for them. The most built first.
 */
export function itemImpact(items: ItemGameDto[], rows: GameRow[], kindOf: (itemId: number) => ItemKind | undefined): ItemImpact[] {
  const key = (g: { matchId: string; puuid: string }) => `${g.matchId}:${g.puuid}`;
  const byKey = new Map(rows.map((r) => [key(r), r]));
  const games = items.flatMap((g): Game[] => {
    const row = byKey.get(key(g));
    if (!row || !row.duration) return [];
    const built = builtItems(g, kindOf);
    return [{ row, built, damagePerMin: row.damage / (row.duration / 60), kind: [g.puuid, g.championId, modeOf(row.queueId), Math.min(MOST_ITEMS, built.size)].join(":") }];
  });
  const kinds = Map.groupBy(games, (g) => g.kind);

  return [...new Set(games.flatMap((g) => [...g.built]))]
    .flatMap((itemId): ItemImpact[] => {
      const mine: Game[] = [];
      const others: Game[] = [];
      const [mineWeights, othersWeights]: [number[], number[]] = [[], []];
      for (const kind of kinds.values()) {
        const [having, without] = [kind.filter((g) => g.built.has(itemId)), kind.filter((g) => !g.built.has(itemId))];
        if (!having.length || !without.length) continue;
        mine.push(...having);
        others.push(...without);
        mineWeights.push(...having.map(() => without.length / kind.length));
        othersWeights.push(...without.map(() => having.length / kind.length));
      }
      const [n, m] = mine.length ? [sizeOf(mineWeights), sizeOf(othersWeights)] : [0, 0];
      if (Math.min(n, m) < MIN_COMPARED) return [];
      const [a, b] = [sideOf(mine, mineWeights), sideOf(others, othersWeights)];
      // Twice the gap two halves of the same games would usually have.
      const wins = (a.winRate * n + b.winRate * m) / (n + m);
      const damage = (g: Game) => g.damagePerMin;
      const clearWins = Math.abs(a.winRate - b.winRate) > 2 * Math.sqrt(wins * (1 - wins) * (1 / n + 1 / m));
      const clearDamage = Math.abs(a.damagePerMin - b.damagePerMin) > 2 * Math.sqrt(variance(mine.map(damage), mineWeights) / n + variance(others.map(damage), othersWeights) / m);
      return [
        {
          itemId,
          games: games.filter((g) => g.built.has(itemId)).length,
          compared: mine.length,
          others: others.length,
          with: a,
          without: b,
          clear: { winRate: clearWins, damagePerMin: clearDamage },
        },
      ];
    })
    .sort((a, b) => b.games - a.games || a.itemId - b.itemId);
}
