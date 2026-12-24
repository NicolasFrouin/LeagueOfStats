import type { LiveGameDto } from "@los/shared";
import { describe, expect, test } from "bun:test";
import { openDb } from "../db/client.ts";
import { storeMatch } from "../ingest/store.ts";
import { RiotApiError, RiotAuthError } from "../riot/client.ts";
import { toLiveGame } from "../sync/engine.ts";
import { match, participant } from "../test/fixtures.ts";
import { Scout, type ScoutLookup } from "./scout.ts";

/** Two stored games: puuid-1 (yours) with puuid-2 and against puuid-6; the second one swaps puuid-6 to its team and loses. */
function seed() {
  const db = openDb(":memory:");
  storeMatch(db, { ...match(), metadata: { matchId: "EUW1_1", participants: [] } });
  const swapped = Array.from({ length: 10 }, (_, i) => {
    const pid = i + 1;
    // puuid-6 joins team 100 and puuid-3 goes to team 200; team 100 loses.
    const teamId = pid === 6 ? 100 : pid === 3 ? 200 : pid <= 5 ? 100 : 200;
    return participant(pid, { teamId, win: teamId === 200, championId: pid === 1 ? 1 : 20 + pid });
  });
  storeMatch(db, { ...match({ gameStartTimestamp: 1_700_100_000_000 }, swapped), metadata: { matchId: "EUW1_2", participants: [] } });
  return db;
}

const live: LiveGameDto = toLiveGame("puuid-1", {
  gameId: 9,
  gameMode: "CLASSIC",
  gameQueueConfigId: 420,
  gameStartTime: 0,
  gameLength: 0,
  participants: [
    { puuid: "puuid-1", championId: 1, teamId: 100, spell1Id: 4, spell2Id: 14, perks: { perkIds: [8005, 9111, 5008], perkStyle: 8000, perkSubStyle: 8100 } },
    { puuid: "puuid-2", championId: 2, teamId: 100 },
    { puuid: "puuid-6", championId: 6, teamId: 200 },
    { puuid: null, championId: 7, teamId: 200, bot: true },
  ],
  bannedChampions: [
    { championId: 51, teamId: 100, pickTurn: 1 },
    { championId: -1, teamId: 200, pickTurn: 2 },
  ],
});

