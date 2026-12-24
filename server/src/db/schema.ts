import { blob, index, integer, primaryKey, real, sqliteTable, text } from "drizzle-orm/sqlite-core";
import type { ParticipantExtras, ParticipantFeats, PlayerRank } from "@los/shared";

export const accounts = sqliteTable("accounts", {
  puuid: text("puuid").primaryKey(),
  gameName: text("game_name").notNull(),
  tagLine: text("tag_line").notNull(),
  platform: text("platform").notNull(),
  profileIconId: integer("profile_icon_id").notNull().default(0),
  summonerLevel: integer("summoner_level").notNull().default(0),
  /** A palette color ("s1"…"s8", which follow the light or dark theme) or a custom "#rrggbb"; everyone sees the same. */
  color: text("color").notNull().default("s1"),
  /** Set by the admin: members can no longer change the color. */
  colorLocked: integer("color_locked", { mode: "boolean" }).notNull().default(false),
  /** The admin's own note on this account; members never see it. */
  note: text("note").notNull().default(""),
  addedAt: integer("added_at").notNull(),
  lastSyncAt: integer("last_sync_at"),
  backfillCursor: integer("backfill_cursor").notNull().default(0),
  backfillDone: integer("backfill_done", { mode: "boolean" }).notNull().default(false),
  lastRankAt: integer("last_rank_at"),
  lastMasteryAt: integer("last_mastery_at"),
  lastError: text("last_error"),
});

/** Raw Riot JSON (gzipped) is the source of truth; every other match table is rebuilt from it by `bun run reextract`. */
export const matches = sqliteTable(
  "matches",
  {
    matchId: text("match_id").primaryKey(),
    platformId: text("platform_id").notNull(),
    queueId: integer("queue_id").notNull(),
    gameMode: text("game_mode").notNull(),
    mapId: integer("map_id").notNull(),
    gameVersion: text("game_version").notNull(),
    patch: text("patch").notNull(),
    gameStart: integer("game_start").notNull(),
    gameDuration: integer("game_duration").notNull(),
    isRemake: integer("is_remake", { mode: "boolean" }).notNull(),
    raw: blob("raw", { mode: "buffer" }).notNull(),
    timelineRaw: blob("timeline_raw", { mode: "buffer" }),
    fetchedAt: integer("fetched_at").notNull(),
  },
  (t) => [index("matches_start_idx").on(t.gameStart), index("matches_queue_idx").on(t.queueId)],
);

export const participants = sqliteTable(
  "participants",
  {
    matchId: text("match_id").notNull(),
    participantId: integer("participant_id").notNull(),
    puuid: text("puuid").notNull(),
    gameName: text("game_name").notNull(),
    tagLine: text("tag_line").notNull(),
    /** 100 or 200; in Arena, the number of the player's own small team. */
    teamId: integer("team_id").notNull(),
    /** The team's final place in Arena; null in every other mode. */
    placement: integer("placement"),
    win: integer("win", { mode: "boolean" }).notNull(),
    championId: integer("champion_id").notNull(),
    champLevel: integer("champ_level").notNull(),
    position: text("position").notNull(),
    kills: integer("kills").notNull(),
    deaths: integer("deaths").notNull(),
    assists: integer("assists").notNull(),
    cs: integer("cs").notNull(),
    gold: integer("gold").notNull(),
    damage: integer("damage").notNull(),
    damageTaken: integer("damage_taken").notNull(),
    vision: integer("vision").notNull(),
    wardsPlaced: integer("wards_placed").notNull(),
    wardsKilled: integer("wards_killed").notNull(),
    controlWards: integer("control_wards").notNull(),
    kp: real("kp").notNull(),
    damageShare: real("damage_share").notNull(),
    largestMultiKill: integer("largest_multi_kill").notNull(),
    pentaKills: integer("penta_kills").notNull(),
    soloKills: integer("solo_kills").notNull(),
    timeDead: integer("time_dead").notNull(),
    firstBlood: integer("first_blood", { mode: "boolean" }).notNull(),
    items: text("items", { mode: "json" }).$type<number[]>().notNull(),
    spell1: integer("spell1").notNull(),
    spell2: integer("spell2").notNull(),
    keystone: integer("keystone").notNull(),
    primaryStyle: integer("primary_style").notNull(),
    subStyle: integer("sub_style").notNull(),
    runes: text("runes", { mode: "json" }).$type<number[]>().notNull(),
    /** Stat shards: offense, flex, defense. Empty for games stored before they were extracted. */
    shards: text("shards", { mode: "json" }).$type<number[]>().notNull().default([]),
    /** The up to three numbers Riot keeps for each of `runes`, in the same order. */
    runeVars: text("rune_vars", { mode: "json" }).$type<number[][]>().notNull().default([]),
    /** Arena's augments, in the order they were picked. */
    augments: text("augments", { mode: "json" }).$type<number[]>().notNull().default([]),
    opponentParticipantId: integer("opponent_participant_id"),
    gold10: integer("gold10"),
    cs10: integer("cs10"),
    xp10: integer("xp10"),
    gold15: integer("gold15"),
    roleBoundItem: integer("role_bound_item").notNull().default(0),
    questRole: text("quest_role"),
    questDone: integer("quest_done", { mode: "boolean" }),
    questAt: integer("quest_at"),
    /** To turrets and epic monsters. These three are null in games stored before they were extracted. */
    objectiveDamage: integer("objective_damage"),
    /** Seconds enemies spent under this player's crowd control, as Riot weighs it. */
    ccTime: integer("cc_time"),
    /** Heals and shields given to allies. */
    healShield: integer("heal_shield"),
    /** What the recap adds up (pings, casts, multikills…). Empty for games stored before they were extracted. */
    extras: text("extras", { mode: "json" }).$type<ParticipantExtras>().notNull().default({}),
    /** What the champion page adds up: feats, and damage by ability around kills and deaths. Empty for games stored before. */
    feats: text("feats", { mode: "json" }).$type<ParticipantFeats>().notNull().default({}),
  },
  (t) => [
    primaryKey({ columns: [t.matchId, t.participantId] }),
    index("participants_puuid_idx").on(t.puuid),
    // Everyone who played a role, or a champion in it: what a game is compared with.
    index("participants_role_idx").on(t.position, t.championId),
  ],
);

