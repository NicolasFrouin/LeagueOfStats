import type { RuneGameDto } from "@los/shared";
import { describe, expect, test } from "bun:test";
import { runeAverages, runeResults, runeSummary } from "./runes.ts";

const game = (win: boolean, runes: number[], shards = [5008, 5008, 5011]): RuneGameDto => ({
  matchId: "m",
  puuid: "p",
  championId: 1,
  win,
  keystone: runes[0],
  primaryStyle: runes[0] === 8010 ? 8000 : 8100,
  subStyle: 8400,
  runes,
  runeVars: [],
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

describe("runeResults", () => {
  const stat = (value: string) => [{ label: "x", value }];

  test("fills in the numbers, and writes times as the client does", () => {
    expect(runeResults(8429, stat("{1}%"), [58, 11, 9])).toEqual([{ label: "x", value: "58%" }]);
    expect(runeResults(8316, stat("{1} - {2}"), [8, 10, 0])).toEqual([{ label: "x", value: "8 - 10" }]);
    expect(runeResults(9104, stat("{1}:{2}"), [19, 0, 0])).toEqual([{ label: "x", value: "19:00" }]);
    expect(runeResults(8304, stat("{1}:{2}{3}"), [11, 1, 5])).toEqual([{ label: "x", value: "11:15" }]);
  });

  test("a stack never filled has no time, but a rune can be active for none", () => {
    expect(runeResults(9104, stat("{1}:{2}"), [0, 0, 0])).toEqual([{ label: "x", value: null }]);
    expect(runeResults(8233, stat("{1}:{2}"), [0, 0, 0])).toEqual([{ label: "x", value: "0:00" }]);
  });

  test("leaves out Riot's overflowed counters, and games without numbers", () => {
    expect(runeResults(8234, stat("{1}"), [-2147483648, 0, 0])).toEqual([]);
    expect(runeResults(8234, stat("{1}"), undefined)).toEqual([]);
    expect(runeResults(8234, undefined, [1, 0, 0])).toEqual([]);
  });
});

describe("runeAverages", () => {
  const runes = {
    8010: { name: "Conqueror", icon: "", stats: [{ label: "Total healing", value: "{1}" }] },
    9104: { name: "Legend: Alacrity", icon: "", stats: [{ label: "Time Completed", value: "{1}:{2}" }] },
    8429: { name: "Conditioning", icon: "", stats: [{ label: "Active", value: "{1}%" }, { label: "Armor", value: "{2}" }] },
    8347: { name: "Cosmic Insight", icon: "", stats: undefined },
  };
  const played = (matchId: string, ids: number[], runeVars: number[][]): RuneGameDto => ({ ...game(true, ids), matchId, runeVars });

  test("averages each number over the games with the rune, and keeps the best game", () => {
    const [conqueror, conditioning] = runeAverages([played("a", [8010, 8429], [[100], [50, 10]]), played("b", [8010], [[3000]]), played("c", [8010, 8429], [[200], [61, 13]])], runes);
    expect(conqueror).toEqual({ id: 8010, games: 3, lines: [{ label: "Total healing", average: "1,100", reached: null, best: { value: "3,000", matchId: "b", puuid: "p" } }] });
    expect(conditioning.lines.map((l) => [l.average, l.best?.value])).toEqual([
      ["55.5%", "61%"],
      ["11.5", "13"],
    ]);
  });

  test("a moment is averaged over the games where it came, and the earliest is the best", () => {
    const [legend] = runeAverages([played("a", [9104], [[12, 30]]), played("b", [9104], [[0]]), played("c", [9104], [[15, 0]])], runes);
    expect(legend).toEqual({ id: 9104, games: 3, lines: [{ label: "Time Completed", average: "13:45", reached: 2 / 3, best: { value: "12:30", matchId: "a", puuid: "p" } }] });
    expect(runeAverages([played("b", [9104], [[0]])], runes)[0].lines).toEqual([{ label: "Time Completed", average: null, reached: 0, best: null }]);
  });

  test("leaves out overflowed numbers, uncounted runes and games stored without numbers", () => {
    const list = runeAverages([played("a", [8010, 8347], [[-2147483648], [0]]), played("b", [8010], [[40]]), played("c", [8010], [])], runes);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ games: 2, lines: [{ average: "40" }] });
  });
});
