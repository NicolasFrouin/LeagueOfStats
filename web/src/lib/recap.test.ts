import type { GameRow, RecapGameDto } from "@los/shared";
import { describe, expect, test } from "bun:test";
import { recap, recapExtras, yearsOf } from "./recap.ts";

const row = (matchId: string, puuid: string, date: string, patch: Partial<GameRow> = {}) =>
  ({
    matchId,
    puuid,
    start: new Date(date).getTime(),
    duration: 1800,
    win: true,
    championId: 1,
    position: "MIDDLE",
    kills: 5,
    deaths: 5,
    assists: 5,
    cs: 200,
    gold: 10_000,
    damage: 20_000,
    vision: 20,
    wardsPlaced: 10,
    kp: 0.5,
    damageShare: 0.2,
    largestMultiKill: 1,
    pentaKills: 0,
    soloKills: 0,
    timeDead: 60,
    firstBlood: false,
    goldDiff10: null,
    questDone: null,
    questAt: null,
    opponentQuestAt: null,
    ...patch,
  }) as GameRow;

describe("recap", () => {
  const rows = [
    row("a", "p1", "2026-03-04T21:00:00", { kills: 12, deaths: 1 }),
    row("a", "p2", "2026-03-04T21:00:00", { championId: 2, position: "JUNGLE" }),
    row("b", "p1", "2026-03-05T23:30:00", { win: false, duration: 2400, largestMultiKill: 5, pentaKills: 1 }),
    row("c", "p1", "2026-07-01T15:00:00", { duration: 1200, vision: 64 }),
    row("d", "p1", "2025-12-31T20:00:00"),
  ];
  const r = recap(rows, 2026);

  test("counts the year's games once, by month, with the busiest month", () => {
    expect(yearsOf(rows)).toEqual([2026, 2025]);
    expect(r.summary.games).toBe(3);
    expect(r.days).toBe(3);
    expect(r.months[2]).toEqual({ month: 2, games: 2, wins: 1, seconds: 1800 + 2400 });
    expect(r.bestMonth).toBe(2);
  });

  test("records point at their game; totals count each player", () => {
    expect(r.records.kills?.row.matchId).toBe("a");
    expect(r.records.kda?.row.puuid).toBe("p1");
    expect(r.records.longest?.value).toBe(2400);
    expect(r.records.fastestWin?.row.matchId).toBe("c");
    expect(r.records.timeDead?.value).toBe(60);
    expect(r.records.vision?.row.matchId).toBe("c");
    expect(r.championCount).toBe(2);
    expect(r.totals.kills).toBe(12 + 5 + 5 + 5);
    expect(r.role).toEqual({ position: "MIDDLE", share: 3 / 4 });
    expect(r.night).toBeCloseTo(1 / 3);
  });
});

const game = (matchId: string, puuid: string, patch: Partial<RecapGameDto> = {}): RecapGameDto => ({
  matchId,
  puuid,
  championId: 1,
  queueId: 420,
  mapId: 11,
  start: 0,
  duration: 1800,
  win: true,
  teamId: 100,
  position: "UTILITY",
  gold: 10_000,
  vision: 60,
  wardsPlaced: 20,
  wardsKilled: 5,
  controlWards: 4,
  extras: {},
  team: { dragon: 2, baron: 1, riftHerald: 0, horde: 3, atakhan: 0, tower: 7 },
  ...patch,
});

describe("recapExtras", () => {
  const rows = [
    // Two tracked accounts in game a: their pings add up, their team's objectives count once.
    game("a", "p1", { extras: { pings: { onMyWay: 4, danger: 1 }, casts: [100, 20, 10, 5], goldSpent: 9_000, summonerLevel: 100, multikills: [2, 1, 0, 0] } }),
    game("a", "p2", { championId: 2, extras: { pings: { onMyWay: 2 }, casts: [50, 0, 0, 0], controlWardsBought: 5, wardsGuarded: 2, visionDiff: 12 } }),
    // Game b: lost by surrender before 20 minutes, on red side.
    game("b", "p1", { win: false, teamId: 200, duration: 1000, extras: { surrender: true, summonerLevel: 103, casts: [30, 0, 0, 0] } }),
    // An ARAM game: not on Summoner's Rift, so no objectives or side.
    game("c", "p1", { queueId: 450, mapId: 12, extras: { snowballsHit: 5, poros: 1 } }),
  ];
  const x = recapExtras(rows);

  test("adds pings up per player, most used first, over the games that counted them", () => {
    expect(x.pingGames).toBe(2);
    expect(x.pingTotal).toBe(7);
    expect(x.pings).toEqual([
      { ping: "onMyWay", count: 6 },
      { ping: "danger", count: 1 },
    ]);
  });

  test("ranks abilities by champion and key", () => {
    expect(x.casts.abilities).toBe(215);
    expect(x.topAbilities[0]).toEqual({ championId: 1, slot: 0, count: 130 });
    expect(x.topAbilities[1]).toEqual({ championId: 2, slot: 0, count: 50 });
  });

  test("counts each game's team once for objectives, sides and surrenders", () => {
    expect(x.team).toEqual({ dragon: 4, horde: 6, riftHerald: 0, baron: 2, atakhan: 0, tower: 14 });
    expect(x.sides).toEqual({ blue: { games: 1, wins: 1 }, red: { games: 1, wins: 0 } });
    expect(x.surrenders).toEqual({ ours: 1, oursEarly: 1, theirs: 0 });
  });

  test("levels, gold spent and ARAM facts", () => {
    expect(x.levels).toBe(3);
    expect(x.gold).toEqual({ spent: 9_000, earned: 10_000 });
    expect(x.multikills).toEqual([2, 1, 0, 0]);
    expect(x.aram).toEqual({ games: 1, snowballsHit: 5, poros: 1 });
  });

  test("vision counts Summoner's Rift only, each counter over the games that had it", () => {
    expect(x.vision.games).toBe(3);
    expect(x.vision.minutes).toBe(30 + 30 + 1000 / 60);
    expect(x.vision.stats.score).toEqual({ sum: 180, games: 3 });
    expect(x.vision.stats.wardsKilled).toEqual({ sum: 15, games: 3 });
    expect(x.vision.stats.controlBought).toEqual({ sum: 5, games: 1 });
    expect(x.vision.stats.visionDiff).toEqual({ sum: 12, games: 1 });
    expect(x.vision.stats.unseenRecalls).toEqual({ sum: 0, games: 0 });
  });
});
