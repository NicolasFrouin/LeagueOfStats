import { ARENA_MODE, type ItemDamage } from "@los/shared";
import { describe, expect, test } from "bun:test";
import { parseFilters } from "../api/filters.ts";
import { itemDamageTotals } from "../api/queries/index.ts";
import { openDb } from "../db/client.ts";
import type { MatchDto, ParticipantDto, TimelineEventDto, VictimDamageDto } from "../riot/types.ts";
import { match, participant, timeline } from "../test/fixtures.ts";
import { extract } from "./extract.ts";
import { itemDamage, type Measured } from "./itemDamage.ts";
import { MEASURED } from "./itemDamageTable.ts";
import { storeMatch } from "./store.ts";

const [TRINITY, SHEEN, HYDRA, KRAKEN, LIANDRY, REAVER, MURAMANA] = [3078, 3057, 3074, 6672, 6653, 3508, 3042];
const [GRASP, CONQUEROR] = [8437, 8010];
const none = { items: {}, runes: {}, champions: {} };
const measured: Measured = {
  since: "15.8",
  items: [TRINITY, SHEEN, HYDRA, KRAKEN, LIANDRY, REAVER, MURAMANA],
  runes: [GRASP, CONQUEROR],
  champions: [1, 2, 234],
  channels: {
    "0P": { items: { [TRINITY]: { weight: 140 }, [SHEEN]: { weight: 60 }, [KRAKEN]: { weight: 126 }, [HYDRA]: { weight: 17 }, [REAVER]: { weight: 66, from: "16.1" }, [MURAMANA]: { weight: 19 } }, runes: {}, champions: { 2: { weight: null } } },
    "0M": { ...none, items: { [LIANDRY]: { weight: 148 } }, runes: { [GRASP]: { weight: 148 } } },
    "-1P": none,
    "-1M": none,
    "-1T": none,
    "-1bP": none,
  },
};

const hit = (participantId: number, more: Partial<VictimDamageDto>): VictimDamageDto => ({ type: "OTHER", participantId, spellSlot: 0, basic: false, physicalDamage: 0, magicDamage: 0, trueDamage: 0, ...more });
/** A spell, and what Riot leaves unnamed. */
const usual = (physicalDamage: number, magicDamage = 0, pid = 1) => [hit(pid, { spellName: "annieq", magicDamage: 500 }), hit(pid, { physicalDamage, magicDamage })];
const at = (minute: number) => minute * 60_000;
const buy = (minute: number, itemId: number, participantId = 1): TimelineEventDto => ({ type: "ITEM_PURCHASED", timestamp: at(minute), participantId, itemId });
const gone = (minute: number, itemId: number, participantId = 1): TimelineEventDto => ({ type: "ITEM_DESTROYED", timestamp: at(minute), participantId, itemId });
const kill = (minute: number, hits: VictimDamageDto[], more: Partial<TimelineEventDto> = {}): TimelineEventDto => ({ type: "CHAMPION_KILL", timestamp: at(minute), killerId: 1, victimId: 6, assistingParticipantIds: [], victimDamageReceived: hits, ...more });
const player = (participantId: number, more: Partial<ParticipantDto> = {}) => participant(participantId, { puuid: `p${participantId}`, championId: 1, item0: 0, item1: 0, item2: 0, item3: 0, item4: 0, item5: 0, perks: { styles: [] }, ...more });
const runes = (...perks: number[]) => ({ styles: [{ description: "primaryStyle", style: 8000, selections: perks.map((perk) => ({ perk, var1: 0, var2: 0, var3: 0 })) }] });

const damageOf = (events: TimelineEventDto[], more: Partial<ParticipantDto> = {}, patch = "16.24"): ItemDamage[] => itemDamage([player(1, more), player(2), player(6)], events, patch, measured).get(1) ?? [];

