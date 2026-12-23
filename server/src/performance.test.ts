import { gradeOf, metricAverage, metricsOf, metricValue, PARTS, type PerformanceRow } from "@los/shared";
import { describe, expect, test } from "bun:test";
import { parseFilters } from "./api/filters.ts";
import { championPerformance, matchPerformance } from "./api/queries/index.ts";
import { openDb } from "./db/client.ts";
import { accounts } from "./db/schema.ts";
import { storeMatch } from "./ingest/store.ts";
import { othersOf, percentile } from "./performance.ts";
import { match, participant, timeline } from "./test/fixtures.ts";
import type { MatchDto, ParticipantDto } from "./riot/types.ts";

const start = Date.UTC(2026, 0, 1);

/** Player 1 (champion 1, top) is followed. Player 6 is the other top laner, on `rival`; their kills go from 0 up, game after game. */
function setup(games: number, { rival = 1, info = {}, mine = {} }: { rival?: number; info?: Partial<MatchDto["info"]>; mine?: Partial<ParticipantDto> } = {}) {
  const db = openDb(":memory:");
  db.insert(accounts).values({ puuid: "puuid-1", gameName: "Me", tagLine: "EUW", platform: "euw1", color: "s1", addedAt: 1 }).run();
  for (let i = 0; i < games; i++) {
    const players = Array.from({ length: 10 }, (_, n) => participant(n + 1, { damageDealtToObjectives: 3_000, timeCCingOthers: 10, totalHealsOnTeammates: 100, totalDamageShieldedOnTeammates: 50 }));
    Object.assign(players[0], mine);
    Object.assign(players[5], { championId: rival, kills: i, assists: 0, deaths: 1 });
    const m = match({ gameStartTimestamp: start + i * 3_600_000, ...info }, players);
    m.metadata.matchId = `EUW1_${i}`;
    storeMatch(db, m, timeline());
  }
  return db;
}
const mine = parseFilters({}, ["puuid-1"]);

describe("percentile", () => {
  test("is the share of games below, a tie counting for half", () => {
    expect(percentile([1, 2, 3, 4], 5)).toBe(100);
    expect(percentile([1, 2, 3, 4], 0)).toBe(0);
    expect(percentile([1, 2, 3, 4], 2)).toBe(37.5);
    expect(percentile([7, 7, 7], 7)).toBe(50);
    // Nobody to compare with says nothing.
    expect(percentile([], 3)).toBe(50);
  });
});

describe("grades", () => {
  test("go from S+ down to D-, an average game being a B", () => {
    expect([100, 97, 96.9, 50, 3, 2, 0].map(gradeOf)).toEqual(["S+", "S+", "S", "B", "D", "D-", "D-"]);
  });
});

describe("measures", () => {
  const row = { duration: 1200, kills: 5, deaths: 0, assists: 3, timeDead: 0, cc: 0 } as unknown as PerformanceRow;

  test("a game without a death has the KDA of one death; several games share their deaths", () => {
    expect(metricValue(PARTS.kda(row))).toBe(8);
    expect(metricAverage([PARTS.kda(row), PARTS.kda({ ...row, kills: 1, assists: 1, deaths: 5 })])).toBe(2);
  });

  test("what a game does not have is left out, not zero", () => {
    expect(PARTS.objectiveDamage({ ...row, objectiveDamage: null })).toBeNull();
    expect(metricAverage([null, [10, 1], null])).toBe(10);
    expect(metricAverage([null])).toBeNull();
  });

  test("supports are measured on what they are there for", () => {
    expect(metricsOf("UTILITY").combat).toContain("healShield");
    expect(metricsOf("UTILITY").income).not.toContain("csPerMin");
    expect(metricsOf("TOP").combat).not.toContain("healShield");
  });
});

describe("othersOf", () => {
  test("counts the role's other players, without the followed accounts", () => {
    const others = othersOf(setup(5), "TOP");
    expect(others.dto.games).toBe(5);
    // 0 to 4 kills over one death each: the followed player's 2/2/4 would have moved it.
    expect(others.dto.average.kda).toBe(2);
    expect(others.dto.average.objectiveDamage).toBe(100);
  });

  test("ranks a better game higher, on the measure, its group and overall", () => {
    const db = setup(5);
    const [first, last] = ["EUW1_0", "EUW1_4"].map((id) => matchPerformance(db, id, new Set()).find((p) => p.participantId === 6)!.standing.role!);
    expect(first.metrics.kda!).toBe(10);
    expect(last.metrics.kda!).toBe(90);
    expect(last.groups.combat!).toBeGreaterThan(first.groups.combat!);
    expect(last.overall!).toBeGreaterThan(first.overall!);
  });
});

describe("championPerformance", () => {
  test("gives the last games in the most played role, newest first, next to the role's", () => {
    const result = championPerformance(setup(3), mine, 1, null);
    expect(result).toMatchObject({ role: "TOP", roles: [{ role: "TOP", games: 3 }], championGames: 3 });
    expect(result.games.map((g) => g.matchId)).toEqual(["EUW1_2", "EUW1_1", "EUW1_0"]);
    expect(result.games[0].values.csPerMin).toEqual([160, 30]);
    expect(result.games[0].standing.role!.overall).toBeNumber();
  });

  test("compares with the champion's other players only when there are enough of them", () => {
    expect(championPerformance(setup(19), mine, 1, null).others.champion).toBeNull();
    const enough = championPerformance(setup(20), mine, 1, null);
    expect(enough.others.champion).toMatchObject({ games: 20 });
    expect(enough.games[0].standing.champion!.overall).toBeNumber();
    // Twenty others in the role, none of them on this champion.
    expect(championPerformance(setup(20, { rival: 9 }), mine, 1, null)).toMatchObject({ championGames: 0, others: { champion: null, role: { games: 20 } } });
  });

  test("says nothing about games that do not compare, nor a champion never played", () => {
    expect(championPerformance(setup(2, { info: { gameMode: "ARAM", mapId: 12 } }), mine, 1, null)).toMatchObject({ role: null, games: [] });
    expect(championPerformance(setup(2, { info: { gameMode: "SWIFTPLAY" } }), mine, 1, null).games).toEqual([]);
    expect(championPerformance(setup(2), mine, 99, null).games).toEqual([]);
  });

  test("ignores a role the champion was not played in", () => {
    expect(championPerformance(setup(2), mine, 1, "JUNGLE").role).toBe("TOP");
  });
});

describe("matchPerformance", () => {
  test("covers the ten players, and gives a usual game to the followed accounts one may see", () => {
    const db = setup(3);
    const seen = matchPerformance(db, "EUW1_2", new Set(["puuid-1"]));
    expect(seen).toHaveLength(10);
    expect(seen[0].usual).toMatchObject({ games: 2 });
    expect(seen[5].usual).toBeNull();
    expect(matchPerformance(db, "EUW1_2", new Set())[0].usual).toBeNull();
  });
});
