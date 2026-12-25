import type { ParticipantFeats } from "./feats.ts";
import type { ItemKind } from "./items.ts";
import type { HexBin } from "./map.ts";
import type { ParticipantStatKey, Ping, Platform, QuestRole } from "./riot.ts";

export interface AccountDto {
  puuid: string;
  gameName: string;
  tagLine: string;
  platform: Platform;
  profileIconId: number;
  summonerLevel: number;
  /** A palette color ("s1"…"s8", which follow the theme) or a custom "#rrggbb"; everyone sees the same. */
  color: string;
  /** Locked by the admin: members cannot change the color. */
  colorLocked: boolean;
  /** The admin's own note; only the admin gets it. */
  note?: string;
  addedAt: number;
  lastSyncAt: number | null;
  backfillDone: boolean;
  matchesStored: number;
  matchesPending: number;
  lastError: string | null;
}

export interface AddAccountRequest {
  riotId: string;
  platform: Platform | "auto";
}

/** What can change on a tracked account: the color (admin, or a member it is shared with while unlocked), the lock and the note (admin). */
export interface UpdateAccountRequest {
  color?: string;
  colorLocked?: boolean;
  note?: string;
}

export type FollowRequestStatus = "pending" | "approved" | "declined";

/** A member asking the admin to track a Riot account. The admin sees everyone's, a member their own. */
export interface FollowRequestDto {
  id: number;
  riotId: string;
  platform: Platform | "auto";
  message: string;
  status: FollowRequestStatus;
  createdAt: number;
  decidedAt: number | null;
  username: string;
}

export interface CreateFollowRequest {
  riotId: string;
  platform: Platform | "auto";
  message?: string;
}

/** Errors the UI shows to people come as codes, so they can be translated. */
export type ErrorCode =
  | "invalidRiotId"
  | "invalidColor"
  | "colorLocked"
  | "requestNotFound"
  | "requestDecided"
  | "tooManyRequests"
  | "accountNotFound"
  | "alreadyTracked"
  | "serverNotDetected"
  | "noLeagueAccount"
  | "demoReadOnly"
  | "keyMissing"
  | "keyRejected"
  | "riotError"
  | "unauthenticated"
  | "forbidden"
  | "notAllowed"
  | "badCredentials"
  | "tooManyAttempts"
  | "invalidUsername"
  | "usernameTaken"
  | "weakPassword"
  | "setupDone"
  | "wrongPassword"
  | "cannotDeleteSelf"
  | "userNotFound"
  | "inviteInvalid"
  | "notInGame"
  | "riotBusy";

export interface ApiErrorBody {
  /** English message, for logs and anything that does not know the code. */
  error: string;
  code?: ErrorCode;
  params?: Record<string, string | number>;
}

export interface StatusDto {
  demo: boolean;
  apiKeyConfigured: boolean;
  /** null until the first call to Riot answers. */
  apiKeyValid: boolean | null;
  lastError: string | null;
  lastErrorCode: ErrorCode | null;
  queue: { pending: number; done: number; missing: number };
  rateLimits: { host: string; used: number; limit: number; windowSeconds: number }[];
  ddragonVersion: string | null;
  pollIntervalSeconds: number;
  /** Follow requests waiting for the admin; 0 for members. */
  followRequests: number;
}

/**
 * One tracked player's game, for the item stats: the final inventory, and the purchases that matter (finished items,
 * boots, and everything bought in the first 90 seconds) as [item id, seconds]. `buys` is null without a timeline.
 */
export interface ItemGameDto {
  matchId: string;
  puuid: string;
  championId: number;
  win: boolean;
  start: number;
  duration: number;
  items: number[];
  buys: [number, number][] | null;
}

/** An item's damage around the kills of the filtered games, as far as it can be told (see ItemDamage). */
export interface ItemDamageDto {
  itemId: number;
  /** Games with at least one kill or assist while holding it. */
  games: number;
  /** Kills and assists while holding it, and those where its damage could be told apart. */
  held: number;
  told: number;
  /** Over the latter: its damage, and the player's whole damage to the champion killed. */
  damage: number;
  of: number;
}

