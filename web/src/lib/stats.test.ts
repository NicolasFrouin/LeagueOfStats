import type { GameRow } from "@los/shared";
import { describe, expect, test } from "bun:test";
import { distinctGames, hourWeekday, rollingWinRate, summarize, timeBuckets } from "./stats.ts";

const row = (matchId: string, puuid: string, overrides: Partial<GameRow> = {}): GameRow => ({
  matchId,
  puuid,
  start: new Date(2026, 11, 10, 20).getTime(),
  duration: 1800,
  queueId: 420,
  patch: "16.24",
  win: true,
  remake: false,
  teamId: 100,
  placement: null,
  championId: 1,
  position: "MIDDLE",
  kills: 4,
  deaths: 2,
  assists: 6,
  cs: 200,
  gold: 12000,
  damage: 20000,
  damageTaken: 15000,
  vision: 20,
  wardsPlaced: 8,
  controlWards: 2,
  kp: 0.5,
  damageShare: 0.25,
  largestMultiKill: 1,
  pentaKills: 0,
  soloKills: 0,
  timeDead: 60,
  firstBlood: false,
  opponentChampionId: null,
  goldDiff10: null,
  csDiff10: null,
  xpDiff10: null,
  goldDiff15: null,
  lpDelta: null,
  roleBoundItem: 0,
  questRole: null,
  questDone: null,
  questAt: null,
  opponentQuestAt: null,
  pings: null,
  ...overrides,
});

describe("Arena", () => {
  const arena = row("C", "acc-1", { placement: 2, cs: 1, vision: 0, gold: 15000 });

  test("its games are left out of the CS and vision averages, not of the others", () => {
    const s = summarize([row("A", "acc-1"), arena]);
    expect(s.csPerMin).toBeCloseTo(200 / 30);
    expect(s.visionPerMin).toBeCloseTo(20 / 30);
    expect(s.goldPerMin).toBeCloseTo(27000 / 60);
  });

  test("alone, there is nothing to average", () => {
    expect(summarize([arena])).toMatchObject({ csPerMin: null, visionPerMin: null, games: 1 });
  });
});

describe("a game two tracked accounts played together", () => {
  // Game A: both accounts. Game B: account 1 alone, a loss.
  const rows = [
    row("A", "acc-1", { kills: 10, deaths: 1, assists: 0 }),
    row("A", "acc-2", { kills: 0, deaths: 5, assists: 10 }),
    row("B", "acc-1", { win: false, kills: 2, deaths: 2, assists: 2 }),
  ];

  test("counts once in games, wins and time played", () => {
    const s = summarize(rows);
    expect(s).toMatchObject({ games: 2, results: 3, wins: 1, losses: 1, winRate: 0.5, seconds: 3600 });
  });

  test("keeps every account's own numbers for per-player averages", () => {
    const s = summarize(rows);
    expect(s.kills).toBeCloseTo(4);
    expect(s.deaths).toBeCloseTo(8 / 3);
    expect(distinctGames(rows).map((r) => r.puuid)).toEqual(["acc-1", "acc-1"]);
  });

  test("counts once in the time charts", () => {
    const { buckets } = timeBuckets(rows, { from: new Date(2026, 11, 10).getTime(), to: null });
    expect(buckets.reduce((n, b) => n + b.wins + b.losses, 0)).toBe(2);
    expect(hourWeekday(rows).flat().reduce((n, c) => n + c.games, 0)).toBe(2);
  });

  test("a zoomed period gets buckets up to its end only, by day when short and by week when long", () => {
    const days = timeBuckets(rows, { from: new Date(2024, 2, 4).getTime(), to: new Date(2024, 2, 7).getTime() });
    expect(days.unit).toBe("day");
    expect(days.buckets.map((b) => new Date(b.start).getDate())).toEqual([4, 5, 6]);
    const weeks = timeBuckets(rows, { from: new Date(2024, 0, 1).getTime(), to: new Date(2024, 6, 1).getTime() });
    expect(weeks.unit).toBe("week");
    expect(weeks.buckets).toHaveLength(26);
  });
});

describe("role quest summary", () => {
  test("completion rate, average time and gap with the lane opponent", () => {
    const s = summarize([
      row("A", "acc-1", { questRole: "MIDDLE", questDone: true, questAt: 600_000, opponentQuestAt: 660_000 }),
      row("B", "acc-1", { questRole: "MIDDLE", questDone: true, questAt: 720_000, opponentQuestAt: null }),
      row("C", "acc-1", { questRole: "MIDDLE", questDone: false }),
      row("D", "acc-1"),
    ]);
    expect(s.questRate).toBeCloseTo(2 / 3);
    expect(s.questAt).toBe(660_000);
    expect(s.questVsOpponent).toBe(-60_000);
  });
});

describe("rolling win rate", () => {
  // Wins on games 1 to 4, losses on 5 to 8, an hour apart.
  const games = Array.from({ length: 8 }, (_, i) => row(`G${i + 1}`, "acc-1", { start: i * 3_600_000, win: i < 4 }));

  test("starts once the window is full", () => {
    expect(rollingWinRate(games, 4).map((p) => [p.index, p.winRate])).toEqual([
      [4, 1],
      [5, 0.75],
      [6, 0.5],
      [7, 0.25],
      [8, 0],
    ]);
  });

  test("in a period, its first game already counts the games before it, and points are numbered from 1", () => {
    expect(rollingWinRate(games, 4, 6 * 3_600_000).map((p) => [p.index, p.winRate])).toEqual([
      [1, 0.25],
      [2, 0],
    ]);
  });
});

describe("leads over the lane opponent", () => {
  test("average only the games that have them: gold at 15 needs a game that long", () => {
    const s = summarize([
      row("A", "acc-1", { goldDiff10: 300, csDiff10: 10, xpDiff10: 200, goldDiff15: 900 }),
      row("B", "acc-1", { goldDiff10: -100, csDiff10: -5, xpDiff10: 100 }),
      row("C", "acc-1"),
    ]);
    expect(s).toMatchObject({ goldDiff10: 100, csDiff10: 2.5, xpDiff10: 150, goldDiff15: 900 });
    expect(summarize([row("C", "acc-1")])).toMatchObject({ xpDiff10: null, goldDiff15: null });
  });
});
