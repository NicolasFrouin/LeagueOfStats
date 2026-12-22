import type { RecapGameDto } from "@los/shared";
import type { Db } from "../../db/client.ts";
import { whereSql, type Filters } from "../filters.ts";
import type { Row } from "./rows.ts";

/** The recap's facts for each of the tracked players' games, newest first, with what their team took. */
export function recapGames(db: Db, f: Filters): RecapGameDto[] {
  const where = whereSql(f);
  const rows = db.$client
    .query(
      `SELECT p.match_id, p.puuid, p.champion_id, p.win, p.team_id, p.position, p.gold, p.vision, p.wards_placed, p.wards_killed, p.control_wards, p.extras,
              m.queue_id, m.map_id, m.game_start, m.game_duration,
              t.dragon, t.baron, t.rift_herald, t.horde, t.atakhan, t.tower
       FROM participants p JOIN matches m ON m.match_id = p.match_id
       LEFT JOIN teams t ON t.match_id = p.match_id AND t.team_id = p.team_id
       WHERE ${where.sql} ORDER BY m.game_start DESC`,
    )
    .all(...where.params) as Row[];
  return rows.map((r) => ({
    matchId: r.match_id,
    puuid: r.puuid,
    championId: r.champion_id,
    queueId: r.queue_id,
    mapId: r.map_id,
    start: r.game_start,
    duration: r.game_duration,
    win: !!r.win,
    teamId: r.team_id,
    position: r.position ?? "",
    gold: r.gold,
    vision: r.vision ?? 0,
    wardsPlaced: r.wards_placed ?? 0,
    wardsKilled: r.wards_killed ?? 0,
    controlWards: r.control_wards ?? 0,
    extras: JSON.parse(r.extras ?? "{}"),
    team: {
      dragon: r.dragon ?? 0,
      baron: r.baron ?? 0,
      riftHerald: r.rift_herald ?? 0,
      horde: r.horde ?? 0,
      atakhan: r.atakhan ?? 0,
      tower: r.tower ?? 0,
    },
  }));
}