export const teams = sqliteTable(
  "teams",
  {
    matchId: text("match_id").notNull(),
    teamId: integer("team_id").notNull(),
    win: integer("win", { mode: "boolean" }).notNull(),
    bans: text("bans", { mode: "json" }).$type<number[]>().notNull(),
    baron: integer("baron").notNull(),
    dragon: integer("dragon").notNull(),
    riftHerald: integer("rift_herald").notNull(),
    horde: integer("horde").notNull(),
    atakhan: integer("atakhan").notNull(),
    tower: integer("tower").notNull(),
    inhibitor: integer("inhibitor").notNull(),
    champion: integer("champion").notNull(),
  },
  (t) => [primaryKey({ columns: [t.matchId, t.teamId] })],
);

export const killEvents = sqliteTable(
  "kill_events",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    matchId: text("match_id").notNull(),
    t: integer("t").notNull(),
    killer: integer("killer").notNull(),
    victim: integer("victim").notNull(),
    assists: text("assists", { mode: "json" }).$type<number[]>().notNull(),
    x: integer("x").notNull(),
    y: integer("y").notNull(),
  },
  // Holds all that the map and the nemeses read, so they never open the table itself.
  (t) => [index("kill_events_players_idx").on(t.matchId, t.killer, t.victim, t.t, t.x, t.y)],
);

/** Match ids waiting to be fetched. Priority 0 = new games found by polling, 1 = history backfill. */
/** Every item each player bought, in order, from the timeline; undone purchases removed, sold ones flagged. */
export const itemBuys = sqliteTable(
  "item_buys",
  {
    matchId: text("match_id").notNull(),
    participantId: integer("participant_id").notNull(),
    itemId: integer("item_id").notNull(),
    /** Milliseconds into the game. */
    t: integer("t").notNull(),
    sold: integer("sold", { mode: "boolean" }).notNull().default(false),
  },
  (t) => [index("item_buys_match_idx").on(t.matchId, t.participantId)],
);

export const matchQueue = sqliteTable(
  "match_queue",
  {
    matchId: text("match_id").primaryKey(),
    discoveredBy: text("discovered_by").notNull(),
    priority: integer("priority").notNull(),
    status: text("status", { enum: ["pending", "done", "missing", "error"] }).notNull(),
    attempts: integer("attempts").notNull().default(0),
    discoveredAt: integer("discovered_at").notNull(),
    lastError: text("last_error"),
  },
  (t) => [index("match_queue_status_idx").on(t.status, t.priority)],
);

/** Small key/value store for the app's own bookkeeping (e.g. which version of `extract` built the stats tables). */
export const meta = sqliteTable("meta", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

/** Rank is only ever "current" in the API: history exists from the snapshots this app takes. */
export const rankSnapshots = sqliteTable(
  "rank_snapshots",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    puuid: text("puuid").notNull(),
    queueType: text("queue_type").notNull(),
    tier: text("tier").notNull(),
    division: text("division").notNull(),
    lp: integer("lp").notNull(),
    wins: integer("wins").notNull(),
    losses: integer("losses").notNull(),
    hotStreak: integer("hot_streak", { mode: "boolean" }).notNull(),
    value: integer("value").notNull(),
    takenAt: integer("taken_at").notNull(),
    /** The game this snapshot follows, when it was taken right after ingesting that game. */
    lastMatchId: text("last_match_id"),
  },
  (t) => [index("rank_snapshots_puuid_idx").on(t.puuid, t.queueType, t.takenAt)],
);

