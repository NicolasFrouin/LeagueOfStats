import type { ItemDamage, ItemDamageDto, ItemGameDto, RuneGameDto } from "@los/shared";
import type { Db } from "../../db/client.ts";
import { whereSql, type Filters } from "../filters.ts";
import type { Row } from "./rows.ts";

/**
 * The item stats' games, newest first. Arena is left out: its items and shop work differently. `keep` picks the
 * purchases worth sending (the caller knows which items are finished).
 */
export function itemGames(db: Db, f: Filters, keep: (itemId: number, t: number) => boolean): ItemGameDto[] {
  const where = whereSql(f);
  // typeof() reads a column's type alone; selecting IS NOT NULL would load each game's whole timeline to answer yes or no.
  const scope = `FROM participants p JOIN matches m ON m.match_id = p.match_id WHERE ${where.sql} AND m.game_mode != 'CHERRY'`;
  const rows = db.$client
    .query(
      `SELECT p.match_id, p.participant_id, p.puuid, p.champion_id, p.win, p.items, m.game_start, m.game_duration,
              typeof(m.timeline_raw) != 'null' AS has_timeline
       ${scope} ORDER BY m.game_start DESC`,
    )
    .all(...where.params) as Row[];
  const buys = new Map<string, [number, number][]>();
  const events = db.$client
    .query(
      `SELECT b.match_id, b.participant_id, b.item_id, b.t
       FROM item_buys b JOIN participants p ON p.match_id = b.match_id AND p.participant_id = b.participant_id
       JOIN matches m ON m.match_id = p.match_id
       WHERE ${where.sql} AND m.game_mode != 'CHERRY' ORDER BY b.t`,
    )
    .all(...where.params) as Row[];
  for (const e of events) {
    if (!keep(e.item_id, e.t)) continue;
    const key = `${e.match_id}:${e.participant_id}`;
    buys.set(key, [...(buys.get(key) ?? []), [e.item_id, Math.round(e.t / 1000)]]);
  }
  return rows.map((r) => ({
    matchId: r.match_id,
    puuid: r.puuid,
    championId: r.champion_id,
    win: !!r.win,
    start: r.game_start,
    duration: r.game_duration,
    items: JSON.parse(r.items),
    buys: r.has_timeline ? (buys.get(`${r.match_id}:${r.participant_id}`) ?? []) : null,
  }));
}

/** What each item dealt around the kills of the filtered games, the most held first. */
export function itemDamageTotals(db: Db, f: Filters): ItemDamageDto[] {
  const where = whereSql(f);
  const rows = db.$client
    .query(
      `SELECT json_extract(p.feats, '$.items') AS items FROM participants p JOIN matches m ON m.match_id = p.match_id
       WHERE ${where.sql} AND json_extract(p.feats, '$.items') IS NOT NULL`,
    )
    .all(...where.params) as { items: string }[];
  const totals = new Map<number, ItemDamageDto>();
  for (const row of rows) {
    for (const [itemId, held, told, damage, of] of JSON.parse(row.items) as ItemDamage[]) {
      const sum = totals.get(itemId) ?? { itemId, games: 0, held: 0, told: 0, damage: 0, of: 0 };
      totals.set(itemId, { itemId, games: sum.games + 1, held: sum.held + held, told: sum.told + told, damage: sum.damage + damage, of: sum.of + of });
    }
  }
  return [...totals.values()].sort((a, b) => b.held - a.held);
}

/** Runes of the tracked players' games, newest first; Arena has augments instead and is left out. */
export function runeGames(db: Db, f: Filters): RuneGameDto[] {
  const where = whereSql(f);
  const rows = db.$client
    .query(
      `SELECT p.match_id, p.puuid, p.champion_id, p.win, p.keystone, p.primary_style, p.sub_style, p.runes, p.rune_vars, p.shards
       FROM participants p JOIN matches m ON m.match_id = p.match_id
       WHERE ${where.sql} AND m.game_mode != 'CHERRY' AND p.keystone > 0 ORDER BY m.game_start DESC`,
    )
    .all(...where.params) as Row[];
  return rows.map((r) => ({
    matchId: r.match_id,
    puuid: r.puuid,
    championId: r.champion_id,
    win: !!r.win,
    keystone: r.keystone,
    primaryStyle: r.primary_style,
    subStyle: r.sub_style,
    runes: JSON.parse(r.runes),
    runeVars: JSON.parse(r.rune_vars),
    shards: JSON.parse(r.shards ?? "[]"),
  }));
}
