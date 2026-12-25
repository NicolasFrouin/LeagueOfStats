import { ITEM_ACTIVES, type ItemDamage } from "@los/shared";
import type { ParticipantDto, TimelineEventDto, VictimDamageDto } from "../riot/types.ts";
import { teamOf } from "./feats.ts";
import { MEASURED } from "./itemDamageTable.ts";

/**
 * Riot does not say what an item dealt. The damage listed under a kill names a few actives, and leaves the other items
 * without a name, among some runes and champions' own effects. But each of them always lands in the same place: the slot
 * Riot files it under (0 or -1), as a basic attack or not, and its type. That place is a channel here.
 *
 * Over the stored games, `scripts/measure-items.ts` finds who lands in which channel and how much they usually deal in a
 * fight (itemDamageTable.ts). A fight's unnamed damage then goes to the one item its dealer held that explains it, or to
 * none: Riot adds two items of the same channel up, and they cannot be told apart. An active Riot names is counted as is.
 */
export const CHANNELS = ["0P", "0M", "-1P", "-1M", "-1T", "-1bP"] as const;
export type Channel = (typeof CHANNELS)[number];

/** What an item, rune or champion usually deals in a channel, per fight (null: too rarely alone to tell), and the patches it did. */
export type Suspect = { weight: number | null; from?: string; to?: string };
type Suspects = Readonly<Record<number, Suspect>>;
export interface Measured {
  /** The oldest patch measured: items worked differently before. */
  since: string;
  /** Everything the measure saw enough of. Whatever is missing, such as a new item, could be behind any unnamed damage. */
  items: readonly number[];
  runes: readonly number[];
  champions: readonly number[];
  channels: Readonly<Record<Channel, { items: Suspects; runes: Suspects; champions: Suspects }>>;
}

/**
 * An item gets its usual share of a channel's damage when that is at least this much of it: the Hydras' small splash does
 * not hide a Trinity Force, two big items hide each other.
 */
const EXPLAINS = 0.75;
/** A channel that brings an item less than this share of its damage is not worth waiting for. */
const MINOR = 0.15;

/** His passive takes his items away while he plays his victim's champion. Riot logs that as destroyed, and not their return. */
const VIEGO = 234;

const patchNumber = (patch: string) => {
  const [major, minor] = patch.split(".").map(Number);
  return major * 100 + minor;
};
export const during = (s: Suspect, patch: string) => (!s.from || patchNumber(patch) >= patchNumber(s.from)) && (!s.to || patchNumber(patch) <= patchNumber(s.to));

/** One champion's damage to another in the fight that killed the latter. */
export interface Fight {
  dealer: ParticipantDto;
  /** The dealer killed or helped to: what they did to someone else's victim is not theirs to count. */
  takedown: boolean;
  /** The items bought and still held. */
  bought: ReadonlySet<number>;
  /** Held too, at some point: items that came without a purchase, such as a support quest's or Muramana. */
  given: ReadonlySet<number>;
  hits: VictimDamageDto[];
}

/** Every fight that ended in a kill, by dealer, with the items held at that moment. */
export function* fights(players: ParticipantDto[], events: TimelineEventDto[]): Generator<Fight> {
  const byId = new Map(players.map((p) => [p.participantId, p]));
  const everBought = new Set(events.flatMap((e) => (e.type === "ITEM_PURCHASED" ? [`${e.participantId}:${e.itemId}`] : [])));
  const given = new Map(
    players.map((p) => {
      const final = [p.item0, p.item1, p.item2, p.item3, p.item4, p.item5, p.roleBoundItem ?? 0];
      return [p.participantId, new Set(final.filter((id) => id && !everBought.has(`${p.participantId}:${id}`)))];
    }),
  );
  const counts = new Map(players.map((p) => [p.participantId, new Map<number, number>()]));
  const bought = new Map(players.map((p) => [p.participantId, new Set<number>()]));
  /** Components go the moment what they build is bought. */
  const purchases = new Set(events.flatMap((e) => (e.type === "ITEM_PURCHASED" ? [`${e.participantId}:${e.timestamp}`] : [])));
  const change = (pid: number, item: number | undefined, by: 1 | -1) => {
    const count = counts.get(pid);
    if (!count || !item) return;
    const n = Math.max(0, (count.get(item) ?? 0) + by);
    count.set(item, n);
    if (n) bought.get(pid)!.add(item);
    else bought.get(pid)!.delete(item);
  };

  for (const e of events) {
    const pid = e.participantId ?? 0;
    if (e.type === "ITEM_PURCHASED") change(pid, e.itemId, 1);
    else if (e.type === "ITEM_SOLD") change(pid, e.itemId, -1);
    else if (e.type === "ITEM_DESTROYED" && (byId.get(pid)?.championId !== VIEGO || purchases.has(`${pid}:${e.timestamp}`))) change(pid, e.itemId, -1);
    else if (e.type === "ITEM_UNDO") {
      change(pid, e.beforeId, -1);
      change(pid, e.afterId, 1);
    }
    const victim = byId.get(e.victimId ?? 0);
    if (e.type !== "CHAMPION_KILL" || !victim) continue;
    const hits = Map.groupBy(
      (e.victimDamageReceived ?? []).filter((d) => amountOf(d) > 0),
      (d) => d.participantId,
    );
    for (const [id, list] of hits) {
      const dealer = byId.get(id);
      // Riot sometimes credits the victim's own side: that damage cannot be.
      if (!dealer || teamOf(dealer) === teamOf(victim)) continue;
      yield {
        dealer,
        takedown: e.killerId === id || !!e.assistingParticipantIds?.includes(id),
        bought: bought.get(id)!,
        given: given.get(id)!,
        hits: list,
      };
    }
  }
}

