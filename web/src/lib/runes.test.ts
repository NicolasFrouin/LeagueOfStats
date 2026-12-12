import type { RuneGameDto } from "@los/shared";
import { describe, expect, test } from "bun:test";
import { runeSummary } from "./runes.ts";

const game = (win: boolean, runes: number[], shards = [5008, 5008, 5011]): RuneGameDto => ({
  matchId: "m",
  puuid: "p",
  championId: 1,
  win,
  keystone: runes[0],
  primaryStyle: runes[0] === 8010 ? 8000 : 8100,
  subStyle: 8400,
  runes,
  shards,
});

describe("runeSummary", () => {
  const conqueror = [8010, 9111, 9104, 8299, 8444, 8242];
  const s = runeSummary([game(true, conqueror), game(false, conqueror), game(true, [8112, 8139, 8138, 8135, 8444, 8242], [5005, 5008, 5011])]);

  test("keystones, tree pairs and whole pages, most played first", () => {
    expect(s.keystones.map((k) => [k.id, k.games, k.wins])).toEqual([
      [8010, 2, 1],
      [8112, 1, 1],
    ]);
    expect(s.trees[0]).toMatchObject({ primary: 8000, sub: 8400, games: 2 });
    expect(s.pages[0]).toMatchObject({ keystone: 8010, runes: conqueror, shards: [5008, 5008, 5011], games: 2, wins: 1 });
  });

  test("minor runes leave the keystone out; shards count per row", () => {
    expect(s.runes.find((r) => r.id === 8444)).toMatchObject({ games: 3, wins: 2 });
    expect(s.runes.some((r) => r.id === 8010)).toBe(false);
    expect(s.shards[0].map((r) => [r.id, r.games])).toEqual([
      [5008, 2],
      [5005, 1],
    ]);
  });
});
