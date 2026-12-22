import { hexAt, MAP_HEX_RADIUS, MAP_POINTS, mapAxes, type HexBin, type MapDto, type MapEventDto } from "@los/shared";
import type { Db } from "../../db/client.ts";
import { whereSql, type Filters } from "../filters.ts";
import type { Row } from "./rows.ts";

/** The tracked accounts' kills and deaths on Summoner's Rift, one row each. */
const MAP_FROM = `FROM participants p JOIN matches m ON m.match_id = p.match_id
  JOIN kill_events k ON k.match_id = p.match_id AND (k.killer = p.participant_id OR k.victim = p.participant_id)`;
const MAP_KIND = `CASE WHEN k.killer = p.participant_id THEN 'kill' ELSE 'death' END`;
const EARLY_MS = 14 * 60_000;
/** Math.round in SQL: the nearest integer, halves upwards (SQLite's round() takes them away from zero). */
const jsRound = (v: string) => `(CAST(${v} + 0.5 AS INTEGER) - (${v} + 0.5 < CAST(${v} + 0.5 AS INTEGER)))`;

/**
 * The map over every kill and death in the filters, counted by the database: the totals, and each event placed in its
 * zone with hexbin()'s arithmetic (axial coordinates, then cube rounding), so the zones are those the browser would
 * draw from the points, without sending them all.
 */
export function mapSummary(db: Db, f: Filters): MapDto {
  const where = whereSql(f);
  const { q, r } = mapAxes();
  const rows = db.$client
    .query(
      `WITH e AS (
         SELECT ${MAP_KIND} AS kind, k.t < ${EARLY_MS} AS early,
                ${q.x} * k.x + ${q.y} * k.y + ${q.c} AS fq, ${r.x} * k.x + ${r.y} * k.y + ${r.c} AS fr
         ${MAP_FROM}
         WHERE ${where.sql} AND m.map_id = 11
       ), rounded AS (
         SELECT kind, early, fq, fr, ${jsRound("fq")} AS q, ${jsRound("fr")} AS r, ${jsRound("(-fq - fr)")} AS s FROM e
       ), cube AS (
         SELECT kind, early, q, r, s, abs(q - fq) AS dq, abs(r - fr) AS dr, abs(s + fq + fr) AS ds FROM rounded
       )
       SELECT kind, CASE WHEN dq > dr AND dq > ds THEN -r - s ELSE q END AS q,
              CASE WHEN dq > dr AND dq > ds THEN r WHEN dr > ds THEN -q - s ELSE r END AS r,
              COUNT(*) AS n, SUM(early) AS early
       FROM cube GROUP BY 1, 2, 3`,
    )
    .all(...where.params) as { kind: "kill" | "death"; q: number; r: number; n: number; early: number }[];
  let kills = 0;
  let deaths = 0;
  let earlyDeaths = 0;
  const zones = new Map<string, HexBin>();
  for (const row of rows) {
    const zone = zones.get(`${row.q},${row.r}`) ?? hexAt(row.q, row.r, MAP_HEX_RADIUS);
    zones.set(zone.key, zone);
    if (row.kind === "kill") {
      kills += row.n;
      zone.kills += row.n;
    } else {
      deaths += row.n;
      zone.deaths += row.n;
      earlyDeaths += row.early;
    }
  }
  return { kills, deaths, earlyDeaths, zones: [...zones.values()], points: mapEvents(db, f, MAP_POINTS) };
}

/** Kills and deaths of the tracked accounts on Summoner's Rift, newest first. */
export function mapEvents(db: Db, f: Filters, limit = MAP_POINTS): MapEventDto[] {
  const where = whereSql(f);
  const rows = db.$client
    .query(
      `SELECT k.match_id, p.puuid, k.t, k.x, k.y, p.champion_id, p.win, ${MAP_KIND} AS kind
       ${MAP_FROM}
       WHERE ${where.sql} AND m.map_id = 11
       ORDER BY m.game_start DESC, k.t LIMIT ?`,
    )
    .all(...where.params, limit) as Row[];
  return rows.map((r) => ({
    matchId: r.match_id,
    puuid: r.puuid,
    t: r.t,
    x: r.x,
    y: r.y,
    kind: r.kind,
    championId: r.champion_id,
    win: !!r.win,
  }));
}
