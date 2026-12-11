import { ladderValue, RANKED_QUEUE_TYPES } from "@los/shared";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import type { Db } from "./db/client.ts";
import { matches, participants, rankSnapshots } from "./db/schema.ts";
import type { LeagueEntryDto } from "./riot/types.ts";

const QUEUE_ID_BY_TYPE: Record<string, number> = Object.fromEntries(
  Object.entries(RANKED_QUEUE_TYPES).map(([id, type]) => [type, Number(id)]),
);

/**
 * Stores the entries that changed since the last snapshot of that queue.
 * `afterMatch` marks a snapshot taken right after ingesting a fresh game, which is what lets us attribute LP to it.
 */
export function recordRank(db: Db, puuid: string, entries: LeagueEntryDto[], { afterMatch = false, now = Date.now() } = {}) {
  for (const entry of entries) {
    const queueId = QUEUE_ID_BY_TYPE[entry.queueType];
    if (!queueId) continue;
    const last = db
      .select()
      .from(rankSnapshots)
      .where(and(eq(rankSnapshots.puuid, puuid), eq(rankSnapshots.queueType, entry.queueType)))
      .orderBy(desc(rankSnapshots.takenAt), desc(rankSnapshots.id))
      .get();
    const unchanged =
      last &&
      last.tier === entry.tier &&
      last.division === entry.rank &&
      last.lp === entry.leaguePoints &&
      last.wins === entry.wins &&
      last.losses === entry.losses;
    if (unchanged) continue;

    let lastMatchId: string | null = null;
    if (afterMatch) {
      const latest = db
        .select({ matchId: matches.matchId })
        .from(participants)
        .innerJoin(matches, eq(matches.matchId, participants.matchId))
        .where(and(eq(participants.puuid, puuid), eq(matches.queueId, queueId), eq(matches.isRemake, false)))
        .orderBy(desc(matches.gameStart))
        .get();
      lastMatchId = latest?.matchId ?? null;
    }

    db.insert(rankSnapshots)
      .values({
        puuid,
        queueType: entry.queueType,
        tier: entry.tier,
        division: entry.rank,
        lp: entry.leaguePoints,
        wins: entry.wins,
        losses: entry.losses,
        hotStreak: entry.hotStreak,
        value: ladderValue(entry.tier, entry.rank, entry.leaguePoints),
        takenAt: now,
        lastMatchId,
      })
      .run();
  }
}

/**
 * LP won or lost per game, keyed `${puuid}:${matchId}`.
 * A delta is only kept when two consecutive snapshots are exactly one game apart and the later one names that game,
 * so games played while the tracker was off never get a made-up number.
 */
export function lpDeltas(db: Db, puuids: string[]): Map<string, number> {
  const result = new Map<string, number>();
  if (!puuids.length) return result;
  const rows = db
    .select()
    .from(rankSnapshots)
    .where(inArray(rankSnapshots.puuid, puuids))
    .orderBy(asc(rankSnapshots.puuid), asc(rankSnapshots.queueType), asc(rankSnapshots.takenAt), asc(rankSnapshots.id))
    .all();
  for (let i = 1; i < rows.length; i++) {
    const prev = rows[i - 1];
    const curr = rows[i];
    if (prev.puuid !== curr.puuid || prev.queueType !== curr.queueType || !curr.lastMatchId) continue;
    if (curr.wins + curr.losses - (prev.wins + prev.losses) !== 1) continue;
    result.set(`${curr.puuid}:${curr.lastMatchId}`, curr.value - prev.value);
  }
  return result;
}
