import { ladderParts, ladderValue } from "@los/shared";
import { describe, expect, test } from "bun:test";
import { openDb } from "./db/client.ts";
import { storeMatch } from "./ingest/store.ts";
import { lpDeltas, recordRank } from "./ranked.ts";
import { match, participant } from "./test/fixtures.ts";

const solo = (tier: string, rank: string, lp: number, wins: number, losses: number) => ({
  queueType: "RANKED_SOLO_5x5",
  tier,
  rank,
  leaguePoints: lp,
  wins,
  losses,
  hotStreak: false,
});

function playRanked(db: ReturnType<typeof openDb>, matchId: string, start: number) {
  const players = Array.from({ length: 10 }, (_, i) => participant(i + 1));
  const m = match({ gameStartTimestamp: start, queueId: 420 }, players);
  m.metadata.matchId = matchId;
  storeMatch(db, m);
}

describe("ladder", () => {
  test("puts every rank on one scale, promotions included", () => {
    expect(ladderValue("GOLD", "II", 54)).toBe(3 * 400 + 200 + 54);
    expect(ladderValue("PLATINUM", "IV", 0) - ladderValue("GOLD", "I", 90)).toBe(10);
    expect(ladderValue("MASTER", "I", 120)).toBe(2800 + 120);
    expect(ladderParts(ladderValue("EMERALD", "III", 75))).toEqual({ tier: "EMERALD", division: "III", lp: 75 });
    expect(ladderParts(ladderValue("GRANDMASTER", "I", 340))).toEqual({ tier: "MASTER", division: null, lp: 340 });
  });
});

describe("LP per game", () => {
  test("attributes the change to the game a snapshot follows", () => {
    const db = openDb(":memory:");
    recordRank(db, "puuid-1", [solo("GOLD", "II", 50, 10, 10)], { now: 1 });
    playRanked(db, "EUW1_10", 100);
    recordRank(db, "puuid-1", [solo("GOLD", "II", 71, 11, 10)], { afterMatch: true, now: 2 });
    playRanked(db, "EUW1_11", 200);
    recordRank(db, "puuid-1", [solo("GOLD", "III", 90, 11, 11)], { afterMatch: true, now: 3 });

    const deltas = lpDeltas(db, ["puuid-1"]);
    expect(deltas.get("puuid-1:EUW1_10")).toBe(21);
    // Demoted from Gold II 71 LP to Gold III 90 LP: 81 LP lost.
    expect(deltas.get("puuid-1:EUW1_11")).toBe(-81);
  });

  test("gives no number when several games happened between two snapshots", () => {
    const db = openDb(":memory:");
    recordRank(db, "puuid-1", [solo("GOLD", "II", 50, 10, 10)], { now: 1 });
    playRanked(db, "EUW1_20", 100);
    playRanked(db, "EUW1_21", 200);
    recordRank(db, "puuid-1", [solo("GOLD", "II", 90, 12, 10)], { afterMatch: true, now: 2 });
    expect(lpDeltas(db, ["puuid-1"]).size).toBe(0);
  });

  test("gives no number for a snapshot not taken right after a game", () => {
    const db = openDb(":memory:");
    recordRank(db, "puuid-1", [solo("GOLD", "II", 50, 10, 10)], { now: 1 });
    playRanked(db, "EUW1_30", 100);
    recordRank(db, "puuid-1", [solo("GOLD", "II", 70, 11, 10)], { now: 2 });
    expect(lpDeltas(db, ["puuid-1"]).size).toBe(0);
  });

  test("stores nothing when the rank did not change", () => {
    const db = openDb(":memory:");
    recordRank(db, "puuid-1", [solo("GOLD", "II", 50, 10, 10)], { now: 1 });
    recordRank(db, "puuid-1", [solo("GOLD", "II", 50, 10, 10)], { now: 2 });
    const count = db.$client.query("SELECT COUNT(*) AS n FROM rank_snapshots").get() as { n: number };
    expect(count.n).toBe(1);
  });
});
