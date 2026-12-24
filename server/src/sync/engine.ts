import { PALETTE_COLORS, parseRiotId, PLATFORMS, RANKED_QUEUE_TYPES, type ErrorCode, type LiveGameDto, type Platform } from "@los/shared";
import { asc, eq, inArray, sql } from "drizzle-orm";
import type { Db } from "../db/client.ts";
import { accounts, mastery, masterySnapshots, matches, matchQueue, participants } from "../db/schema.ts";
import { endedLately, gamesMissingRanks, saveGameRank } from "../ingest/gameRanks.ts";
import { storeMatch } from "../ingest/store.ts";
import { recordRank } from "../ranked.ts";
import { RiotApiError, RiotAuthError, type RiotClient } from "../riot/client.ts";
import { platformOfMatch } from "../riot/platform.ts";
import type { ChampionMasteryDto, CurrentGameInfo } from "../riot/types.ts";

const RANK_REFRESH_MS = 6 * 60 * 60 * 1000;
const DAILY_MS = 24 * 60 * 60 * 1000;
const AUTH_PAUSE_MS = 5 * 60 * 1000;
const IDLE_MS = 15_000;
const MAX_ATTEMPTS = 3;
const RANKS_RETRY_MS = 10 * 60 * 1000;

type Account = typeof accounts.$inferSelect;

/** A problem with what the person asked for; the code lets the UI say it in their language. */
export class UserError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly params: Record<string, string | number> = {},
  ) {
    super(message);
  }
}

export function toLiveGame(puuid: string, game: CurrentGameInfo): LiveGameDto {
  const me = game.participants.find((p) => p.puuid === puuid);
  return {
    puuid,
    gameId: game.gameId,
    queueId: game.gameQueueConfigId ?? 0,
    gameMode: game.gameMode,
    gameStartTime: game.gameStartTime,
    championId: me?.championId ?? 0,
    participants: game.participants.map((p) => ({
      puuid: p.puuid ?? "",
      // A bot has no Riot ID: the scout names it.
      riotId: p.bot ? "" : (p.riotId ?? ""),
      championId: p.championId,
      teamId: p.teamId,
      spell1Id: p.spell1Id ?? 0,
      spell2Id: p.spell2Id ?? 0,
      runes: p.perks?.perkIds ?? [],
      primaryStyle: p.perks?.perkStyle ?? 0,
      subStyle: p.perks?.perkSubStyle ?? 0,
    })),
    bans: game.bannedChampions.filter((b) => b.championId > 0).map((b) => ({ championId: b.championId, teamId: b.teamId })),
  };
}

/**
 * Two loops sharing one rate limiter:
 * - poll: every POLL_INTERVAL, per account: live game, new match ids, rank every 6h, mastery daily;
 * - worker: drains the match queue (new games first, then their players' ranks), then pages back through history.
 */
export class SyncEngine {
  readonly live = new Map<string, LiveGameDto>();
  lastError: string | null = null;
  lastErrorCode: ErrorCode | null = null;
  private pausedUntil = 0;
  private sleepers = new Set<() => void>();
  /** Games some of whose players' ranks could not be read, and when to try again. */
  private rankRetries = new Map<string, { attempts: number; at: number }>();
  private stopped = false;

  constructor(
    private db: Db,
    private riot: RiotClient,
    private options: { pollIntervalSeconds: number; backfill: boolean; backfillTimelines: boolean },
  ) {}

  start() {
    if (!this.riot.configured) {
      this.lastError = "RIOT_API_KEY is not set: add it to .env and restart.";
      this.lastErrorCode = "keyMissing";
      console.warn(`[sync] ${this.lastError}`);
      return;
    }
    void this.pollLoop();
    void this.workerLoop();
  }

  stop() {
    this.stopped = true;
    this.wake();
  }

  /** Runs the next poll now instead of waiting for the interval. */
  pollNow() {
    this.wake();
  }

  private wake() {
    for (const done of [...this.sleepers]) done();
  }

  private sleep(ms: number) {
    return new Promise<void>((resolve) => {
      const done = () => {
        clearTimeout(timer);
        this.sleepers.delete(done);
        resolve();
      };
      const timer = setTimeout(done, ms);
      this.sleepers.add(done);
    });
  }

