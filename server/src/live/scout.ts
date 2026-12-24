import { ARENA_MODE, type GameRanksDto, type LiveGameDto, type PlayerRank, type LiveScoutDto, type LiveScoutPlayerDto, type Platform, type ScoutHistory } from "@los/shared";
import type { Db } from "../db/client.ts";
import { toRanks } from "../ingest/gameRanks.ts";
import type { ChampionMasteryDto, LeagueEntryDto } from "../riot/types.ts";

/** What the scout asks Riot; the demo answers it with made-up ranks. */
export interface ScoutLookup {
  /** Whether Riot's limit leaves room for that many calls now; without it, there always is. */
  hasRoom?(platform: Platform, calls: number): boolean;
  leagueEntries(platform: Platform, puuid: string): Promise<LeagueEntryDto[]>;
  championMastery(platform: Platform, puuid: string, championId: number): Promise<ChampionMasteryDto | null>;
}

/** Ranks and mastery barely move during a game: one look per player every 15 minutes is plenty. */
const TTL_MS = 15 * 60 * 1000;
const MAX_ENTRIES = 1000;

const toMastery = (m: ChampionMasteryDto | null) =>
  m ? { level: m.championLevel, points: m.championPoints, lastPlayTime: m.lastPlayTime } : { level: 0, points: 0, lastPlayTime: 0 };

/**
 * Who you are up against: each player's rank and mastery on their champion (Riot, cached), the games your accounts already
 * shared with them, and the scouted account's record with or against each champion (both from the local database).
 */
export class Scout {
  private cache = new Map<string, { at: number; value: Promise<unknown> }>();
  /** Players `ranksNow` is asking Riot about: several pages at once must fit in the limit together. */
  private asking = 0;

  constructor(
    private db: Db,
    private lookup: ScoutLookup,
    private now = () => Date.now(),
  ) {}

  private cached<T>(key: string, load: () => Promise<T>): Promise<T> {
    const now = this.now();
    const hit = this.cache.get(key);
    if (hit && now - hit.at < TTL_MS) return hit.value as Promise<T>;
    if (this.cache.size >= MAX_ENTRIES) {
      for (const [k, v] of this.cache) if (now - v.at >= TTL_MS) this.cache.delete(k);
      if (this.cache.size >= MAX_ENTRIES) this.cache.clear();
    }
    const value = load();
    this.cache.set(key, { at: now, value });
    // A failed look is not kept: the next refresh asks again.
    value.catch(() => {
      if (this.cache.get(key)?.value === value) this.cache.delete(key);
    });
    return value;
  }

  private ranks(platform: Platform, puuid: string): Promise<PlayerRank[]> {
    return this.cached(`rank:${platform}:${puuid}`, () => this.lookup.leagueEntries(platform, puuid)).then(toRanks);
  }

  /**
   * These players' ranks today, for a game already played. Null when Riot's limit leaves no room for it now; throws when
   * Riot answered for nobody.
   */
  async ranksNow(platform: Platform, puuids: string[]): Promise<GameRanksDto | null> {
    const now = this.now();
    const fresh = puuids.filter((puuid) => now - (this.cache.get(`rank:${platform}:${puuid}`)?.at ?? -Infinity) >= TTL_MS).length;
    if (fresh && this.lookup.hasRoom && !this.lookup.hasRoom(platform, this.asking + fresh)) return null;
    this.asking += fresh;
    const answers = await Promise.allSettled(puuids.map((puuid) => this.ranks(platform, puuid))).finally(() => (this.asking -= fresh));
    const failure = answers.find((a) => a.status === "rejected");
    if (failure && answers.every((a) => a.status === "rejected")) throw failure.reason;
    return { takenAt: now, players: Object.fromEntries(answers.flatMap((a, i) => (a.status === "fulfilled" ? [[puuids[i], a.value]] : []))) };
  }

  private history(puuid: string, visible: string[]): { together: ScoutHistory; against: ScoutHistory } {
    const empty = () => ({ games: 0, wins: 0, last: null as number | null });
    const together = empty();
    const against = empty();
    if (!puuid || !visible.length) return { together, against };
    // One line per game: two of your accounts in the same game count it once, from the first account's side.
    const rows = this.db.$client
      .query(
        `SELECT MAX(o.team_id = p.team_id) AS same, MAX(p.win) AS win, m.game_start AS start
         FROM participants p
         JOIN participants o ON o.match_id = p.match_id AND o.puuid = ?
         JOIN matches m ON m.match_id = p.match_id
         WHERE p.puuid IN (${visible.map(() => "?").join(",")}) AND p.puuid != ? AND m.is_remake = 0
         GROUP BY p.match_id`,
      )
      .all(puuid, ...visible, puuid) as { same: number; win: number; start: number }[];
    for (const r of rows) {
      const h = r.same ? together : against;
      h.games++;
      if (r.win) h.wins++;
      h.last = Math.max(h.last ?? 0, r.start);
    }
    return { together, against };
  }

  /** The scouted account's games on this champion, with it in its team, or against it. */
  private championRecord(scouted: string, championId: number, side: "self" | "ally" | "enemy") {
    const row =
      side === "self"
        ? this.db.$client
            .query(
              `SELECT COUNT(*) AS games, COALESCE(SUM(p.win), 0) AS wins FROM participants p JOIN matches m ON m.match_id = p.match_id
               WHERE p.puuid = ? AND p.champion_id = ? AND m.is_remake = 0`,
            )
            .get(scouted, championId)
        : this.db.$client
            .query(
              `SELECT COUNT(DISTINCT p.match_id) AS games, COUNT(DISTINCT CASE WHEN p.win THEN p.match_id END) AS wins
               FROM participants p
               JOIN participants o ON o.match_id = p.match_id AND o.champion_id = ? AND o.puuid != p.puuid AND (o.team_id = p.team_id) = ?
               JOIN matches m ON m.match_id = p.match_id
               WHERE p.puuid = ? AND m.is_remake = 0`,
            )
            .get(championId, side === "ally" ? 1 : 0, scouted);
    const { games, wins } = row as { games: number; wins: number };
    return { games, wins };
  }

  async scout(game: LiveGameDto, platform: Platform, visible: string[]): Promise<LiveScoutDto> {
    const seen = new Set(visible);
    const myTeam = game.participants.find((p) => p.puuid === game.puuid)?.teamId;
    const players = await Promise.all(
      game.participants.map(async (p): Promise<LiveScoutPlayerDto> => {
        const [ranks, mastery] = await Promise.all([
          p.puuid ? this.ranks(platform, p.puuid).catch(() => null) : null,
          p.puuid && p.championId > 0
            ? this.cached(`mastery:${platform}:${p.puuid}:${p.championId}`, () => this.lookup.championMastery(platform, p.puuid, p.championId)).then(toMastery, () => null)
            : null,
        ]);
        // Riot puts every Arena player in the same team until the game ends.
        const side = p.puuid === game.puuid ? "self" : game.gameMode === ARENA_MODE ? null : p.teamId === myTeam ? "ally" : "enemy";
        return {
          ...p,
          tracked: !!p.puuid && seen.has(p.puuid),
          ranks,
          mastery,
          ...this.history(p.puuid, visible),
          champion: side && this.championRecord(game.puuid, p.championId, side),
        };
      }),
    );
    return { game, players };
  }
}
