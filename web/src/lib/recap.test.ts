import type { GameRow } from "@los/shared";
import { describe, expect, test } from "bun:test";
import { recap, yearsOf } from "./recap.ts";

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
    row("c", "p1", "2026-07-01T15:00:00", { duration: 1200 }),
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
    expect(r.multikills).toEqual({ quadra: 0, penta: 1 });
    expect(r.totals.kills).toBe(12 + 5 + 5 + 5);
    expect(r.role).toEqual({ position: "MIDDLE", share: 3 / 4 });
    expect(r.night).toBeCloseTo(1 / 3);
  });
});