describe("Scout", () => {
  test("adds ranks, mastery, shared history and champion records", async () => {
    const calls: string[] = [];
    const lookup: ScoutLookup = {
      async leagueEntries(_platform, puuid) {
        calls.push(`rank:${puuid}`);
        if (puuid === "puuid-6") throw new RiotAuthError("rejected", 403, "keyRejected");
        return [
          { queueType: "RANKED_SOLO_5x5", tier: "GOLD", rank: "II", leaguePoints: 54, wins: 30, losses: 25, hotStreak: false },
          { queueType: "CHERRY", tier: "", rank: "", leaguePoints: 0, wins: 1, losses: 1, hotStreak: false },
        ];
      },
      async championMastery(_platform, puuid, championId) {
        calls.push(`mastery:${puuid}`);
        return puuid === "puuid-2" ? null : { championId, championLevel: 7, championPoints: 52_000, lastPlayTime: 5 };
      },
    };
    const scout = new Scout(seed(), lookup);
    const { game, players } = await scout.scout(live, "euw1", ["puuid-1"]);
    const [me, ally, enemy, bot] = players;

    expect(game.bans).toEqual([{ championId: 51, teamId: 100 }]);
    expect(me.spell1Id).toBe(4);
    expect(me.runes).toEqual([8005, 9111, 5008]);
    expect(me.tracked).toBe(true);
    expect(me.ranks).toEqual([{ queueType: "RANKED_SOLO_5x5", tier: "GOLD", division: "II", lp: 54, wins: 30, losses: 25 }]);
    // Your own champion: both stored games on champion 1, one won.
    expect(me.champion).toEqual({ games: 2, wins: 1 });

    expect(ally.mastery).toEqual({ level: 0, points: 0, lastPlayTime: 0 });
    expect(ally.together).toEqual({ games: 2, wins: 1, last: 1_700_100_000_000 });
    expect(ally.against.games).toBe(0);
    // Champion 2 was in your team only in the first game.
    expect(ally.champion).toEqual({ games: 1, wins: 1 });

    expect(enemy.ranks).toBeNull();
    expect(enemy.together).toEqual({ games: 1, wins: 0, last: 1_700_100_000_000 });
    expect(enemy.against).toEqual({ games: 1, wins: 1, last: 1_700_000_060_000 });
    expect(enemy.champion).toEqual({ games: 1, wins: 1 });

    expect(bot.ranks).toBeNull();
    expect(bot.mastery).toBeNull();
    expect(calls.some((c) => c.includes("puuid-1") && c.startsWith("rank"))).toBe(true);
    expect(calls.filter((c) => c.startsWith("rank"))).toHaveLength(3);

    // Ranks are cached; the failed one is asked again.
    await scout.scout(live, "euw1", ["puuid-1"]);
    expect(calls.filter((c) => c.startsWith("rank"))).toEqual(["rank:puuid-1", "rank:puuid-2", "rank:puuid-6", "rank:puuid-6"]);
  });

  test("does not guess who plays with whom in Arena, where Riot puts everyone in one team", async () => {
    const lookup: ScoutLookup = { leagueEntries: async () => [], championMastery: async () => null };
    const arena: LiveGameDto = { ...live, gameMode: "CHERRY", queueId: 1750, participants: live.participants.map((p) => ({ ...p, teamId: 100 })) };
    const { players } = await new Scout(seed(), lookup).scout(arena, "euw1", ["puuid-1"]);
    expect(players.map((p) => p.champion)).toEqual([{ games: 2, wins: 1 }, null, null, null]);
    // What past games say of the player still holds.
    expect(players[1].together.games).toBe(2);
  });

  describe("ranks today, for a game already played", () => {
    const gold = [{ queueType: "RANKED_SOLO_5x5", tier: "GOLD", rank: "II", leaguePoints: 54, wins: 30, losses: 25, hotStreak: false }];

    test("asks once per player, and leaves out the ones Riot did not answer for", async () => {
      const calls: string[] = [];
      const scout = new Scout(
        seed(),
        {
          leagueEntries: async (_platform, puuid) => {
            calls.push(puuid);
            if (puuid === "b") throw new RiotApiError("400", 400);
            return puuid === "a" ? gold : [];
          },
          championMastery: async () => null,
        },
        () => 5,
      );
      const expected = { takenAt: 5, players: { a: [{ queueType: "RANKED_SOLO_5x5", tier: "GOLD", division: "II", lp: 54, wins: 30, losses: 25 }], c: [] } };
      expect(await scout.ranksNow("euw1", ["a", "b", "c"])).toEqual(expected);
      expect(await scout.ranksNow("euw1", ["a", "b", "c"])).toEqual(expected);
      expect(calls).toEqual(["a", "b", "c", "b"]);
      await expect(scout.ranksNow("euw1", ["b"])).rejects.toThrow("400");
    });

    test("gives up at once when Riot's limit has no room, counting what other pages are asking", async () => {
      let answer = () => {};
      const waiting = new Promise<void>((resolve) => (answer = resolve));
      const scout = new Scout(seed(), {
        hasRoom: (_platform, calls) => calls <= 3,
        leagueEntries: async () => {
          await waiting;
          return gold;
        },
        championMastery: async () => null,
      });
      const first = scout.ranksNow("euw1", ["a", "b"]);
      expect(await scout.ranksNow("euw1", ["c", "d"])).toBeNull();
      // Players already asked about cost nothing.
      const same = scout.ranksNow("euw1", ["a", "b", "c"]);
      answer();
      expect(Object.keys((await first)!.players)).toEqual(["a", "b"]);
      expect(Object.keys((await same)!.players)).toEqual(["a", "b", "c"]);
      expect(await scout.ranksNow("euw1", ["d", "e", "f"])).not.toBeNull();
    });
  });
});
