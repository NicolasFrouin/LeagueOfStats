import { describe, expect, test } from "bun:test";
import { arenaMatch, match, participant, timeline } from "../test/fixtures.ts";
import { extract, timelineDetail } from "./extract.ts";

describe("extract", () => {
  test("keeps the game's key facts", () => {
    const { match: m, participants, teams } = extract(match());
    expect(m).toMatchObject({ matchId: "EUW1_1", queueId: 420, patch: "16.24", gameDuration: 1800, isRemake: false, gameStart: 1_700_000_060_000 });
    expect(participants).toHaveLength(10);
    expect(participants[0]).toMatchObject({ cs: 160, keystone: 8005, primaryStyle: 8000, subStyle: 8100, runes: [8005, 9111, 8139], items: [3006, 3031, 0, 0, 0, 0, 3340] });
    expect(teams[0]).toMatchObject({ teamId: 100, win: true, dragon: 3, bans: [51] });
  });

  test("reads gameDuration as milliseconds for games before patch 11.20", () => {
    const { match: m } = extract(match({ gameEndTimestamp: undefined, gameDuration: 1_800_000 }));
    expect(m.gameDuration).toBe(1800);
  });

  test("flags remakes", () => {
    const players = Array.from({ length: 10 }, (_, i) => participant(i + 1, { gameEndedInEarlySurrender: true }));
    expect(extract(match({ gameDuration: 200 }, players)).match.isRemake).toBe(true);
  });

  test("computes kill participation and damage share when challenges are missing", () => {
    const { participants } = extract(match());
    // Team of 5 players with 2 kills each: (2 + 4) / 10.
    expect(participants[0].kp).toBeCloseTo(0.6);
    expect(participants[0].damageShare).toBeCloseTo(0.2);
  });

  test("pairs each player with the enemy in the same position", () => {
    const { participants } = extract(match());
    expect(participants.find((p) => p.participantId === 3)?.opponentParticipantId).toBe(8);
    expect(participants.find((p) => p.participantId === 10)?.opponentParticipantId).toBe(5);
  });

  test("has no lane opponent without positions (ARAM)", () => {
    const players = Array.from({ length: 10 }, (_, i) => participant(i + 1, { teamPosition: "", individualPosition: "Invalid" }));
    const { participants } = extract(match({ queueId: 450 }, players));
    expect(participants.every((p) => p.opponentParticipantId === null && p.position === "")).toBe(true);
  });

  test("takes gold, CS and XP at 10 and 15 minutes from the timeline", () => {
    const { participants, kills } = extract(match(), timeline());
    const p3 = participants.find((p) => p.participantId === 3)!;
    expect(p3).toMatchObject({ gold10: 500 + 10 * 300, cs10: 70, xp10: 4000, gold15: 500 + 15 * 300 });
    expect(kills).toEqual([{ matchId: "EUW1_1", t: 300_500, killer: 3, victim: 8, assists: [2], x: 7000, y: 7000 }]);
  });

  test("leaves timeline columns empty without a timeline", () => {
    const { participants, kills } = extract(match());
    expect(participants[0].gold10).toBeNull();
    expect(kills).toEqual([]);
  });

  test("keeps the recap's extras that Riot sent, and only those", () => {
    const players = Array.from({ length: 10 }, (_, i) =>
      participant(i + 1, {
        onMyWayPings: 7,
        enemyMissingPings: 0,
        doubleKills: 2,
        tripleKills: 1,
        quadraKills: 0,
        pentaKills: 0,
        spell1Casts: 120,
        spell2Casts: 40,
        spell3Casts: 35,
        spell4Casts: 9,
        summoner1Casts: 3,
        summoner2Casts: 4,
        gameEndedInSurrender: true,
        summonerLevel: 312,
        visionWardsBoughtInGame: 3,
        challenges: { skillshotsHit: 50, snowballsHit: 6, wardTakedowns: 5, wardTakedownsBefore20M: 2, wardsGuarded: 1, unseenRecalls: 4 },
      }),
    );
    const { participants } = extract(match({}, players));
    expect(participants[0].extras).toEqual({
      pings: { onMyWay: 7, enemyMissing: 0 },
      multikills: [2, 1, 0, 0],
      casts: [120, 40, 35, 9],
      summonerCasts: 7,
      skillshotsHit: 50,
      snowballsHit: 6,
      summonerLevel: 312,
      surrender: true,
      controlWardsBought: 3,
      wardTakedowns: 5,
      wardTakedownsEarly: 2,
      wardsGuarded: 1,
      unseenRecalls: 4,
      visionDiff: 0,
    });
    // An older game keeps only what every game has: here, the vision score against the lane opponent.
    expect(extract(match()).participants[0].extras).toEqual({ visionDiff: 0 });
  });

  test("compares the vision score with the lane opponent, when there is exactly one", () => {
    const players = Array.from({ length: 10 }, (_, i) => participant(i + 1, { visionScore: (i + 1) * 10 }));
    expect(extract(match({}, players)).participants[4]?.extras?.visionDiff).toBe(50 - 100);
    // Two enemy supports: no single lane opponent.
    players[5] = participant(6, { teamPosition: "UTILITY", individualPosition: "UTILITY" });
    expect(extract(match({}, players)).participants[4]?.extras?.visionDiff).toBeUndefined();
  });
});

