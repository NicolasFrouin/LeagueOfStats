import { describe, expect, test } from "bun:test";
import type { TimelineEventDto } from "../riot/types.ts";
import { participant } from "../test/fixtures.ts";
import { questOf } from "./quests.ts";

const destroyed = (participantId: number, itemId: number, seconds: number): TimelineEventDto => ({
  type: "ITEM_DESTROYED",
  timestamp: seconds * 1000,
  participantId,
  itemId,
});
const bought = (participantId: number, itemId: number, seconds: number): TimelineEventDto => ({
  type: "ITEM_PURCHASED",
  timestamp: seconds * 1000,
  participantId,
  itemId,
});

describe("questOf", () => {
  test("top, jungle and mid: the reward in the slot, done when the quest item went away", () => {
    expect(questOf(participant(1, { roleBoundItem: 1220 }), [destroyed(1, 1200, 707)])).toEqual({
      roleBoundItem: 1220,
      questRole: "TOP",
      questDone: true,
      questAt: 707_000,
    });
    expect(questOf(participant(2, { roleBoundItem: 1209 }), [destroyed(2, 1204, 832)])).toMatchObject({ questRole: "JUNGLE", questAt: 832_000 });
    expect(questOf(participant(3, { roleBoundItem: 1206 }), [destroyed(3, 1201, 755)])).toMatchObject({ questRole: "MIDDLE", questAt: 755_000 });
  });

  test("bot lane: the boots sit in the quest slot once done", () => {
    const adc = participant(4, { teamPosition: "BOTTOM", roleBoundItem: 3008 });
    expect(questOf(adc, [destroyed(4, 1202, 568), destroyed(4, 1207, 568)])).toEqual({
      roleBoundItem: 3008,
      questRole: "BOTTOM",
      questDone: true,
      questAt: 568_000,
    });
  });

  test("support: done when the support item becomes Bounty of Worlds, not when a Control Ward displaces the quest item", () => {
    const support = participant(5, { teamPosition: "UTILITY", roleBoundItem: 2055, item0: 3869 });
    const events = [bought(5, 2055, 126), destroyed(5, 1203, 126), destroyed(5, 3866, 762), destroyed(5, 1203, 762), destroyed(5, 1208, 781)];
    expect(questOf(support, events)).toEqual({ roleBoundItem: 2055, questRole: "UTILITY", questDone: true, questAt: 762_000 });
  });

  test("a quest item still in the slot means the quest was never finished", () => {
    expect(questOf(participant(3, { roleBoundItem: 1201 }), [])).toEqual({ roleBoundItem: 1201, questRole: "MIDDLE", questDone: false, questAt: null });
    const support = participant(5, { teamPosition: "UTILITY", roleBoundItem: 2055, item0: 3865 });
    expect(questOf(support, [destroyed(5, 1203, 126)])).toMatchObject({ questRole: "UTILITY", questDone: false, questAt: null });
  });

  test("without a timeline, the final slot still says whether it was done", () => {
    expect(questOf(participant(1, { roleBoundItem: 1221 }), null)).toEqual({ roleBoundItem: 1221, questRole: "TOP", questDone: true, questAt: null });
  });

  test("games before role quests have no quest", () => {
    expect(questOf(participant(1), null)).toEqual({ roleBoundItem: 0, questRole: null, questDone: null, questAt: null });
  });
});
