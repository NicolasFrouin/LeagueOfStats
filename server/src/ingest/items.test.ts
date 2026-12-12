import { itemKind } from "@los/shared";
import { describe, expect, test } from "bun:test";
import { itemGames } from "../api/queries.ts";
import { parseFilters } from "../api/filters.ts";
import { openDb } from "../db/client.ts";
import type { TimelineEventDto } from "../riot/types.ts";
import { match, timeline } from "../test/fixtures.ts";
import { purchasesOf } from "./extract.ts";
import { storeMatch } from "./store.ts";

const buy = (t: number, itemId: number, pid = 1): TimelineEventDto => ({ type: "ITEM_PURCHASED", timestamp: t, participantId: pid, itemId });

describe("purchasesOf", () => {
  test("drops undone purchases, flags sales, and unflags an undone sale", () => {
    const events: TimelineEventDto[] = [
      buy(10_000, 1055),
      buy(11_000, 2003),
      { type: "ITEM_UNDO", timestamp: 12_000, participantId: 1, beforeId: 2003, afterId: 0 },
      buy(600_000, 3031),
      { type: "ITEM_SOLD", timestamp: 900_000, participantId: 1, itemId: 1055 },
      { type: "ITEM_SOLD", timestamp: 901_000, participantId: 1, itemId: 3031 },
      { type: "ITEM_UNDO", timestamp: 902_000, participantId: 1, beforeId: 0, afterId: 3031 },
    ];
    expect(purchasesOf(events).get(1)).toEqual([
      { t: 10_000, itemId: 1055, sold: true },
      { t: 600_000, itemId: 3031, sold: false },
    ]);
  });
});

describe("itemKind", () => {
  const all = {
    "3004": { tags: ["Mana"], into: ["3042"], gold: { total: 2900, purchasable: true } },
    "3042": { gold: { total: 2900, purchasable: false } },
    "3070": { into: ["3004"], gold: { total: 400, purchasable: true } },
    "3031": { gold: { total: 3500, purchasable: true } },
    "4637": { gold: { total: 3000, purchasable: false } },
    "3006": { tags: ["Boots"], gold: { total: 1100 } },
    "1001": { tags: ["Boots"], into: ["3006"], gold: { total: 300 } },
    "2003": { tags: ["Consumable"], consumed: true, gold: { total: 50 } },
    "3340": { tags: ["Trinket"], gold: { total: 0 } },
  };
  const kind = (id: keyof typeof all) => itemKind(Number(id), all[id], all);

  test("sorts finished items, boots, components, consumables and trinkets", () => {
    expect(kind("3031")).toBe("legendary");
    // Manamune only turns into Muramana by itself; an item since removed from the shop still counts.
    expect(kind("3004")).toBe("legendary");
    expect(kind("4637")).toBe("legendary");
    expect(kind("3070")).toBe("component");
    expect(kind("3006")).toBe("boots");
    expect(kind("1001")).toBe("component");
    expect(kind("2003")).toBe("consumable");
    expect(kind("3340")).toBe("trinket");
  });
});

describe("itemGames", () => {
  test("sends the purchases kept, has no purchases without a timeline, and leaves Arena out", () => {
    const db = openDb(":memory:");
    const withTimeline = timeline();
    withTimeline.info.frames[1].events.push(buy(70_000, 1055), buy(620_000, 3031), buy(640_000, 1036));
    storeMatch(db, match({ gameStartTimestamp: 3_000 }), withTimeline);
    const noTimeline = match({ gameStartTimestamp: 2_000 });
    noTimeline.metadata.matchId = "EUW1_2";
    storeMatch(db, noTimeline);
    const arena = match({ gameStartTimestamp: 1_000, queueId: 1750, gameMode: "CHERRY" });
    arena.metadata.matchId = "EUW1_3";
    storeMatch(db, arena, withTimeline);

    const keep = (itemId: number, t: number) => itemId === 3031 || t < 90_000;
    const games = itemGames(db, parseFilters({}, ["puuid-1"]), keep);
    expect(games.map((g) => g.matchId)).toEqual(["EUW1_1", "EUW1_2"]);
    expect(games[0].buys).toEqual([
      [1055, 70],
      [3031, 620],
    ]);
    expect(games[1].buys).toBeNull();
    expect(games[1].items).toHaveLength(7);
  });
});