describe("extract, in Arena", () => {
  const { participants, teams } = extract(arenaMatch());

  test("puts the players in their own small team, with its place and their augments", () => {
    expect(participants.map((p) => p.teamId)).toEqual([1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5, 6, 6, 6]);
    expect(participants[0]).toMatchObject({ placement: 6, win: false, augments: [13, 82] });
    expect(participants[17]).toMatchObject({ placement: 1, win: true });
    expect(teams.map((t) => [t.teamId, t.win, t.champion])).toEqual([[1, false, 6], [2, false, 6], [3, false, 6], [4, true, 6], [5, true, 6], [6, true, 6]]);
  });

  test("counts kill participation and damage in that team, not in Riot's half of the players", () => {
    // 1 kill and 2 assists of the team's 1 + 2 + 3.
    expect(participants[0].kp).toBeCloseTo(0.5);
    expect(participants[0].damageShare).toBeCloseTo(1 / 3);
  });

  test("caps kill participation, as Riot can credit more assists than the team has kills", () => {
    const game = arenaMatch();
    game.info.participants[0].assists = 9;
    expect(extract(game).participants[0].kp).toBe(1);
  });

  test("other modes have neither place nor augments", () => {
    expect(extract(match()).participants[0]).toMatchObject({ teamId: 100, placement: null, augments: [] });
  });
});

describe("timelineDetail", () => {
  const teamOf = new Map(Array.from({ length: 10 }, (_, i) => [i + 1, i < 5 ? 100 : 200]));

  test("team gold difference per minute", () => {
    const detail = timelineDetail(timeline(), teamOf);
    // At minute 10: team 100 earns (1+2+3+4+5)*100*10, team 200 (6+...+10)*100*10.
    expect(detail.goldDiff[10]).toEqual({ minute: 10, diff: (15 - 40) * 1000 });
  });

  test("has no gold lead in Arena, where no two teams face each other", () => {
    const detail = timelineDetail(timeline(), new Map(Array.from({ length: 10 }, (_, i) => [i + 1, Math.floor(i / 3) + 1])));
    expect(detail.goldDiff).toEqual([]);
    expect(detail.frames[1]).toHaveLength(21);
  });

  test("drops undone purchases and keeps skill order", () => {
    const detail = timelineDetail(timeline(), teamOf);
    expect(detail.builds[3]).toEqual([{ t: 301_000, itemId: 1055, sold: false }]);
    expect(detail.skills[3]).toEqual([1]);
  });

  test("credits a destroyed building to the team that took it", () => {
    const detail = timelineDetail(timeline(), teamOf);
    expect(detail.objectives).toEqual([
      { t: 305_000, type: "DRAGON", subType: "FIRE_DRAGON", teamId: 100, lane: null, tower: null, killer: 2, x: 9866, y: 4414 },
      { t: 306_000, type: "TOWER_BUILDING", subType: null, teamId: 100, lane: "BOT_LANE", tower: "OUTER_TURRET", killer: 0, x: 13866, y: 4505 },
    ]);
  });
});