/**
 * Everyone's ranks as read just after a ranked game. Riot never tells a past rank, so these rows cannot be made again:
 * they are not rebuilt from `matches` like the other tables about a game.
 */
export const gameRanks = sqliteTable(
  "game_ranks",
  {
    matchId: text("match_id").notNull(),
    puuid: text("puuid").notNull(),
    /** Solo/Duo and Flex; [] is an unranked player. */
    ranks: text("ranks", { mode: "json" }).$type<PlayerRank[]>().notNull(),
    takenAt: integer("taken_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.matchId, t.puuid] })],
);

export const mastery = sqliteTable(
  "mastery",
  {
    puuid: text("puuid").notNull(),
    championId: integer("champion_id").notNull(),
    level: integer("level").notNull(),
    points: integer("points").notNull(),
    lastPlayTime: integer("last_play_time").notNull(),
    /** This season's milestone, the grades towards the next one, and the tokens towards the next level; null before they were read. */
    milestone: integer("milestone"),
    grades: text("grades", { mode: "json" }).$type<string[]>(),
    tokens: integer("tokens"),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.puuid, t.championId] })],
);

export const masterySnapshots = sqliteTable(
  "mastery_snapshots",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    puuid: text("puuid").notNull(),
    championId: integer("champion_id").notNull(),
    level: integer("level").notNull(),
    points: integer("points").notNull(),
    takenAt: integer("taken_at").notNull(),
  },
  (t) => [index("mastery_snapshots_idx").on(t.puuid, t.championId, t.takenAt)],
);

/** People who sign in. The first one is the admin; the others see only the accounts the admin shares with them. */
export const users = sqliteTable("users", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  /** Lowercase, unique. */
  username: text("username").notNull().unique(),
  /** Argon2id, from Bun.password. */
  passwordHash: text("password_hash").notNull(),
  role: text("role", { enum: ["admin", "member"] }).notNull(),
  /** JSON object of the permissions the admin set for this member; the others keep their default. */
  permissions: text("permissions").notNull().default("{}"),
  createdAt: integer("created_at").notNull(),
});

/** One row per signed-in browser; `id` is the SHA-256 of the cookie's token, so the database never holds a usable token. */
export const sessions = sqliteTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: integer("created_at").notNull(),
    lastSeenAt: integer("last_seen_at").notNull(),
    expiresAt: integer("expires_at").notNull(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

/** The tracked accounts a member may see. Admins see every account and have no rows here. */
export const userAccounts = sqliteTable(
  "user_accounts",
  {
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    puuid: text("puuid")
      .notNull()
      .references(() => accounts.puuid, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.userId, t.puuid] })],
);

/**
 * One-time links: an invitation (from the admin, or a member allowed to invite) creates a member who sees `puuids`; a
 * reset (the admin's) sets a new password for `userId`. Only the SHA-256 of the link's token is kept, and a link is
 * deleted once used.
 */
export const invites = sqliteTable(
  "invites",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    tokenHash: text("token_hash").notNull().unique(),
    kind: text("kind", { enum: ["invite", "reset"] }).notNull(),
    userId: integer("user_id").references(() => users.id, { onDelete: "cascade" }),
    /** JSON array of the accounts an invitation shares. */
    puuids: text("puuids").notNull().default("[]"),
    /** Who made the link; their links go with them. */
    createdBy: integer("created_by").references(() => users.id, { onDelete: "cascade" }),
    createdAt: integer("created_at").notNull(),
    expiresAt: integer("expires_at").notNull(),
  },
  (t) => [index("invites_user_idx").on(t.userId)],
);

/** A member asking the admin to track a Riot account; approving it adds the account (if needed) and shares it with them. */
export const followRequests = sqliteTable(
  "follow_requests",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    riotId: text("riot_id").notNull(),
    /** A platform id, or "auto" to let the server find it. */
    platform: text("platform").notNull(),
    message: text("message").notNull().default(""),
    status: text("status", { enum: ["pending", "approved", "declined"] }).notNull().default("pending"),
    createdAt: integer("created_at").notNull(),
    decidedAt: integer("decided_at"),
  },
  (t) => [index("follow_requests_user_idx").on(t.userId)],
);
