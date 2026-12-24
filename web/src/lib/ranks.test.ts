import { ladderValue, type PlayerRank } from "@los/shared";
import { describe, expect, test } from "bun:test";
import { averageRank, rankedQueueOf, rankIn } from "./ranks.ts";

const rank = (queueType: string, tier: string, division: string, lp: number): PlayerRank => ({ queueType, tier, division, lp, wins: 1, losses: 1 });
const SOLO = "RANKED_SOLO_5x5";
const FLEX = "RANKED_FLEX_SR";

describe("ranks", () => {
  test("a ranked game goes by its own queue, any other by Solo/Duo", () => {
    expect([420, 440, 400, 450].map(rankedQueueOf)).toEqual([SOLO, FLEX, SOLO, SOLO]);
  });

  test("a player without a rank in the queue shows the other one", () => {
    const solo = rank(SOLO, "GOLD", "II", 10);
    const flex = rank(FLEX, "SILVER", "I", 5);
    expect(rankIn([solo, flex], FLEX)).toBe(flex);
    expect(rankIn([solo], FLEX)).toBe(solo);
    expect(rankIn([], SOLO)).toBeUndefined();
  });

  test("the average only counts the players ranked in that queue", () => {
    const team = [[rank(SOLO, "GOLD", "IV", 0)], [rank(SOLO, "PLATINUM", "IV", 50), rank(FLEX, "IRON", "IV", 0)], [rank(FLEX, "IRON", "IV", 0)], [], null, undefined];
    expect(averageRank(team, SOLO)).toEqual({ value: ladderValue("GOLD", "II", 25), ranked: 2 });
    expect(averageRank([[], null], SOLO)).toBeNull();
  });
});
