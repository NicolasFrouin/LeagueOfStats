import type { ItemGameDto, ItemKind } from "@los/shared";
import { describe, expect, test } from "bun:test";
import { itemSummary } from "./items.ts";

const KINDS: Record<number, ItemKind> = { 3031: "legendary", 6672: "legendary", 3036: "legendary", 3006: "boots", 1055: "component", 2003: "consumable" };
const kindOf = (id: number) => KINDS[id];

const game = (win: boolean, buys: [number, number][] | null, items: number[] = []): ItemGameDto => ({
  matchId: `m${Math.random()}`,
  puuid: "p",
  championId: 1,
  win,
  start: 0,
  duration: 1800,
  items,
  buys,
});

describe("itemSummary", () => {
  const games = [
    game(true, [[1055, 10], [2003, 11], [2003, 12], [3006, 400], [6672, 600], [3031, 900], [3031, 950], [3036, 1300]], [6672, 3031, 3036, 3006]),
    game(false, [[1055, 15], [2003, 16], [2003, 17], [3031, 780], [3006, 800]], [3031, 3006]),
    // No timeline: counts its final items, nothing else.
    game(true, null, [3031, 6672, 0, 0, 0, 0, 3340]),
  ];
  const s = itemSummary(games, kindOf);

  test("counts each finished item once per game, with its mean purchase time", () => {
    expect(s.games).toBe(3);
    expect(s.timed).toBe(2);
    expect(s.built.find((i) => i.itemId === 3031)).toEqual({ itemId: 3031, games: 3, wins: 2, at: (900 + 780) / 2 });
    expect(s.built.find((i) => i.itemId === 6672)).toEqual({ itemId: 6672, games: 2, wins: 2, at: 600 });
  });

  test("first item, milestones and timing come from games with a timeline", () => {
    expect(s.first.map((i) => [i.itemId, i.games])).toEqual([
      [6672, 1],
      [3031, 1],
    ]);
    expect(s.milestones).toEqual([
      { at: (600 + 780) / 2, reached: 2 },
      { at: 900, reached: 1 },
      { at: 1300, reached: 1 },
    ]);
    expect(s.timing.find((b) => b.from === 10)).toEqual({ from: 10, to: 12, games: 1, wins: 1 });
    expect(s.timing.find((b) => b.from === 12)).toEqual({ from: 12, to: 14, games: 1, wins: 0 });
  });

  test("starting items keep their counts, and boots are apart", () => {
    expect(s.starts).toEqual([{ key: "1055x1+2003x2", items: [{ itemId: 1055, count: 1 }, { itemId: 2003, count: 2 }], games: 2, wins: 1 }]);
    expect(s.boots).toEqual([{ itemId: 3006, games: 2, wins: 1, at: 600 }]);
    expect(s.finishedPerGame).toBeCloseTo((3 + 1 + 2) / 3);
  });
});