/** One tracked player's runes in one game, for the rune stats. */
export interface RuneGameDto {
  matchId: string;
  puuid: string;
  championId: number;
  win: boolean;
  keystone: number;
  primaryStyle: number;
  subStyle: number;
  /** Primary tree runes (keystone first), then the two secondary ones. */
  runes: number[];
  /** The up to three numbers Riot keeps for each of them, in the same order; what they count is in the static data. */
  runeVars: number[][];
  shards: number[];
}

/** Doubles, triples, quadras and pentas, as Riot counts them: a triple is also a double. */
export type Multikills = [number, number, number, number];

/**
 * End-of-game facts the recap adds up, read from match-v5 when the game is extracted. A field is missing when Riot
 * did not send it for that game (pings before 2023, challenges in some modes).
 */
export interface ParticipantExtras {
  pings?: Partial<Record<Ping, number>>;
  multikills?: Multikills;
  killingSprees?: number;
  /** Damage to champions: physical, magic, true. */
  damageByType?: [number, number, number];
  goldSpent?: number;
  /** Q, W, E and R casts. */
  casts?: [number, number, number, number];
  summonerCasts?: number;
  skillshotsHit?: number;
  skillshotsDodged?: number;
  scuttles?: number;
  /** Takedowns before the jungle camps spawn. */
  earlyTakedowns?: number;
  snowballsHit?: number;
  poros?: number;
  summonerLevel?: number;
  /** The game ended in a surrender vote (a remake is not one). */
  surrender?: boolean;
  controlWardsBought?: number;
  /** Enemy wards destroyed or helped to destroy, in all and before 20 minutes. */
  wardTakedowns?: number;
  wardTakedownsEarly?: number;
  /** Own wards saved from an enemy trying to clear them. */
  wardsGuarded?: number;
  /** Recalls the enemy never saw. */
  unseenRecalls?: number;
  /** Vision score minus the lane opponent's, when there is exactly one. */
  visionDiff?: number;
}

/** One tracked player's game for the recap: the extra facts, and what the player's team took. */
export interface RecapGameDto {
  matchId: string;
  puuid: string;
  championId: number;
  queueId: number;
  mapId: number;
  start: number;
  /** Seconds. */
  duration: number;
  win: boolean;
  teamId: number;
  position: string;
  gold: number;
  vision: number;
  wardsPlaced: number;
  wardsKilled: number;
  controlWards: number;
  extras: ParticipantExtras;
  team: { dragon: number; baron: number; riftHerald: number; horde: number; atakhan: number; tower: number };
}

/** A champion's Q, W, E and R, and passive: names and Data Dragon icon files. */
export interface ChampionSpellsDto {
  version: string;
  spells: { name: string; image: string }[];
  /** Missing from a response the browser cached before it existed. */
  passive?: { name: string; image: string };
}

/** Item names, costs and descriptions for one patch; the description is Data Dragon's own markup. */
export interface ItemDetailsDto {
  version: string;
  items: Record<number, { name: string; description: string; gold: number }>;
}

/** A line of what a rune did in a game: "Percent of game active", and "{1}%" to fill in with the rune's three numbers. */
export interface RuneStat {
  label: string;
  value: string;
}

export interface StaticDataDto {
  version: string;
  champions: Record<number, { key: string; name: string }>;
  /** `kind` is missing from data cached before it existed. */
  items: Record<number, { name: string; gold: number; kind?: ItemKind }>;
  /**
   * Trees, runes and stat shards. A rune knows its tree and row (0 is the keystone row), has a short description, and says
   * what its numbers in a game are (missing from data cached before it was read).
   */
  runes: Record<number, { name: string; icon: string; desc?: string; tree?: number; row?: number; stats?: RuneStat[] }>;
  spells: Record<number, { key: string; name: string }>;
  queues: Record<number, string>;
  /** Arena's augments; missing from data cached before they were read. */
  augments?: Record<number, Augment>;
}

