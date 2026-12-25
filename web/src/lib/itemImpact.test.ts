import type { GameRow, ItemGameDto, ItemKind } from "@los/shared";
import { describe, expect, test } from "bun:test";
import { itemImpact } from "./itemImpact.ts";

const [HYDRA, TRINITY, ECLIPSE, BOOTS] = [3074, 3078, 6692, 3047];
const KINDS: Record<number, ItemKind> = { [HYDRA]: "legendary", [TRINITY]: "legendary", [ECLIPSE]: "legendary", [BOOTS]: "boots" };
const kindOf = (id: number) => KINDS[id];

let id = 0;
/** One 20-minute game: what was built, and how it went. */
function game(built: number[], { win = true, damage = 20_000, champion = 114, puuid = "me", queue = 420, kills = 5 } = {}) {
  const matchId = `m${id++}`;
  const item: ItemGameDto = { matchId, puuid, championId: champion, win, start: 0, duration: 1200, items: [], buys: built.map((i) => [i, 600]) };
  const row = { matchId, puuid, championId: champion, win, duration: 1200, damage, queueId: queue, kills, deaths: 5, assists: 5 } as GameRow;
  return { item, row };
}
const times = <T>(n: number, make: (i: number) => T) => Array.from({ length: n }, (_, i) => make(i));
const impact = (games: ReturnType<typeof game>[]) => itemImpact(games.map((g) => g.item), games.map((g) => g.row), kindOf);

describe("itemImpact", () => {
  test("compares the games with an item to those without it", () => {
    const games = [...times(10, (i) => game([HYDRA], { win: i < 7, damage: 24_000, kills: 10 })), ...times(10, (i) => game([TRINITY, BOOTS], { win: i < 5, damage: 20_000 }))];
    const [hydra, trinity] = impact(games);
    expect(hydra).toMatchObject({ itemId: HYDRA, games: 10, compared: 10, others: 10, with: { winRate: 0.7, damagePerMin: 1200, kda: 3 }, without: { winRate: 0.5, damagePerMin: 1000, kda: 2 } });
    expect(trinity).toMatchObject({ itemId: TRINITY, with: { winRate: 0.5 }, without: { winRate: 0.7 } });
    // Two more wins out of ten happen by luck; the damage never overlaps. Boots are not compared.
    expect(hydra.clear).toEqual({ winRate: false, damagePerMin: true });
    expect(impact(games)).toHaveLength(2);
  });

  test("only compares games alike: player, champion, mode and number of finished items", () => {
    const mine = times(8, () => game([HYDRA]));
    const unlike = [
      ...times(9, () => game([TRINITY], { champion: 67 })),
      ...times(9, () => game([TRINITY], { puuid: "friend" })),
      ...times(9, () => game([TRINITY], { queue: 450 })),
      ...times(9, () => game([TRINITY, ECLIPSE])),
    ];
    expect(impact([...mine, ...unlike]).find((i) => i.itemId === HYDRA)).toBeUndefined();
    // A flex game is played like a solo one.
    expect(impact([...mine, ...unlike, ...times(9, () => game([TRINITY], { queue: 440 }))]).find((i) => i.itemId === HYDRA)).toMatchObject({ compared: 8, others: 9 });
  });

  test("gives each kind of game the same weight on both sides", () => {
    // Fiora wins with little damage, Vayne loses with a lot, with or without the item: built more on Fiora, it changes nothing.
    const fiora = { win: true, damage: 10_000 };
    const vayne = { win: false, damage: 30_000, champion: 67 };
    const games = [...times(30, () => game([HYDRA], fiora)), ...times(10, () => game([HYDRA], vayne)), ...times(10, () => game([TRINITY], fiora)), ...times(30, () => game([TRINITY], vayne))];
    const hydra = impact(games).find((i) => i.itemId === HYDRA)!;
    expect(hydra.with).toEqual(hydra.without);
    expect(hydra.with.winRate).toBeCloseTo(0.5);
    expect(hydra.clear).toEqual({ winRate: false, damagePerMin: false });
  });

  test("a single game without an item always built does not speak for the others", () => {
    const always = [...times(60, () => game([HYDRA])), game([TRINITY], { win: false, damage: 1000 }), game([ECLIPSE], { win: false, damage: 1000 })];
    expect(impact(always)).toEqual([]);
  });

  test("says nothing from a handful of games, and counts the final items of games without a timeline", () => {
    const few = [...times(7, () => game([HYDRA])), ...times(20, () => game([TRINITY]))];
    expect(impact(few).map((i) => i.itemId)).toEqual([]);
    const old = times(8, () => {
      const g = game([]);
      return { ...g, item: { ...g.item, buys: null, items: [HYDRA, BOOTS, 0] } };
    });
    expect(impact([...old, ...times(8, () => game([TRINITY]))]).map((i) => i.itemId)).toEqual([HYDRA, TRINITY]);
  });
});
