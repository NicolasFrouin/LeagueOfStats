import {
  mean,
  METRICS,
  metricAverage,
  PERFORMANCE_GAMES,
  PERFORMANCE_GROUPS,
  type MatchPerformanceDto,
  type Metric,
  type Parts,
  type PerformanceDto,
  type PerformanceRow,
  type Position,
  type Standing,
} from "@los/shared";
import type { Db } from "../../db/client.ts";
import { COMPARABLE, enough, othersOf, partsOf, PERFORMANCE_COLUMNS, type Others } from "../../performance.ts";
import { whereSql, type Filters } from "../filters.ts";

type PlayedRow = PerformanceRow & { match_id: string; participant_id: number; puuid: string; champion_id: number; position: Position; win: number; start: number; queue_id: number };

const SELECT = `SELECT p.match_id, p.participant_id, p.puuid, p.champion_id, p.position, p.win, m.game_start AS start, m.queue_id, ${PERFORMANCE_COLUMNS}
  FROM participants p JOIN matches m ON m.match_id = p.match_id`;

/** Next to the role, and to the champion when enough others played it. */
function against(role: Others, champion: Others | null, values: Partial<Record<Metric, Parts>>) {
  return { role: role.standing(values), champion: champion?.standing(values) ?? null };
}

/** The last games on a champion in one role (the most played one unless asked), each graded next to the others'. */
export function championPerformance(db: Db, f: Filters, championId: number, asked: Position | null): PerformanceDto {
  const where = whereSql({ ...f, championIds: [championId] });
  const roles = db.$client
    .query(`SELECT p.position AS role, COUNT(*) AS games FROM participants p JOIN matches m ON m.match_id = p.match_id WHERE ${where.sql} AND ${COMPARABLE} GROUP BY 1 ORDER BY games DESC`)
    .all(...where.params) as PerformanceDto["roles"];
  const role = roles.find((r) => r.role === asked)?.role ?? roles[0]?.role ?? null;
  if (!role) return { role, roles, games: [], others: { role: null, champion: null }, championGames: 0 };

  const others = othersOf(db, role);
  const same = othersOf(db, role, championId);
  const rows = db.$client
    .query(`${SELECT} WHERE ${where.sql} AND ${COMPARABLE} AND p.position = ? ORDER BY m.game_start DESC LIMIT ?`)
    .all(...where.params, role, PERFORMANCE_GAMES) as PlayedRow[];
  return {
    role,
    roles,
    games: rows.map((r) => {
      const values = partsOf(r, role);
      return {
        matchId: r.match_id,
        puuid: r.puuid,
        start: r.start,
        win: !!r.win,
        queueId: r.queue_id,
        kills: r.kills,
        deaths: r.deaths,
        assists: r.assists,
        values,
        standing: against(others, enough(same), values),
      };
    }),
    others: { role: others.dto, champion: enough(same)?.dto ?? null },
    championGames: same.dto.games,
  };
}

/** A player's usual game is the mean of this many others on the champion and role. */
const USUAL_GAMES = 20;

/** Every player of one game next to the others'; the followed accounts in `seen` next to their usual game too. Empty when the game does not compare. */
export function matchPerformance(db: Db, matchId: string, seen: Set<string>): MatchPerformanceDto[] {
  const rows = db.$client.query(`${SELECT} WHERE p.match_id = ? AND ${COMPARABLE} ORDER BY p.participant_id`).all(matchId) as PlayedRow[];
  return rows.map((r) => {
    const role = r.position;
    const others = othersOf(db, role);
    const same = othersOf(db, role, r.champion_id);
    const values = partsOf(r, role);
    return {
      participantId: r.participant_id,
      role,
      values,
      standing: against(others, enough(same), values),
      others: { role: others.dto, champion: enough(same)?.dto ?? null },
      championGames: same.dto.games,
      usual: seen.has(r.puuid) ? usual(db, r, others, enough(same)) : null,
    };
  });
}

function usual(db: Db, r: PlayedRow, others: Others, same: Others | null): MatchPerformanceDto["usual"] {
  const games = (
    db.$client
      .query(`${SELECT} WHERE p.puuid = ? AND p.champion_id = ? AND p.position = ? AND p.match_id != ? AND ${COMPARABLE} ORDER BY m.game_start DESC LIMIT ?`)
      .all(r.puuid, r.champion_id, r.position, r.match_id, USUAL_GAMES) as PlayedRow[]
  ).map((row) => partsOf(row, r.position));
  if (!games.length) return null;
  const average: Partial<Record<Metric, number>> = {};
  for (const metric of METRICS) {
    const value = metricAverage(games.map((g) => g[metric] ?? null));
    if (value !== null) average[metric] = value;
  }
  return { games: games.length, average, standing: { role: meanStanding(games.map((g) => others.standing(g))), champion: same && meanStanding(games.map((g) => same.standing(g))) } };
}

function meanStanding(list: Standing[]): Standing {
  const known = <K extends string>(keys: readonly K[], of: (s: Standing) => Partial<Record<K, number>>) =>
    Object.fromEntries(keys.map((key) => [key, mean(list.map((s) => of(s)[key]))]).filter(([, value]) => value !== null)) as Partial<Record<K, number>>;
  return { metrics: known(METRICS, (s) => s.metrics), groups: known(PERFORMANCE_GROUPS, (s) => s.groups), overall: mean(list.map((s) => s.overall)) };
}