describe("itemDamage", () => {
  test("gives an item the unnamed damage of its kind, from the moment it is bought", () => {
    expect(damageOf([kill(5, usual(90)), buy(10, TRINITY), kill(12, usual(150)), kill(15, usual(0, 40))])).toEqual([[TRINITY, 2, 2, 150, 650 + 540]]);
  });

  test("counts kills and assists, not damage to someone else's victim nor to one's own side", () => {
    const events = [buy(1, TRINITY), kill(12, usual(150), { killerId: 2, assistingParticipantIds: [1] }), kill(13, usual(150), { killerId: 2 }), kill(14, usual(150), { victimId: 2 })];
    expect(damageOf(events)).toEqual([[TRINITY, 1, 1, 150, 650]]);
  });

  test("takes a small part out for a small suspect, and says nothing between two big ones", () => {
    const [trinity, hydra] = damageOf([buy(1, TRINITY), buy(2, HYDRA), kill(12, [...usual(157), hit(1, { spellSlot: 7, spellName: "3074active", physicalDamage: 80 })])]);
    expect(trinity).toEqual([TRINITY, 1, 1, 140, 737]);
    // Riot names the Hydra's active: that one is no guess.
    expect(hydra).toEqual([HYDRA, 1, 1, 80, 737]);
    expect(damageOf([buy(1, TRINITY), buy(2, KRAKEN), kill(12, usual(150))])).toEqual([
      [TRINITY, 1, 0, 0, 0],
      [KRAKEN, 1, 0, 0, 0],
    ]);
  });

  test("a rune, a champion or anything never measured gets in the way", () => {
    const events = [buy(1, LIANDRY), kill(12, usual(0, 200))];
    expect(damageOf(events, { perks: runes(CONQUEROR) })).toEqual([[LIANDRY, 1, 1, 200, 700]]);
    expect(damageOf(events, { perks: runes(GRASP) })).toEqual([[LIANDRY, 1, 0, 0, 0]]);
    expect(damageOf(events, { championId: 999 })).toEqual([[LIANDRY, 1, 0, 0, 0]]);
    expect(damageOf([buy(1, 99_999), ...events])).toEqual([[LIANDRY, 1, 0, 0, 0]]);
    expect(damageOf([buy(1, TRINITY), kill(12, usual(150))], { championId: 2 })).toEqual([[TRINITY, 1, 0, 0, 0]]);
    // Muramana comes without a purchase: nobody knows since when.
    expect(damageOf([buy(1, TRINITY), kill(12, usual(150))], { item0: MURAMANA })).toEqual([[TRINITY, 1, 0, 0, 0]]);
  });

  test("follows the inventory: components used up, sales, undone purchases", () => {
    const built = [buy(5, SHEEN), kill(6, usual(60)), gone(10, SHEEN), buy(10, TRINITY), kill(12, usual(150))];
    expect(damageOf(built)).toEqual([
      [SHEEN, 1, 1, 60, 560],
      [TRINITY, 1, 1, 150, 650],
    ]);
    expect(damageOf([buy(1, TRINITY), { type: "ITEM_SOLD", timestamp: at(2), participantId: 1, itemId: TRINITY }, kill(12, usual(150))])).toEqual([]);
    expect(damageOf([buy(1, TRINITY), { type: "ITEM_UNDO", timestamp: at(2), participantId: 1, beforeId: TRINITY, afterId: 0 }, kill(12, usual(150))])).toEqual([]);
  });

  test("Viego keeps his items through his possessions, and still uses up his components", () => {
    const events = [buy(1, SHEEN), gone(5, SHEEN), kill(6, usual(60)), gone(8, SHEEN), buy(8, TRINITY), kill(9, usual(140))];
    expect(damageOf(events, { championId: 234 })).toEqual([
      [SHEEN, 1, 1, 60, 560],
      [TRINITY, 1, 1, 140, 640],
    ]);
    expect(damageOf([buy(1, TRINITY), gone(5, TRINITY), kill(6, usual(140))])).toEqual([]);
  });

  test("knows when an item changed, and leaves out games older than the measure", () => {
    const events = [buy(1, REAVER), kill(12, usual(70))];
    expect(damageOf(events, {}, "16.1")).toEqual([[REAVER, 1, 1, 70, 570]]);
    expect(damageOf(events, {}, "15.24")).toEqual([]);
    expect(damageOf([buy(1, TRINITY), kill(12, usual(150))], {}, "15.7")).toEqual([]);
    expect(damageOf([buy(1, TRINITY), kill(12, usual(150))], {}, "15.10")).toHaveLength(1);
  });
});

describe("the measured table", () => {
  test("knows the items it gives damage to, and the ones that changed", () => {
    for (const { items, runes, champions } of Object.values(MEASURED.channels)) {
      expect(Object.keys(items).map(Number).filter((id) => !MEASURED.items.includes(id))).toEqual([]);
      expect(Object.keys(runes).map(Number).filter((id) => !MEASURED.runes.includes(id))).toEqual([]);
      expect(Object.keys(champions).map(Number).filter((id) => !MEASURED.champions.includes(id))).toEqual([]);
    }
    expect(MEASURED.channels["0P"].items[REAVER]).toMatchObject({ from: "16.1" });
    expect(MEASURED.channels["0M"].items[LIANDRY].weight).toBeGreaterThan(100);
  });
});

describe("itemDamageTotals", () => {
  const game = (id: string, info: Partial<MatchDto["info"]> = {}): MatchDto => {
    const m = match(info, players);
    return { ...m, metadata: { ...m.metadata, matchId: id } };
  };
  const players = Array.from({ length: 10 }, (_, i) => player(i + 1, { championId: 114, perks: runes(CONQUEROR) }));
  const events = [buy(1, TRINITY), kill(12, usual(150)), kill(13, usual(170))];
  const played = (events: TimelineEventDto[]) => {
    const t = timeline(1);
    t.info.frames[1].events.push(...events);
    return t;
  };

  test("adds up the filtered games, and leaves Arena and games without a timeline out", () => {
    const db = openDb(":memory:");
    storeMatch(db, game("EUW1_1"), played(events));
    storeMatch(db, game("EUW1_2"), played(events.slice(0, 2)));
    storeMatch(db, game("EUW1_3"));
    const totals = (query: Record<string, string>, puuid = "p1") => itemDamageTotals(db, parseFilters(query, [puuid]));
    expect(totals({})).toEqual([{ itemId: TRINITY, games: 2, held: 3, told: 3, damage: 470, of: 1970 }]);
    expect(totals({}, "p2")).toEqual([]);
    expect(totals({ champion: "67" })).toEqual([]);

    const arena = extract(game("EUW1_4", { gameMode: ARENA_MODE }), played(events));
    expect(arena.participants.every((p) => !p.feats?.items)).toBe(true);
  });
});