export const AUGMENT_RARITIES = ["silver", "gold", "prismatic"] as const;
export type AugmentRarity = (typeof AUGMENT_RARITIES)[number];

export interface Augment {
  name: string;
  /** Under CommunityDragon's game/assets: a white drawing, for a dark background. */
  icon: string;
  /** Null for the ones that come from an event of the game. */
  rarity: AugmentRarity | null;
  /** What it does, in the items' markup, when Riot's text comes with all its numbers. */
  desc?: string;
}

/** One game of one tracked account. Everything the dashboards aggregate in the browser. */
export interface GameRow {
  matchId: string;
  puuid: string;
  start: number;
  /** Seconds. */
  duration: number;
  queueId: number;
  patch: string;
  win: boolean;
  remake: boolean;
  /** 100 is the blue side and 200 the red one; in Arena, the number of the player's own small team. */
  teamId: number;
  /** The team's final place in Arena, whose first half wins; null in every other mode. */
  placement: number | null;
  championId: number;
  position: string;
  kills: number;
  deaths: number;
  assists: number;
  cs: number;
  gold: number;
  damage: number;
  damageTaken: number;
  vision: number;
  wardsPlaced: number;
  controlWards: number;
  /** 0-1. */
  kp: number;
  /** Share of the team's damage to champions, 0-1. */
  damageShare: number;
  largestMultiKill: number;
  pentaKills: number;
  soloKills: number;
  timeDead: number;
  firstBlood: boolean;
  /** Lane opponent: the enemy with the same position, when there is exactly one. */
  opponentChampionId: number | null;
  /** Differences against the lane opponent at 10 and 15 minutes; null without a timeline. */
  goldDiff10: number | null;
  csDiff10: number | null;
  xpDiff10: number | null;
  goldDiff15: number | null;
  /** LP won or lost, when rank snapshots bracket exactly this game. */
  lpDelta: number | null;
  /** The role quest slot (quest item, reward, bot lane boots or support Control Ward); 0 before role quests. */
  roleBoundItem: number;
  questRole: QuestRole | null;
  questDone: boolean | null;
  /** When the quest completed, in ms into the game; null without a timeline. */
  questAt: number | null;
  opponentQuestAt: number | null;
  /** Pings of every type; null for games Riot sent no ping counts for (before 2023). */
  pings: number | null;
}

export interface MatchParticipantSummary {
  puuid: string;
  gameName: string;
  tagLine: string;
  championId: number;
  teamId: number;
  /** The team's final place in Arena. */
  placement: number | null;
}

export interface MatchPlayerRow extends GameRow {
  champLevel: number;
  items: number[];
  spells: [number, number];
  keystone: number;
  subStyle: number;
  /** Arena's augments, in the order they were picked. */
  augments: number[];
  /** Null when Riot did not send the counts. */
  multikills: Multikills | null;
}

/** One game, once, even when several tracked accounts played it. */
export interface MatchListItem {
  matchId: string;
  start: number;
  duration: number;
  queueId: number;
  /** CLASSIC, ARAM, CHERRY (Arena)…: names a queue Riot has not listed yet. */
  gameMode: string;
  patch: string;
  remake: boolean;
  /** The tracked accounts in this game that match the filters; more than one when they played together. */
  players: MatchPlayerRow[];
  participants: MatchParticipantSummary[];
}

export interface MatchListDto {
  items: MatchListItem[];
  total: number;
}

