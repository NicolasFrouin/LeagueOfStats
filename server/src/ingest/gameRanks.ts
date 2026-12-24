import { RANKED_QUEUE_TYPES, type GameRanksDto, type PlayerRank } from "@los/shared";
import { eq } from "drizzle-orm";
import type { Db } from "../db/client.ts";
import { gameRanks as table } from "../db/schema.ts";
import type { LeagueEntryDto } from "../riot/types.ts";

// The ranks of everyone in a ranked game. Riot only tells today's, so they are read once the game is over and kept.

const DAY_MS = 24 * 60 * 60 * 1000;
const QUEUE_TYPES: readonly string[] = Object.values(RANKED_QUEUE_TYPES);
const QUEUE_IDS = Object.keys(RANKED_QUEUE_TYPES).join(",");

export const toRanks = (entries: LeagueEntryDto[]): PlayerRank[] =>
  entries
    .filter((e) => QUEUE_TYPES.includes(e.queueType))
    .map((e) => ({ queueType: e.queueType, tier: e.tier, division: e.rank, lp: e.leaguePoints, wins: e.wins, losses: e.losses }));

/** Whether today's ranks are still about those of the game: it ended within a day. Older ones would be made up. */
export const endedLately = (match: { gameStart: number; gameDuration: number }, now = Date.now()) => match.gameStart + match.gameDuration * 1000 > now - DAY_MS;

/** Keeps the first reading, the closest to the game. */
export function saveGameRank(db: Db, matchId: string, puuid: string, entries: LeagueEntryDto[], now = Date.now()) {
  db.insert(table).values({ matchId, puuid, ranks: toRanks(entries), takenAt: now }).onConflictDoNothing().run();
}

/** Ranked games that just ended with players whose ranks were not read yet, the latest game first. */
export function gamesMissingRanks(db: Db, now = Date.now()): { matchId: string; puuids: string[] }[] {
  const rows = db.$client
    .query(
      `SELECT m.match_id AS matchId, m.game_start AS gameStart, m.game_duration AS gameDuration, p.puuid
       FROM matches m
       JOIN participants p ON p.match_id = m.match_id
       LEFT JOIN game_ranks r ON r.match_id = m.match_id AND r.puuid = p.puuid
       WHERE m.game_start > ? AND m.queue_id IN (${QUEUE_IDS}) AND m.is_remake = 0 AND r.puuid IS NULL AND p.puuid != ''
       ORDER BY m.game_start DESC`,
    )
    .all(now - 2 * DAY_MS) as { matchId: string; gameStart: number; gameDuration: number; puuid: string }[];
  return [...Map.groupBy(rows.filter((r) => endedLately(r, now)), (r) => r.matchId)].map(([matchId, players]) => ({ matchId, puuids: players.map((p) => p.puuid) }));
}

export function gameRanks(db: Db, matchId: string): GameRanksDto | null {
  const rows = db.select().from(table).where(eq(table.matchId, matchId)).all();
  if (!rows.length) return null;
  return { takenAt: Math.max(...rows.map((r) => r.takenAt)), players: Object.fromEntries(rows.map((r) => [r.puuid, r.ranks])) };
}
