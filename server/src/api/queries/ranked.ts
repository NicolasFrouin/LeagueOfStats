import type { MasteryDto, RankedDto, RankHistoryPoint } from "@los/shared";
import type { Db } from "../../db/client.ts";
import type { Row } from "./rows.ts";

export function ranked(db: Db, puuids: string[]): RankedDto {
  return {
    accounts: puuids.map((puuid) => {
      const rows = db.$client
        .query("SELECT * FROM rank_snapshots WHERE puuid = ? ORDER BY taken_at, id")
        .all(puuid) as Row[];
      const history: Record<string, RankHistoryPoint[]> = {};
      const latest = new Map<string, Row>();
      for (const r of rows) {
        (history[r.queue_type] ??= []).push({
          t: r.taken_at,
          value: r.value,
          tier: r.tier,
          division: r.division,
          lp: r.lp,
          wins: r.wins,
          losses: r.losses,
        });
        latest.set(r.queue_type, r);
      }
      return {
        puuid,
        current: [...latest.values()].map((r) => ({
          queueType: r.queue_type,
          tier: r.tier,
          division: r.division,
          lp: r.lp,
          wins: r.wins,
          losses: r.losses,
          hotStreak: !!r.hot_streak,
          takenAt: r.taken_at,
        })),
        history,
      };
    }),
  };
}

export function masteries(db: Db, puuids: string[]): MasteryDto[] {
  if (!puuids.length) return [];
  const rows = db.$client
    .query(`SELECT * FROM mastery WHERE puuid IN (${puuids.map(() => "?").join(",")}) ORDER BY points DESC`)
    .all(...puuids) as Row[];
  return rows.map((r) => ({
    puuid: r.puuid,
    championId: r.champion_id,
    level: r.level,
    points: r.points,
    lastPlayTime: r.last_play_time,
    milestone: r.milestone,
    grades: r.grades === null ? null : JSON.parse(r.grades),
    tokens: r.tokens,
  }));
}
