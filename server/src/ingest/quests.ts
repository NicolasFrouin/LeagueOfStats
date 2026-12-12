import type { QuestRole } from "@los/shared";
import type { ParticipantDto, TimelineEventDto } from "../riot/types.ts";

/**
 * Role quests (2026): each role fills a quest during the game and gets a reward. Riot exposes no quest field, but:
 * - `roleBoundItem` is the content of the quest slot at the end: the quest item while it runs, the reward once done
 *   (the bot lane's reward moves its boots into that slot; supports keep Control Wards there);
 * - the timeline logs an ITEM_DESTROYED of the quest item when the quest completes.
 * Item ids come from Data Dragon (patch 16.x); the rules were checked against real ranked games.
 */
const QUEST_ITEMS: Record<number, QuestRole> = {
  1200: "TOP",
  1222: "TOP",
  1201: "MIDDLE",
  1202: "BOTTOM",
  1203: "UTILITY",
  1204: "JUNGLE",
};

const REWARD_ITEMS: Record<number, QuestRole> = {
  1220: "TOP",
  1221: "TOP",
  1205: "JUNGLE",
  1209: "JUNGLE",
  1210: "JUNGLE",
  1211: "JUNGLE",
  1206: "MIDDLE",
  1207: "BOTTOM",
  1208: "UTILITY",
};

const CONTROL_WARD = 2055;
/** The support quest is to upgrade the support item: Runic Compass turns into Bounty of Worlds. */
const RUNIC_COMPASS = 3866;
const BOUNTY_OF_WORLDS_LINE = new Set([3867, 3869, 3870, 3871, 3876, 3877]);

export interface QuestInfo {
  roleBoundItem: number;
  /** Which role's quest this player had; null when the game had no role quests. */
  questRole: QuestRole | null;
  questDone: boolean | null;
  /** Milliseconds into the game; null without a timeline or when not completed. */
  questAt: number | null;
}

function roleFromPosition(position: string): QuestRole | null {
  return position === "TOP" || position === "JUNGLE" || position === "MIDDLE" || position === "BOTTOM" || position === "UTILITY" ? position : null;
}

export function questOf(p: ParticipantDto, events: TimelineEventDto[] | null): QuestInfo {
  const slot = p.roleBoundItem ?? 0;
  const mine = events?.filter((e) => e.participantId === p.participantId) ?? [];
  const items = [p.item0, p.item1, p.item2, p.item3, p.item4, p.item5];
  const destroyedQuest = mine.find((e) => e.type === "ITEM_DESTROYED" && e.itemId !== undefined && e.itemId in QUEST_ITEMS && e.itemId !== 1203);

  // The quest role: from the quest or reward item seen, else the assigned position when the slot holds something.
  const role: QuestRole | null =
    QUEST_ITEMS[slot] ??
    REWARD_ITEMS[slot] ??
    (destroyedQuest ? QUEST_ITEMS[destroyedQuest.itemId!] : null) ??
    (mine.some((e) => e.itemId === 1203) ? "UTILITY" : null) ??
    (slot ? roleFromPosition(p.teamPosition) : null);
  if (!role) return { roleBoundItem: slot, questRole: null, questDone: null, questAt: null };

  let done: boolean;
  if (slot in QUEST_ITEMS) done = false;
  else if (slot in REWARD_ITEMS) done = true;
  else if (role === "UTILITY") done = slot === CONTROL_WARD ? items.some((id) => BOUNTY_OF_WORLDS_LINE.has(id)) : slot !== 0;
  // Bot lane: once done, the quest slot holds the boots.
  else done = slot !== 0;

  let at: number | null = null;
  if (role === "UTILITY") {
    at = mine.find((e) => e.type === "ITEM_DESTROYED" && e.itemId === RUNIC_COMPASS)?.timestamp ?? null;
  } else {
    at = destroyedQuest?.timestamp ?? null;
  }
  // A completion time seen in the timeline settles it even if the final slot is ambiguous.
  if (at !== null) done = true;
  return { roleBoundItem: slot, questRole: role, questDone: done, questAt: done ? at : null };
}
