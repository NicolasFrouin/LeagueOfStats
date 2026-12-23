import type { MatchDto, ParticipantDto, TimelineDto } from "../riot/types.ts";

const ROLES = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"];

export function participant(pid: number, overrides: Partial<ParticipantDto> = {}): ParticipantDto {
  const teamId = pid <= 5 ? 100 : 200;
  const role = ROLES[(pid - 1) % 5];
  return {
    participantId: pid,
    puuid: `puuid-${pid}`,
    riotIdGameName: `Player${pid}`,
    riotIdTagline: "EUW",
    teamId,
    win: teamId === 100,
    championId: pid,
    championName: `Champ${pid}`,
    champLevel: 15,
    teamPosition: role,
    individualPosition: role,
    kills: 2,
    deaths: 2,
    assists: 4,
    totalMinionsKilled: 150,
    neutralMinionsKilled: 10,
    goldEarned: 10_000,
    totalDamageDealtToChampions: 15_000,
    totalDamageTaken: 18_000,
    visionScore: 20,
    wardsPlaced: 8,
    wardsKilled: 2,
    detectorWardsPlaced: 2,
    largestMultiKill: 1,
    pentaKills: 0,
    totalTimeSpentDead: 60,
    firstBloodKill: false,
    gameEndedInEarlySurrender: false,
    item0: 3006,
    item1: 3031,
    item2: 0,
    item3: 0,
    item4: 0,
    item5: 0,
    item6: 3340,
    summoner1Id: 4,
    summoner2Id: 14,
    perks: {
      styles: [
        { description: "primaryStyle", style: 8000, selections: [{ perk: 8005 }, { perk: 9111 }] },
        { description: "subStyle", style: 8100, selections: [{ perk: 8139 }] },
      ],
    },
    ...overrides,
  };
}

export function match(overrides: Partial<MatchDto["info"]> = {}, participants = Array.from({ length: 10 }, (_, i) => participant(i + 1))): MatchDto {
  return {
    metadata: { matchId: "EUW1_1", participants: participants.map((p) => p.puuid) },
    info: {
      gameCreation: 1_700_000_000_000,
      gameStartTimestamp: 1_700_000_060_000,
      gameEndTimestamp: 1_700_001_860_000,
      gameDuration: 1800,
      gameMode: "CLASSIC",
      gameType: "MATCHED_GAME",
      gameVersion: "16.24.712.3456",
      mapId: 11,
      platformId: "EUW1",
      queueId: 420,
      participants,
      teams: [100, 200].map((teamId) => ({
        teamId,
        win: teamId === 100,
        bans: [{ championId: 50 + teamId / 100, pickTurn: 1 }, { championId: -1, pickTurn: 2 }],
        objectives: { dragon: { first: teamId === 100, kills: teamId === 100 ? 3 : 1 }, tower: { first: false, kills: 5 } },
      })),
      ...overrides,
    },
  };
}

/** Frames every minute where player n has n * 100 gold per minute. */
export function timeline(minutes = 20): TimelineDto {
  return {
    metadata: { matchId: "EUW1_1" },
    info: {
      frameInterval: 60_000,
      frames: Array.from({ length: minutes + 1 }, (_, minute) => ({
        timestamp: minute * 60_000 + (minute ? 30 : 0),
        participantFrames: Object.fromEntries(
          Array.from({ length: 10 }, (_, i) => {
            const pid = i + 1;
            return [
              String(pid),
              {
                participantId: pid,
                totalGold: 500 + minute * pid * 100,
                currentGold: 0,
                xp: minute * 400,
                level: 1 + Math.floor(minute / 2),
                minionsKilled: minute * 7,
                jungleMinionsKilled: 0,
                position: { x: 1000, y: 1000 },
              },
            ];
          }),
        ),
        events:
          minute === 5
            ? [
                { type: "CHAMPION_KILL", timestamp: 300_500, killerId: 3, victimId: 8, assistingParticipantIds: [2], position: { x: 7000, y: 7000 } },
                { type: "ITEM_PURCHASED", timestamp: 301_000, participantId: 3, itemId: 1055 },
                { type: "ITEM_PURCHASED", timestamp: 302_000, participantId: 3, itemId: 2003 },
                { type: "ITEM_UNDO", timestamp: 303_000, participantId: 3, beforeId: 2003, afterId: 0 },
                { type: "SKILL_LEVEL_UP", timestamp: 304_000, participantId: 3, skillSlot: 1, levelUpType: "NORMAL" },
                { type: "ELITE_MONSTER_KILL", timestamp: 305_000, killerId: 2, killerTeamId: 100, monsterType: "DRAGON", monsterSubType: "FIRE_DRAGON", position: { x: 9866, y: 4414 } },
                { type: "BUILDING_KILL", timestamp: 306_000, teamId: 200, killerId: 0, buildingType: "TOWER_BUILDING", laneType: "BOT_LANE", towerType: "OUTER_TURRET", position: { x: 13866, y: 4505 } },
              ]
            : [],
      })),
    },
  };
}

/**
 * An Arena game of six teams of three, as Riot sends it: players 1 to 3 are team 1 and finish last, 16 to 18 are team 6
 * and win. `teamId` only tells the first three teams from the others, and the two `teams` miss the losing players' number.
 */
export function arenaMatch(): MatchDto {
  const players = Array.from({ length: 18 }, (_, i) => {
    const team = Math.floor(i / 3) + 1;
    const place = 7 - team;
    return participant(i + 1, {
      teamId: place <= 3 ? 100 : 200,
      win: place <= 3,
      playerSubteamId: team,
      subteamPlacement: place,
      teamPosition: "",
      individualPosition: "Invalid",
      kills: (i % 3) + 1,
      assists: 2,
      perks: { styles: [] },
      challenges: { killParticipation: 0.1, teamDamagePercentage: 0.05 },
      playerAugment1: 13,
      playerAugment2: 82,
      playerAugment3: 0,
    });
  });
  return match(
    {
      gameMode: "CHERRY",
      queueId: 1750,
      mapId: 30,
      teams: [
        { teamId: 100, win: true, bans: [{ championId: 51, pickTurn: 1 }, { championId: -1, pickTurn: 2 }, { championId: 52, pickTurn: 3 }], objectives: { champion: { first: true, kills: 36 } } },
        { teamId: 0, win: false, bans: [], objectives: {} },
      ],
    },
    players,
  );
}