  private handleError(error: unknown, account?: Account) {
    const message = error instanceof Error ? error.message : String(error);
    if (error instanceof RiotAuthError) {
      this.pausedUntil = Date.now() + AUTH_PAUSE_MS;
      this.lastError = message;
      this.lastErrorCode = error.code;
    } else if (account) {
      this.db.update(accounts).set({ lastError: message }).where(eq(accounts.puuid, account.puuid)).run();
    } else {
      this.lastError = message;
      this.lastErrorCode = null;
    }
    console.error(`[sync] ${account ? `${account.gameName}#${account.tagLine}: ` : ""}${message}`);
  }

  private async pollLoop() {
    while (!this.stopped) {
      if (Date.now() >= this.pausedUntil) {
        for (const account of this.db.select().from(accounts).all()) {
          try {
            await this.pollAccount(account);
          } catch (error) {
            this.handleError(error, account);
            if (error instanceof RiotAuthError) break;
          }
        }
      }
      await this.sleep(this.options.pollIntervalSeconds * 1000);
    }
  }

  private async pollAccount(account: Account) {
    const platform = account.platform as Platform;
    const now = Date.now();

    const game = await this.riot.activeGame(platform, account.puuid);
    if (game) this.live.set(account.puuid, toLiveGame(account.puuid, game));
    else this.live.delete(account.puuid);

    if (await this.pollNewMatches(account)) this.wake();

    if (!account.lastRankAt || now - account.lastRankAt > RANK_REFRESH_MS) {
      recordRank(this.db, account.puuid, await this.riot.leagueEntries(platform, account.puuid));
      this.db.update(accounts).set({ lastRankAt: now }).where(eq(accounts.puuid, account.puuid)).run();
    }

    if (!account.lastMasteryAt || now - account.lastMasteryAt > DAILY_MS) {
      await this.refreshProfile(account);
      this.recordMastery(account.puuid, await this.riot.masteries(platform, account.puuid), now);
      this.db.update(accounts).set({ lastMasteryAt: now }).where(eq(accounts.puuid, account.puuid)).run();
    }

    this.db.update(accounts).set({ lastSyncAt: now, lastError: null }).where(eq(accounts.puuid, account.puuid)).run();
    this.lastError = null;
    this.lastErrorCode = null;
  }

  /**
   * Queues the latest games. After downtime more than one page can be new: keep paging until a known game shows up,
   * so the gap is filled even when the backfill is finished or turned off. A first poll reads one page only.
   */
  private async pollNewMatches(account: Account): Promise<number> {
    const platform = account.platform as Platform;
    let added = 0;
    for (let start = 0, count = 20; start < 1000; start += count, count = 100) {
      const ids = await this.riot.matchIds(platform, account.puuid, { start, count });
      const fresh = this.enqueue(ids, account.puuid, 0);
      added += fresh;
      const reachedKnownGame = fresh < ids.length;
      if (reachedKnownGame || ids.length < count || account.lastSyncAt === null) break;
    }
    return added;
  }

  /** Riot IDs and profile icons change; refresh them once a day. */
  private async refreshProfile(account: Account) {
    const platform = account.platform as Platform;
    const [riotAccount, summoner] = await Promise.all([
      this.riot.accountByPuuid(platform, account.puuid),
      this.riot.summoner(platform, account.puuid),
    ]);
    this.db
      .update(accounts)
      .set({
        gameName: riotAccount.gameName ?? account.gameName,
        tagLine: riotAccount.tagLine ?? account.tagLine,
        profileIconId: summoner?.profileIconId ?? account.profileIconId,
        summonerLevel: summoner?.summonerLevel ?? account.summonerLevel,
      })
      .where(eq(accounts.puuid, account.puuid))
      .run();
  }

  private recordMastery(puuid: string, entries: ChampionMasteryDto[], now: number) {
    const current = new Map(
      this.db.select().from(mastery).where(eq(mastery.puuid, puuid)).all().map((m) => [m.championId, m]),
    );
    this.db.transaction((tx) => {
      for (const e of entries) {
        const before = current.get(e.championId);
        const season = { milestone: e.championSeasonMilestone ?? 0, grades: e.milestoneGrades ?? [], tokens: e.tokensEarned ?? 0 };
        const played = !before || before.points !== e.championPoints || before.level !== e.championLevel;
        // The season part can change alone: a new season resets it, and older rows never had it.
        if (!played && before.milestone === season.milestone && before.tokens === season.tokens && before.grades?.join() === season.grades.join()) continue;
        const row = { puuid, championId: e.championId, level: e.championLevel, points: e.championPoints, lastPlayTime: e.lastPlayTime, ...season, updatedAt: now };
        tx.insert(mastery).values(row).onConflictDoUpdate({ target: [mastery.puuid, mastery.championId], set: row }).run();
        if (!played) continue;
        tx.insert(masterySnapshots)
          .values({ puuid, championId: e.championId, level: e.championLevel, points: e.championPoints, takenAt: now })
          .run();
      }
    });
  }

  /** Queues ids not stored or queued yet; returns how many were new. */
  private enqueue(ids: string[], puuid: string, priority: 0 | 1) {
    if (!ids.length) return 0;
    const known = new Set([
      ...this.db.select({ id: matches.matchId }).from(matches).where(inArray(matches.matchId, ids)).all().map((r) => r.id),
      ...this.db.select({ id: matchQueue.matchId }).from(matchQueue).where(inArray(matchQueue.matchId, ids)).all().map((r) => r.id),
    ]);
    const fresh = ids.filter((id) => !known.has(id));
    const now = Date.now();
    if (fresh.length) {
      this.db
        .insert(matchQueue)
        .values(fresh.map((matchId) => ({ matchId, discoveredBy: puuid, priority, status: "pending" as const, discoveredAt: now })))
        .run();
    }
    return fresh.length;
  }

  private async workerLoop() {
    while (!this.stopped) {
      if (Date.now() < this.pausedUntil) {
        await this.sleep(this.pausedUntil - Date.now());
        continue;
      }
      try {
        const next = this.db
          .select()
          .from(matchQueue)
          .where(eq(matchQueue.status, "pending"))
          .orderBy(asc(matchQueue.priority), asc(sql`rowid`))
          .get();
        if (next?.priority === 0) {
          await this.fetchMatch(next);
          continue;
        }
        // Before the old games, which can wait: a rank read later is no longer the one the game was played at.
        if (await this.readGameRanks()) continue;
        if (next) {
          await this.fetchMatch(next);
          continue;
        }
        if (this.options.backfill && (await this.backfillPage())) continue;
      } catch (error) {
        this.handleError(error);
      }
      await this.sleep(IDLE_MS);
    }
  }

  private async fetchMatch(item: typeof matchQueue.$inferSelect) {
    const platform = platformOfMatch(item.matchId);
    const setStatus = (status: "done" | "missing" | "error" | "pending", lastError: string | null = null) =>
      this.db
        .update(matchQueue)
        .set({ status, lastError, attempts: item.attempts + 1 })
        .where(eq(matchQueue.matchId, item.matchId))
        .run();

    if (!platform) return setStatus("error", "Unknown platform in match id");
    try {
      const match = await this.riot.match(platform, item.matchId);
      if (!match) return setStatus("missing");
      const withTimeline = item.priority === 0 || this.options.backfillTimelines;
      const timeline = withTimeline ? await this.riot.timeline(platform, item.matchId) : null;
      const rows = storeMatch(this.db, match, timeline);
      setStatus("done");

      const isRanked = String(rows.match.queueId) in RANKED_QUEUE_TYPES;
      if (item.priority === 0 && isRanked && !rows.match.isRemake) await this.snapshotRankAfter(rows.match, rows.participants.map((p) => p.puuid));
    } catch (error) {
      if (error instanceof RiotAuthError) throw error;
      const retry = item.attempts + 1 < MAX_ATTEMPTS && !(error instanceof RiotApiError && error.status === 400);
      setStatus(retry ? "pending" : "error", error instanceof Error ? error.message : String(error));
      if (!retry) console.error(`[sync] giving up on ${item.matchId}: ${error}`);
    }
  }

  private async snapshotRankAfter(match: { matchId: string; gameStart: number; gameDuration: number }, puuids: string[]) {
    const tracked = this.db.select().from(accounts).where(inArray(accounts.puuid, puuids)).all();
    for (const account of tracked) {
      const entries = await this.riot.leagueEntries(account.platform as Platform, account.puuid);
      recordRank(this.db, account.puuid, entries, { afterMatch: true });
      if (endedLately(match)) saveGameRank(this.db, match.matchId, account.puuid, entries);
      this.db.update(accounts).set({ lastRankAt: Date.now() }).where(eq(accounts.puuid, account.puuid)).run();
    }
  }

  /**
   * Reads the ranks still missing in the latest ranked game that just ended. Going by what is missing rather than by the
   * game just fetched, a restart or a failure in between loses nothing. Returns false when no game waits for them.
   */
  private async readGameRanks(): Promise<boolean> {
    const now = Date.now();
    const game = gamesMissingRanks(this.db, now).find(({ matchId }) => {
      const retry = this.rankRetries.get(matchId);
      return !retry || (retry.attempts < MAX_ATTEMPTS && retry.at <= now);
    });
    const platform = game && platformOfMatch(game.matchId);
    if (!platform) return false;
    let failure: unknown;
    for (const puuid of game.puuids) {
      try {
        saveGameRank(this.db, game.matchId, puuid, await this.riot.leagueEntries(platform, puuid));
      } catch (error) {
        if (error instanceof RiotAuthError) throw error;
        failure = error;
      }
    }
    if (failure) {
      const attempts = (this.rankRetries.get(game.matchId)?.attempts ?? 0) + 1;
      this.rankRetries.set(game.matchId, { attempts, at: Date.now() + RANKS_RETRY_MS });
      console.error(`[sync] some ranks of ${game.matchId} could not be read (try ${attempts} of ${MAX_ATTEMPTS}): ${failure}`);
    } else this.rankRetries.delete(game.matchId);
    return true;
  }

  /** Queues one more page (100 ids) of an account's older games. Returns false when every account is done. */
  private async backfillPage(): Promise<boolean> {
    const account = this.db.select().from(accounts).where(eq(accounts.backfillDone, false)).orderBy(asc(accounts.addedAt)).get();
    if (!account) return false;
    const ids = await this.riot.matchIds(account.platform as Platform, account.puuid, { start: account.backfillCursor, count: 100 });
    this.enqueue(ids, account.puuid, 1);
    this.db
      .update(accounts)
      .set({ backfillCursor: account.backfillCursor + ids.length, backfillDone: ids.length < 100 })
      .where(eq(accounts.puuid, account.puuid))
      .run();
    return true;
  }

  /** Tracks a Riot account and returns its puuid. With `reuse`, an account already tracked is returned instead of refused. */
  async addAccount(riotId: string, requested: Platform | "auto", { reuse = false } = {}) {
    const parsed = parseRiotId(riotId);
    if (!parsed) throw new UserError("invalidRiotId", 'Use the full Riot ID, like "Name#EUW".');
    const { gameName, tagLine } = parsed;

    const lookupPlatform: Platform = requested === "auto" ? "euw1" : requested;
    const riotAccount = await this.riot.accountByRiotId(lookupPlatform, gameName, tagLine);
    if (!riotAccount) throw new UserError("accountNotFound", `No Riot account named ${gameName}#${tagLine}.`, { riotId: `${gameName}#${tagLine}` });
    if (this.db.select().from(accounts).where(eq(accounts.puuid, riotAccount.puuid)).get()) {
      if (reuse) return riotAccount.puuid;
      throw new UserError("alreadyTracked", "This account is already tracked.");
    }

    const platform = requested === "auto" ? await this.riot.activePlatform(riotAccount.puuid) : requested;
    if (!platform) throw new UserError("serverNotDetected", "Could not detect the server: pick it in the list.");
    const summoner = await this.riot.summoner(platform, riotAccount.puuid);
    if (!summoner) throw new UserError("noLeagueAccount", `${gameName}#${tagLine} has no League account on ${platform.toUpperCase()}.`, {
        riotId: `${gameName}#${tagLine}`,
        server: PLATFORMS[platform].label,
      });

    // The palette color fewest accounts have, the first one on a tie: no two accounts share one until all eight are taken.
    const uses = new Map<string, number>(PALETTE_COLORS.map((c) => [c, 0]));
    for (const { color } of this.db.select({ color: accounts.color }).from(accounts).all()) if (uses.has(color)) uses.set(color, uses.get(color)! + 1);
    const color = PALETTE_COLORS.reduce((best, c) => (uses.get(c)! < uses.get(best)! ? c : best));

    this.db
      .insert(accounts)
      .values({
        puuid: riotAccount.puuid,
        gameName: riotAccount.gameName ?? gameName,
        tagLine: riotAccount.tagLine ?? tagLine,
        platform,
        profileIconId: summoner.profileIconId,
        summonerLevel: summoner.summonerLevel,
        color,
        addedAt: Date.now(),
        backfillDone: !this.options.backfill,
      })
      .run();
    this.pollNow();
    return riotAccount.puuid;
  }

  removeAccount(puuid: string) {
    this.db.delete(accounts).where(eq(accounts.puuid, puuid)).run();
    this.db.delete(mastery).where(eq(mastery.puuid, puuid)).run();
    this.live.delete(puuid);
  }

  queueCounts(puuid?: string) {
    const rows = this.db
      .select({ status: matchQueue.status, n: sql<number>`count(*)` })
      .from(matchQueue)
      .where(puuid ? eq(matchQueue.discoveredBy, puuid) : undefined)
      .groupBy(matchQueue.status)
      .all();
    const counts = { pending: 0, done: 0, missing: 0, error: 0 };
    for (const r of rows) counts[r.status] = r.n;
    return counts;
  }

  storedCount(puuid: string) {
    return this.db.select({ n: sql<number>`count(*)` }).from(participants).where(eq(participants.puuid, puuid)).get()?.n ?? 0;
  }
}