export const amountOf = (d: VictimDamageDto) => (d.physicalDamage ?? 0) + (d.magicDamage ?? 0) + (d.trueDamage ?? 0);
export const runesOf = (p: ParticipantDto) => p.perks?.styles?.flatMap((s) => s.selections.map((r) => r.perk)) ?? [];

/** The unnamed damage of a fight, by channel. */
export function unnamed(hits: VictimDamageDto[]): Map<Channel, number> {
  const sums = new Map<Channel, number>();
  for (const d of hits) {
    if (d.spellName) continue;
    const place = `${d.spellSlot ?? -1}${d.basic ? "b" : ""}`;
    for (const [type, amount] of [["P", d.physicalDamage], ["M", d.magicDamage], ["T", d.trueDamage]] as const) {
      const channel = CHANNELS.find((c) => c === `${place}${type}`);
      if (channel && amount) sums.set(channel, (sums.get(channel) ?? 0) + amount);
    }
  }
  return sums;
}

/** What each player's items dealt to the champions they killed or helped kill, as far as it can be told. */
export function itemDamage(players: ParticipantDto[], events: TimelineEventDto[], patch: string, measured: Measured = MEASURED): Map<number, ItemDamage[]> {
  const totals = new Map<number, Map<number, ItemDamage>>();
  if (patchNumber(patch) < patchNumber(measured.since)) return new Map();
  const known = { items: new Set(measured.items), runes: new Set(measured.runes), champions: new Set(measured.champions) };
  const active = (suspects: Suspects, ids: Iterable<number>) => [...ids].flatMap((id) => (suspects[id] && during(suspects[id], patch) ? [{ id, weight: suspects[id].weight ?? Infinity }] : []));

  for (const { dealer, takedown, bought, given, hits } of fights(players, events)) {
    if (!takedown) continue;
    const runes = runesOf(dealer);
    const surprises = [...bought, ...given].some((id) => !known.items.has(id)) || runes.some((id) => !known.runes.has(id)) || !known.champions.has(dealer.championId);
    const channels = unnamed(hits);
    /** For each item held, the channels it deals in, and its damage there when it can be told. */
    const shares = new Map<number, { weight: number; damage: number | null }[]>();
    for (const channel of CHANNELS) {
      const { items, ...others } = measured.channels[channel];
      const mine = active(items, bought);
      // Nobody knows since when the given ones are held: their usual damage counts the fights before that too.
      const blocked = active(items, given).length > 0;
      const all = blocked ? Infinity : [...mine, ...active(others.runes, runes), ...active(others.champions, [dealer.championId])].reduce((sum, s) => sum + s.weight, 0);
      for (const { id, weight } of mine) {
        // Infinity / Infinity is NaN, which explains nothing either.
        const damage = !surprises && weight / all >= EXPLAINS ? ((channels.get(channel) ?? 0) * weight) / all : null;
        shares.set(id, [...(shares.get(id) ?? []), { weight, damage }]);
      }
    }

    const all = hits.reduce((sum, d) => sum + amountOf(d), 0);
    const sums = totals.get(dealer.participantId) ?? new Map<number, ItemDamage>();
    totals.set(dealer.participantId, sums);
    for (const id of bought) {
      const named = ITEM_ACTIVES[id];
      const parts = named ? [{ weight: 1, damage: hits.reduce((sum, d) => sum + (d.spellName?.toLowerCase() === named ? amountOf(d) : 0), 0) }] : shares.get(id);
      if (!parts) continue;
      const usual = parts.reduce((sum, p) => sum + p.weight, 0);
      const told = parts.every((p) => p.damage !== null || p.weight < usual * MINOR);
      const damage = parts.reduce((sum, p) => sum + (p.damage ?? 0), 0);
      const [, held, before, dealt, of] = sums.get(id) ?? [id, 0, 0, 0, 0];
      sums.set(id, told ? [id, held + 1, before + 1, dealt + damage, of + all] : [id, held + 1, before, dealt, of]);
    }
  }
  return new Map([...totals].map(([pid, sums]) => [pid, [...sums.values()].map(([id, held, told, damage, of]): ItemDamage => [id, held, told, Math.round(damage), of])]));
}
