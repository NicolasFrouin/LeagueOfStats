/** The subset of Riot DTOs this app reads. Field names follow the official match-v5 / league-v4 / spectator-v5 schemas. */

export interface AccountDto {
  puuid: string;
  gameName?: string;
  tagLine?: string;
}

export interface AccountRegionDto {
  puuid: string;
  game: string;
  region: string;
}

export interface SummonerDto {
  puuid: string;
  profileIconId: number;
  summonerLevel: number;
  revisionDate: number;
}

export interface LeagueEntryDto {
  queueType: string;
  tier: string;
  rank: string;
  leaguePoints: number;
  wins: number;
  losses: number;
  hotStreak: boolean;
  puuid?: string;
}

export interface ChampionMasteryDto {
  championId: number;
  championLevel: number;
  championPoints: number;
  lastPlayTime: number;
  championSeasonMilestone?: number;
  /** Grades counting towards the next season milestone. */
  milestoneGrades?: string[];
  tokensEarned?: number;
}

export interface CurrentGameInfo {
  gameId: number;
  gameMode: string;
  gameQueueConfigId?: number;
  gameStartTime: number;
  gameLength: number;
  participants: {
    puuid: string | null;
    riotId?: string;
    championId: number;
    teamId: number;
    bot?: boolean;
    spell1Id?: number;
    spell2Id?: number;
    perks?: { perkIds: number[]; perkStyle: number; perkSubStyle: number };
  }[];
  bannedChampions: { championId: number; teamId: number; pickTurn: number }[];
}

export interface PerkStyleDto {
  description: string;
  style: number;
  selections: { perk: number; var1?: number; var2?: number; var3?: number }[];
}

export interface ParticipantDto {
  participantId: number;
  puuid: string;
  riotIdGameName?: string;
  riotIdTagline?: string;
  summonerName?: string;
  /** In Arena, only tells the first half of the teams (100) from the others (200): `playerSubteamId` is the real team. */
  teamId: number;
  /** Arena only (0 or missing elsewhere): the player's team, from 1, and the place it finished in. */
  playerSubteamId?: number;
  subteamPlacement?: number;
  win: boolean;
  championId: number;
  championName: string;
  champLevel: number;
  teamPosition: string;
  individualPosition: string;
  kills: number;
  deaths: number;
  assists: number;
  totalMinionsKilled: number;
  neutralMinionsKilled: number;
  goldEarned: number;
  totalDamageDealtToChampions: number;
  totalDamageTaken: number;
  visionScore: number;
  wardsPlaced: number;
  wardsKilled: number;
  detectorWardsPlaced: number;
  largestMultiKill: number;
  pentaKills: number;
  totalTimeSpentDead: number;
  firstBloodKill: boolean;
  gameEndedInEarlySurrender: boolean;
  item0: number;
  item1: number;
  item2: number;
  item3: number;
  item4: number;
  item5: number;
  item6: number;
  summoner1Id: number;
  summoner2Id: number;
  /** The role quest slot: the quest item, its reward, the bot lane's boots or the support's Control Ward. */
  roleBoundItem?: number;
  perks: { styles: PerkStyleDto[]; statPerks?: { offense: number; flex: number; defense: number } };
  challenges?: Partial<Record<string, number>>;
  /** The other end-of-game stats (damage by type, healing, casts…), read by name for the match page. */
  [stat: string]: unknown;
}

export interface ObjectiveDto {
  first: boolean;
  kills: number;
}

export interface TeamDto {
  teamId: number;
  win: boolean;
  bans: { championId: number; pickTurn: number }[];
  objectives: Partial<
    Record<"baron" | "champion" | "dragon" | "horde" | "inhibitor" | "riftHerald" | "tower" | "atakhan", ObjectiveDto>
  >;
}

export interface MatchDto {
  metadata: { matchId: string; participants: string[] };
  info: {
    gameCreation: number;
    gameDuration: number;
    gameEndTimestamp?: number;
    gameStartTimestamp: number;
    gameMode: string;
    gameType: string;
    gameVersion: string;
    mapId: number;
    platformId: string;
    queueId: number;
    endOfGameResult?: string;
    participants: ParticipantDto[];
    teams: TeamDto[];
  };
}

export interface ParticipantFrameDto {
  participantId: number;
  totalGold: number;
  currentGold: number;
  xp: number;
  level: number;
  minionsKilled: number;
  jungleMinionsKilled: number;
  position: { x: number; y: number };
}

/** Damage a champion took in the fight that killed them, per spell. `name` is unreliable: trust `participantId` (0: no player). */
export interface VictimDamageDto {
  type: string;
  participantId: number;
  basic?: boolean;
  spellName?: string;
  spellSlot?: number;
  physicalDamage?: number;
  magicDamage?: number;
  trueDamage?: number;
}

export interface TimelineEventDto {
  type: string;
  timestamp: number;
  participantId?: number;
  killerId?: number;
  victimId?: number;
  victimDamageReceived?: VictimDamageDto[];
  assistingParticipantIds?: number[];
  position?: { x: number; y: number };
  itemId?: number;
  beforeId?: number;
  afterId?: number;
  skillSlot?: number;
  levelUpType?: string;
  monsterType?: string;
  monsterSubType?: string;
  buildingType?: string;
  laneType?: string;
  towerType?: string;
  killerTeamId?: number;
  teamId?: number;
}

export interface TimelineDto {
  metadata: { matchId: string };
  info: {
    frameInterval: number;
    frames: {
      timestamp: number;
      participantFrames: Record<string, ParticipantFrameDto>;
      events: TimelineEventDto[];
    }[];
    participants?: { participantId: number; puuid: string }[];
  };
}
