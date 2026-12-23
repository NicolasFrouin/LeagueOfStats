import type { GameRow, MatchListDto, MatchListItem, MatchPlayerRow, QuestRole } from "@los/shared";
import type { Db } from "../../db/client.ts";
import { lpDeltas } from "../../ranked.ts";
import { whereSql, type Filters } from "../filters.ts";
import type { Row } from "./rows.ts";

const GAME_COLUMNS = `
  p.match_id, p.puuid, m.game_start, m.game_duration, m.queue_id, m.game_mode, m.patch, p.win, m.is_remake, p.team_id, p.placement,
  p.champion_id, p.position, p.kills, p.deaths, p.assists, p.cs, p.gold, p.damage, p.damage_taken, p.vision,
  p.wards_placed, p.control_wards, p.kp, p.damage_share, p.largest_multi_kill, p.penta_kills, p.solo_kills,
  p.time_dead, p.first_blood, o.champion_id AS opp_champion,
  p.gold10 - o.gold10 AS gd10, p.cs10 - o.cs10 AS csd10, p.xp10 - o.xp10 AS xpd10, p.gold15 - o.gold15 AS gd15,
  p.role_bound_item, p.quest_role, p.quest_done, p.quest_at, o.quest_at AS opp_quest_at,
  (SELECT SUM(value) FROM json_each(p.extras, '$.pings')) AS pings`;

const GAME_FROM = `
  FROM participants p
  JOIN matches m ON m.match_id = p.match_id
  LEFT JOIN participants o ON o.match_id = p.match_id AND o.participant_id = p.opponent_participant_id`;

function toGameRow(r: Row, deltas: Map<string, number>): GameRow {
  return {
    matchId: r.match_id,
    puuid: r.puuid,
    start: r.game_start,
    duration: r.game_duration,
    queueId: r.queue_id,
    patch: r.patch,
    win: !!r.win,
    remake: !!r.is_remake,
    teamId: r.team_id,
    placement: r.placement ?? null,
    championId: r.champion_id,
    position: r.position,
    kills: r.kills,
    deaths: r.deaths,
    assists: r.assists,
    cs: r.cs,
    gold: r.gold,
    damage: r.damage,
    damageTaken: r.damage_taken,
    vision: r.vision,
    wardsPlaced: r.wards_placed,
    controlWards: r.control_wards,
    kp: r.kp,
    damageShare: r.damage_share,
    largestMultiKill: r.largest_multi_kill,
    pentaKills: r.penta_kills,
    soloKills: r.solo_kills,
    timeDead: r.time_dead,
    firstBlood: !!r.first_blood,
    opponentChampionId: r.opp_champion ?? null,
    goldDiff10: r.gd10 ?? null,
    csDiff10: r.csd10 ?? null,
    xpDiff10: r.xpd10 ?? null,
    goldDiff15: r.gd15 ?? null,
    lpDelta: deltas.get(`${r.puuid}:${r.match_id}`) ?? null,
    roleBoundItem: r.role_bound_item ?? 0,
    questRole: (r.quest_role as QuestRole | null) ?? null,
    questDone: r.quest_done === null || r.quest_done === undefined ? null : !!r.quest_done,
    questAt: r.quest_at ?? null,
    opponentQuestAt: r.opp_quest_at ?? null,
    pings: r.pings ?? null,
  };
}

export function games(db: Db, f: Filters): GameRow[] {
  const where = whereSql(f);
  const rows = db.$client.query(`SELECT ${GAME_COLUMNS} ${GAME_FROM} WHERE ${where.sql} ORDER BY m.game_start DESC`).all(...where.params) as Row[];
  const deltas = lpDeltas(db, f.puuids);
  return rows.map((r) => toGameRow(r, deltas));
}

/** One item per game: tracked accounts that played it together share the item instead of showing it twice. */
export function matchList(db: Db, f: Filters, limit: number, offset: number): MatchListDto {
  const where = whereSql(f);
  // Every game's id, in order: their number is the total, and the page is a slice of them.
  const found = db.$client
    .query(`SELECT DISTINCT p.match_id, m.game_start FROM participants p JOIN matches m ON m.match_id = p.match_id WHERE ${where.sql} ORDER BY m.game_start DESC`)
    .all(...where.params) as Row[];
  const ids = found.slice(offset, offset + limit).map((r) => r.match_id as string);
  const inIds = ids.map(() => "?").join(",");
  const rows = ids.length
    ? (db.$client
        .query(
          `SELECT ${GAME_COLUMNS}, p.items, p.spell1, p.spell2, p.keystone, p.sub_style, p.augments, p.champ_level,
             json_extract(p.extras, '$.multikills') AS multikills
           ${GAME_FROM} WHERE ${where.sql} AND p.match_id IN (${inIds}) ORDER BY m.game_start DESC, p.participant_id`,
        )
        .all(...where.params, ...ids) as Row[])
    : [];

  const others = ids.length
    ? (db.$client
        .query(
          `SELECT match_id, puuid, game_name, tag_line, champion_id, team_id, placement FROM participants
           WHERE match_id IN (${ids.map(() => "?").join(",")}) ORDER BY participant_id`,
        )
        .all(...ids) as Row[])
    : [];
  const byMatch = Map.groupBy(others, (o) => o.match_id as string);
  const playersByMatch = Map.groupBy(rows, (r) => r.match_id as string);
  const deltas = lpDeltas(db, f.puuids);

  const items: MatchListItem[] = ids.map((matchId) => {
    const players: MatchPlayerRow[] = (playersByMatch.get(matchId) ?? []).map((r) => ({
      ...toGameRow(r, deltas),
      champLevel: r.champ_level,
      items: JSON.parse(r.items),
      spells: [r.spell1, r.spell2],
      keystone: r.keystone,
      subStyle: r.sub_style,
      augments: JSON.parse(r.augments),
      multikills: r.multikills ? JSON.parse(r.multikills) : null,
    }));
    const first = players[0];
    return {
      matchId,
      start: first.start,
      duration: first.duration,
      queueId: first.queueId,
      gameMode: (playersByMatch.get(matchId) ?? [])[0]?.game_mode ?? "",
      patch: first.patch,
      remake: first.remake,
      players,
      participants: (byMatch.get(matchId) ?? []).map((o) => ({
        puuid: o.puuid,
        gameName: o.game_name,
        tagLine: o.tag_line,
        championId: o.champion_id,
        teamId: o.team_id,
        placement: o.placement ?? null,
      })),
    };
  });
  return { items, total: found.length };
}