export interface ParticipantDetail {
  participantId: number;
  puuid: string;
  gameName: string;
  tagLine: string;
  /** 100 or 200; in Arena, the number of the player's own small team. */
  teamId: number;
  /** The team's final place in Arena; null in every other mode. */
  placement: number | null;
  win: boolean;
  championId: number;
  champLevel: number;
  position: string;
  kills: number;
  deaths: number;
  assists: number;
  cs: number;
  gold: number;
  damage: number;
  damageTaken: number;
  vision: number;
  wardsPlaced: number;
  wardsKilled: number;
  controlWards: number;
  kp: number;
  items: number[];
  spells: [number, number];
  keystone: number;
  primaryStyle: number;
  subStyle: number;
  runes: number[];
  /** The up to three numbers Riot keeps for each of `runes`, in the same order; what they count is in the static data. */
  runeVars: number[][];
  /** Offense, flex and defense stat shards; empty when unknown. */
  shards: number[];
  /** Arena's augments, in the order they were picked; empty in the other modes. */
  augments: number[];
  roleBoundItem: number;
  questRole: QuestRole | null;
  questDone: boolean | null;
  questAt: number | null;
  /** The account's color when this player is one of the tracked accounts the viewer sees. */
  color: string | null;
  /** End-of-game stats from the raw game; a stat Riot did not send yet (older games) is missing. */
  stats: Partial<Record<ParticipantStatKey, number>>;
  /** Null when Riot did not send the counts. */
  multikills: Multikills | null;
  /** Riot's challenge counts, and the damage by ability around this player's kills and deaths. */
  feats: ParticipantFeats;
  /** At 10 and 15 minutes; null without a timeline, or when the game ended before. */
  gold10: number | null;
  cs10: number | null;
  xp10: number | null;
  gold15: number | null;
}

export interface TeamDetail {
  teamId: number;
  win: boolean;
  /** Final place in Arena; null in every other mode. */
  placement: number | null;
  bans: number[];
  objectives: Record<"baron" | "dragon" | "riftHerald" | "horde" | "atakhan" | "tower" | "inhibitor" | "champion", number>;
}

/** An epic monster or a building, credited to the team that took it. */
export interface TimelineObjective {
  t: number;
  /** DRAGON, BARON_NASHOR, HORDE…, or TOWER_BUILDING / INHIBITOR_BUILDING. */
  type: string;
  /** The dragon's element. */
  subType: string | null;
  teamId: number;
  /** TOP_LANE, MID_LANE or BOT_LANE, for buildings. */
  lane: string | null;
  /** OUTER_TURRET, INNER_TURRET, BASE_TURRET or NEXUS_TURRET, for towers. */
  tower: string | null;
  /** Participant who landed the last hit; 0 for minions. */
  killer: number;
  x: number | null;
  y: number | null;
}

export interface TimelineDetail {
  /** Team 100 gold minus team 200 gold, per minute; empty in Arena, which has more than two teams. */
  goldDiff: { minute: number; diff: number }[];
  frames: Record<number, { minute: number; gold: number; cs: number; xp: number; level: number }[]>;
  kills: { t: number; killer: number; victim: number; assists: number[]; x: number; y: number }[];
  objectives: TimelineObjective[];
  /** Final purchases per participant, undos removed, consumables included. */
  builds: Record<number, { t: number; itemId: number; sold: boolean }[]>;
  /** Ability slot (1-4) for each level-up, in order. */
  skills: Record<number, number[]>;
}

/** The ranks of a game's players at one moment: just after the game when they were saved then, or now when asked for. */
export interface GameRanksDto {
  /** Epoch ms of the last player's answer. */
  takenAt: number;
  /** By puuid: Solo/Duo and Flex entries, [] when unranked. A player Riot could not be asked about is missing. */
  players: Record<string, PlayerRank[]>;
}

export interface MatchDetailDto {
  matchId: string;
  queueId: number;
  gameMode: string;
  /** Riot's map number; 11 is Summoner's Rift, which Swiftplay and URF use too. */
  mapId: number;
  start: number;
  duration: number;
  patch: string;
  gameVersion: string;
  remake: boolean;
  /** Two teams, blue side first; in Arena every small team, the winner first. */
  teams: TeamDetail[];
  /** Arena's bans, which are not any team's; empty in the other modes, where each team has its own. */
  sharedBans: number[];
  participants: ParticipantDetail[];
  timeline: TimelineDetail | null;
  lpDeltas: Record<string, number>;
  /** Read just after the game; null for the games that were not followed then, since Riot never tells a past rank. */
  ranks: GameRanksDto | null;
}

