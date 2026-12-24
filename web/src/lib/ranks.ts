import { ladderValue, RANKED_QUEUE_TYPES, type PlayerRank, type RankedQueueType } from "@los/shared";

/** The queue whose rank tells the level of a game: its own when it is ranked, Solo/Duo for every other one. */
export const rankedQueueOf = (queueId: number): RankedQueueType =>
  (RANKED_QUEUE_TYPES as Record<number, RankedQueueType | undefined>)[queueId] ?? "RANKED_SOLO_5x5";

/** A player's rank in that queue, or else in the other one; undefined when unranked. */
export const rankIn = (ranks: PlayerRank[], queue: RankedQueueType) => ranks.find((r) => r.queueType === queue) ?? ranks[0];

/** The average over the players ranked in that queue, as a ladder value: a rank from the other queue does not count. */
export function averageRank(players: (PlayerRank[] | null | undefined)[], queue: RankedQueueType): { value: number; ranked: number } | null {
  const values = players.flatMap((ranks) => ranks?.filter((r) => r.queueType === queue).map((r) => ladderValue(r.tier, r.division, r.lp)) ?? []);
  return values.length ? { value: Math.round(values.reduce((sum, v) => sum + v, 0) / values.length), ranked: values.length } : null;
}
