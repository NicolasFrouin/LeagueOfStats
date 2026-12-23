import { describe, expect, test } from "bun:test";
import { averageOfOthers, teamsByPlace } from "./arena.ts";

describe("teamsByPlace", () => {
  test("groups the players by team, the winner first", () => {
    const players = [
      { id: 1, teamId: 2, placement: 3 },
      { id: 2, teamId: 5, placement: 1 },
      { id: 3, teamId: 2, placement: 3 },
      { id: 4, teamId: 1, placement: 2 },
      { id: 5, teamId: 5, placement: 1 },
    ];
    expect(teamsByPlace(players).map((t) => [t.placement, t.players.map((p) => p.id)])).toEqual([
      [1, [2, 5]],
      [2, [4]],
      [3, [1, 3]],
    ]);
  });

  test("puts one team ahead of them all when asked", () => {
    const players = [1, 2, 3].map((teamId) => ({ teamId, placement: teamId }));
    expect(teamsByPlace(players, 3).map((t) => t.teamId)).toEqual([3, 1, 2]);
  });

  test("keeps Riot's order for teams without a place", () => {
    const teams = teamsByPlace([200, 100, 200].map((teamId) => ({ teamId, placement: null })));
    expect(teams.map((t) => [t.teamId, t.players.length])).toEqual([[200, 2], [100, 1]]);
  });
});

describe("averageOfOthers", () => {
  const frame = (minute: number, gold: number) => ({ minute, gold, cs: 0, xp: gold * 2, level: 1 });

  test("leaves the player out, minute by minute", () => {
    const frames = { 1: [frame(0, 500), frame(1, 900)], 2: [frame(0, 500), frame(1, 1000)], 3: [frame(0, 500), frame(1, 2000)] };
    expect(averageOfOthers(frames, 1).map((f) => [f.minute, f.gold, f.xp])).toEqual([[0, 500, 1000], [1, 1500, 3000]]);
  });

  test("a player with no frames has nothing to compare", () => {
    expect(averageOfOthers({ 2: [frame(0, 1)] }, 1)).toEqual([]);
  });
});