export interface RankEntryDto {
  queueType: string;
  tier: string;
  division: string;
  lp: number;
  wins: number;
  losses: number;
  hotStreak: boolean;
  takenAt: number;
}

export interface RankHistoryPoint {
  t: number;
  value: number;
  tier: string;
  division: string;
  lp: number;
  wins: number;
  losses: number;
}

export interface RankedDto {
  accounts: {
    puuid: string;
    current: RankEntryDto[];
    history: Record<string, RankHistoryPoint[]>;
  }[];
}

export interface MasteryDto {
  puuid: string;
  championId: number;
  level: number;
  points: number;
  lastPlayTime: number;
  /** This season's milestone, the grades counting towards the next one, and the tokens towards the next level; null until the next daily read. */
  milestone: number | null;
  grades: string[] | null;
  tokens: number | null;
}

export interface TeammatesDto {
  duos: {
    puuid: string;
    gameName: string;
    tagLine: string;
    games: number;
    wins: number;
    lastPlayed: number;
    tracked: boolean;
  }[];
  enemyChampions: { championId: number; games: number; wins: number }[];
  allyChampions: { championId: number; games: number; wins: number }[];
  /** Distinct players met (tracked accounts left out): with you, against you, and both at some point. */
  people: { met: number; allies: number; enemies: number; both: number };
}

export interface MapEventDto {
  matchId: string;
  puuid: string;
  t: number;
  x: number;
  y: number;
  kind: "kill" | "death";
  championId: number;
  win: boolean;
}

/**
 * The map of kills and deaths: totals and zones over every one in the filters, and the newest ones one by one for the
 * points view (at most MAP_POINTS).
 */
export interface MapDto {
  kills: number;
  deaths: number;
  /** Deaths before 14 minutes, the laning phase. */
  earlyDeaths: number;
  /** Every kill and death grouped in the map's hexagons, in map units (MAP_SIZE wide). */
  zones: HexBin[];
  points: MapEventDto[];
}

export interface LiveParticipantDto {
  /** Empty for bots and for the players Riot hides (their Riot ID still shows). */
  puuid: string;
  riotId: string;
  championId: number;
  teamId: number;
  spell1Id: number;
  spell2Id: number;
  /** Keystone first, as spectator-v5 lists them; Riot now sends the keystone alone. */
  runes: number[];
  primaryStyle: number;
  subStyle: number;
}

export interface LiveGameDto {
  puuid: string;
  gameId: number;
  queueId: number;
  gameMode: string;
  /** Epoch ms; 0 while the game is still loading. */
  gameStartTime: number;
  championId: number;
  participants: LiveParticipantDto[];
  bans: { championId: number; teamId: number }[];
}

/** A player's rank in one queue, Solo/Duo or Flex. */
export interface PlayerRank {
  queueType: string;
  tier: string;
  division: string;
  lp: number;
  wins: number;
  losses: number;
}

/** Games one of your accounts shared with a player, and how they went for you. */
export interface ScoutHistory {
  games: number;
  wins: number;
  last: number | null;
}

export interface LiveScoutPlayerDto extends LiveParticipantDto {
  /** One of your accounts. */
  tracked: boolean;
  /** Ranked entries (Solo/Duo, Flex); null when Riot could not be asked. */
  ranks: PlayerRank[] | null;
  /** Mastery on the champion picked; points 0 means never played; null when Riot could not be asked. */
  mastery: { level: number; points: number; lastPlayTime: number } | null;
  together: ScoutHistory;
  against: ScoutHistory;
  /**
   * The scouted account's record on this champion: its own games for itself, with it for allies, against it for enemies.
   * Null in Arena for the others: Riot does not tell who plays with whom before the end.
   */
  champion: { games: number; wins: number } | null;
}

export interface LiveScoutDto {
  game: LiveGameDto;
  players: LiveScoutPlayerDto[];
}
