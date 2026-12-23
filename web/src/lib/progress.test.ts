import type { GameRow } from "@los/shared";
import { describe, expect, test } from "bun:test";
import { firstVsLast, progress } from "./progress.ts";

const row = (puuid: string, start: number, cs: number, gd10: number | null = null) =>
  ({ puuid, matchId: `${puuid}-${start}`, start, duration: 600, cs, goldDiff10: gd10, deaths: 0, damage: 0, vision: 0, kp: 0, placement: null }) as unknown as GameRow;

describe("progress", () => {
  test("rolling mean per account, oldest first, once the window is full", () => {
    const rows = [row("a", 3, 90), row("a", 1, 30), row("a", 2, 60), row("b", 1, 100)];
    const [a, b] = progress(rows, "csPerMin", 2);
    expect(a.puuid).toBe("a");
    expect(a.points.map((p) => [p.value, p.rolling])).toEqual([
      [3, null],
      [6, 4.5],
      [9, 7.5],
    ]);
    // A single game is its own window.
    expect(b.points.map((p) => p.rolling)).toEqual([10]);
  });

  test("Arena games have no CS per minute to follow", () => {
    const rows = [row("a", 1, 30), { ...row("a", 2, 0), placement: 1 }];
    expect(progress(rows, "csPerMin")[0].points.map((p) => p.t)).toEqual([1]);
    expect(progress(rows, "deaths")[0].points.map((p) => p.t)).toEqual([1, 2]);
  });

  test("a period's first games already have a full window, fed by the games before it", () => {
    const rows = [row("a", 1, 30), row("a", 2, 60), row("a", 3, 90), row("a", 4, 120)];
    const [a] = progress(rows, "csPerMin", 3, 3);
    expect(a.points.map((p) => [p.t, p.rolling])).toEqual([
      [3, 6],
      [4, 9],
    ]);
  });

  test("games without the metric are left out", () => {
    const [a] = progress([row("a", 1, 0, null), row("a", 2, 0, 250)], "gd10", 20);
    expect(a.points.map((p) => p.value)).toEqual([250]);
  });

  test("compares the first and last games", () => {
    const points = progress(Array.from({ length: 30 }, (_, i) => row("a", i, i < 15 ? 60 : 80)), "csPerMin")[0].points;
    expect(firstVsLast(points)).toEqual({ n: 15, first: 6, last: 8 });
    expect(firstVsLast(points.slice(0, 9))).toBeNull();
  });
});
