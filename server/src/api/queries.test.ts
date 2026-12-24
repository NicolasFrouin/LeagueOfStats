import { hexbin, MAP_HEX_RADIUS, toMapPixels } from "@los/shared";
import { describe, expect, test } from "bun:test";
import { openDb } from "../db/client.ts";
import { saveGameRank } from "../ingest/gameRanks.ts";
import { storeMatch } from "../ingest/store.ts";
import { extractedVersion, EXTRACT_VERSION, markExtracted, upgradeExtracted } from "../ingest/upgrade.ts";
import { arenaMatch, match, participant } from "../test/fixtures.ts";
import { parseFilters } from "./filters.ts";
import { featTotals, games, mapEvents, mapSummary, matchDetail, matchList, recapGames, teammates } from "./queries/index.ts";

/** Players 1 and 2 are tracked; game 1 they play together, game 2 only player 1. Player 3 is a friend in both. */
function setup() {
  const db = openDb(":memory:");
  const game = (id: string, start: number) => {
    const m = match({ gameStartTimestamp: start }, Array.from({ length: 10 }, (_, i) => participant(i + 1)));
    m.metadata.matchId = id;
    storeMatch(db, m);
  };
  game("EUW1_1", 1_000);
  game("EUW1_2", 2_000);
  db.$client.run("DELETE FROM participants WHERE match_id = 'EUW1_2' AND participant_id = 2");
  const tracked = ["puuid-1", "puuid-2"];
  return { db, tracked };
}

describe("matchList", () => {
  test("shows a game played by two tracked accounts once, with both of them", () => {
    const { db, tracked } = setup();
    const list = matchList(db, parseFilters({}, tracked), 20, 0);
    expect(list.total).toBe(2);
    expect(list.items.map((i) => [i.matchId, i.players.map((p) => p.puuid)])).toEqual([
      ["EUW1_2", ["puuid-1"]],
      ["EUW1_1", ["puuid-1", "puuid-2"]],
    ]);
    expect(list.items[1].participants).toHaveLength(10);
  });

  test("pages by game, not by player", () => {
    const { db, tracked } = setup();
    const first = matchList(db, parseFilters({}, tracked), 1, 0);
    const second = matchList(db, parseFilters({}, tracked), 1, 1);
    expect(first.items.map((i) => i.matchId)).toEqual(["EUW1_2"]);
    expect(second.items.map((i) => i.matchId)).toEqual(["EUW1_1"]);
    // The total counts the game two tracked accounts share once, on every page, even past the last one.
    expect([first.total, second.total, matchList(db, parseFilters({}, tracked), 1, 9).total]).toEqual([2, 2, 2]);
  });

  test("keeps only the players the filters select", () => {
    const { db, tracked } = setup();
    const list = matchList(db, parseFilters({ accounts: "puuid-2" }, tracked), 20, 0);
    expect(list.items.map((i) => [i.matchId, i.players.map((p) => p.puuid)])).toEqual([["EUW1_1", ["puuid-2"]]]);
  });
});

describe("teammates", () => {
  test("counts a friend once per game, even when two tracked accounts were with them", () => {
    const { db, tracked } = setup();
    const result = teammates(db, parseFilters({}, tracked), new Set(tracked));
    const friend = result.duos.find((d) => d.puuid === "puuid-3");
    expect(friend).toMatchObject({ games: 2, wins: 2 });
    const enemy = result.enemyChampions.find((c) => c.championId === 8);
    expect(enemy).toMatchObject({ games: 2 });
  });

  test("calls a player by the name they had last", () => {
    const { db, tracked } = setup();
    const rename = (matchId: string, name: string) => db.$client.query("UPDATE participants SET game_name = ? WHERE match_id = ? AND puuid = 'puuid-3'").run(name, matchId);
    rename("EUW1_1", "Zed main");
    rename("EUW1_2", "Ahri main");
    expect(teammates(db, parseFilters({}, tracked), new Set(tracked)).duos.find((d) => d.puuid === "puuid-3")).toMatchObject({ gameName: "Ahri main", games: 2 });
  });

  test("counts the people met once each, leaving the tracked accounts out", () => {
    const { db, tracked } = setup();
    // Players 3-5 were with them, 6-10 against them; nobody switched sides.
    expect(teammates(db, parseFilters({}, tracked), new Set(tracked)).people).toEqual({ met: 8, allies: 3, enemies: 5, both: 0 });
  });
});

describe("recapGames", () => {
  test("sends each tracked player's extras with what their team took", () => {
    const { db, tracked } = setup();
    const rows = recapGames(db, parseFilters({}, tracked));
    expect(rows.map((r) => [r.matchId, r.puuid])).toEqual([
      ["EUW1_2", "puuid-1"],
      ["EUW1_1", "puuid-1"],
      ["EUW1_1", "puuid-2"],
    ]);
    expect(rows[0]).toMatchObject({
      win: true,
      teamId: 100,
      position: "TOP",
      vision: 20,
      wardsPlaced: 8,
      wardsKilled: 2,
      controlWards: 2,
      extras: { visionDiff: 0 },
      team: { dragon: 3 },
    });
  });
});

describe("upgradeExtracted", () => {
  test("rebuilds stored games once when the extraction changed, then never again", async () => {
    const { db } = setup();
    markExtracted(db, 1);
    db.$client.run("UPDATE participants SET kills = 99");
    expect(await upgradeExtracted(db, { log: () => {} })).toBe(2);
    expect((db.$client.query("SELECT MAX(kills) AS k FROM participants").get() as { k: number }).k).toBe(2);
    expect(extractedVersion(db)).toBe(EXTRACT_VERSION);
    expect(await upgradeExtracted(db, { log: () => {} })).toBe(0);
  });
});

describe("matchDetail", () => {
  test("lists each player's end-of-game stats from the raw game, leaving out what Riot did not send", () => {
    const db = openDb(":memory:");
    const players = Array.from({ length: 10 }, (_, i) => participant(i + 1));
    Object.assign(players[0], { magicDamageDealtToChampions: 9_000, totalHeal: 1_234, spell4Casts: 12, notAStat: 5 });
    storeMatch(db, match({}, players));
    const detail = matchDetail(db, "EUW1_1", new Map([["puuid-1", "s1"]]))!;
    // What the page goes by to show a map, whatever the mode: Swiftplay and URF are on Summoner's Rift too.
    expect(detail.mapId).toBe(11);
    const stats = detail.participants[0].stats;
    expect(stats).toMatchObject({ kills: players[0].kills, totalDamageDealtToChampions: 15_000, magicDamageDealtToChampions: 9_000, totalHeal: 1_234, spell4Casts: 12 });
    expect(stats).not.toHaveProperty("notAStat");
    expect(stats).not.toHaveProperty("trueDamageTaken");
  });

  test("gives the ranks read just after the game, unranked players included, and null when none were", () => {
    const db = openDb(":memory:");
    storeMatch(db, match());
    expect(matchDetail(db, "EUW1_1", new Map())!.ranks).toBeNull();
    saveGameRank(db, "EUW1_1", "puuid-1", [{ queueType: "RANKED_SOLO_5x5", tier: "GOLD", rank: "II", leaguePoints: 54, wins: 3, losses: 2, hotStreak: false }], 10);
    saveGameRank(db, "EUW1_1", "puuid-2", [], 20);
    // A later reading says less about the game: the first one stays.
    saveGameRank(db, "EUW1_1", "puuid-1", [], 30);
    expect(matchDetail(db, "EUW1_1", new Map())!.ranks).toEqual({
      takenAt: 20,
      players: { "puuid-1": [{ queueType: "RANKED_SOLO_5x5", tier: "GOLD", division: "II", lp: 54, wins: 3, losses: 2 }], "puuid-2": [] },
    });
  });

  test("gives each player's multikills and feats, and none for a player Riot sent none for", () => {
    const db = openDb(":memory:");
    const players = Array.from({ length: 10 }, (_, i) => participant(i + 1));
    Object.assign(players[0], { doubleKills: 2, tripleKills: 1, quadraKills: 0, pentaKills: 0, challenges: { soloKills: 3 } });
    delete (players[1] as Partial<(typeof players)[number]>).doubleKills;
    storeMatch(db, match({}, players));
    const [first, second] = matchDetail(db, "EUW1_1", new Map())!.participants;
    expect(first.multikills).toEqual([2, 1, 0, 0]);
    expect(first.feats.counts).toMatchObject({ soloKills: 3 });
    expect(second.multikills).toBeNull();
    // The list says the same for the tracked players' rows.
    const rows = matchList(db, parseFilters({}, ["puuid-1", "puuid-2"]), 20, 0).items[0].players;
    expect(rows.map((r) => r.multikills)).toEqual([[2, 1, 0, 0], null]);
  });
});

describe("Arena", () => {
  function withArena() {
    const db = openDb(":memory:");
    storeMatch(db, arenaMatch());
    return db;
  }

  test("a game's teams are the small ones, the winner first, and its bans everyone's", () => {
    const detail = matchDetail(withArena(), "EUW1_1", new Map([["puuid-1", "s1"]]))!;
    expect(detail.teams.map((t) => [t.teamId, t.placement, t.win])).toEqual([[6, 1, true], [5, 2, true], [4, 3, true], [3, 4, false], [2, 5, false], [1, 6, false]]);
    expect(detail.sharedBans).toEqual([51, 52]);
    expect(detail.participants[0]).toMatchObject({ teamId: 1, placement: 6, augments: [13, 82] });
  });

  test("the match list has each player's team and place", () => {
    const [game] = matchList(withArena(), parseFilters({}, ["puuid-18"]), 20, 0).items;
    expect(game.players[0]).toMatchObject({ placement: 1, augments: [13, 82], win: true });
    expect(game.participants[0]).toMatchObject({ teamId: 1, placement: 6 });
  });

  test("only the two players of your own team are teammates", () => {
    const { people, allyChampions } = teammates(withArena(), parseFilters({}, ["puuid-1"]), new Set(["puuid-1"]));
    expect(people).toMatchObject({ allies: 2, enemies: 15 });
    expect(allyChampions.map((c) => c.championId).sort()).toEqual([2, 3]);
  });

  test("other modes keep their two teams, each with its bans", () => {
    const db = openDb(":memory:");
    storeMatch(db, match());
    const detail = matchDetail(db, "EUW1_1", new Map())!;
    expect(detail.teams.map((t) => [t.teamId, t.placement, t.bans])).toEqual([[100, null, [51]], [200, null, [52]]]);
    expect(detail.sharedBans).toEqual([]);
  });
});

describe("queue filters", () => {
  test("Arena games count as Arena whatever their queue, and not as other", () => {
    const db = openDb(":memory:");
    const arena = match({ queueId: 1750, gameMode: "CHERRY" });
    storeMatch(db, arena);
    const ids = (queue: string) => games(db, parseFilters({ queue }, ["puuid-1"])).map((g) => g.matchId);
    expect(ids("arena")).toEqual(["EUW1_1"]);
    expect(ids("other")).toEqual([]);
    expect(matchList(db, parseFilters({}, ["puuid-1"]), 20, 0).items[0].gameMode).toBe("CHERRY");
  });

  test("adds up each game's pings, and has none for a game Riot sent no ping counts for", () => {
    const db = openDb(":memory:");
    const pinged = match({}, Array.from({ length: 10 }, (_, i) => participant(i + 1, i === 0 ? { onMyWayPings: 4, enemyMissingPings: 3, dangerPings: 0 } : {})));
    storeMatch(db, pinged);
    const old = match({ gameStartTimestamp: 1 });
    old.metadata.matchId = "EUW1_0";
    storeMatch(db, old);
    const rows = games(db, parseFilters({}, ["puuid-1"]));
    expect(rows.map((g) => [g.matchId, g.pings])).toEqual([
      ["EUW1_1", 7],
      ["EUW1_0", null],
    ]);
  });

  test("the champion filter keeps games on any of the champions asked", () => {
    const db = openDb(":memory:");
    for (const [matchId, championId] of [["EUW1_1", 1], ["EUW1_2", 2], ["EUW1_3", 3]] as const) {
      const m = match({}, Array.from({ length: 10 }, (_, i) => participant(i + 1, i === 0 ? { championId } : {})));
      m.metadata.matchId = matchId;
      storeMatch(db, m);
    }
    const ids = (champion: string) => games(db, parseFilters({ champion }, ["puuid-1"])).map((g) => g.matchId).sort();
    expect(ids("1,3")).toEqual(["EUW1_1", "EUW1_3"]);
    expect(ids("2")).toEqual(["EUW1_2"]);
    // Junk is ignored, not an error.
    expect(ids("x,,-4")).toEqual(["EUW1_1", "EUW1_2", "EUW1_3"]);
  });

  test("Swiftplay counts as normal; URF counts as URF, even in a queue Riot never listed", () => {
    const db = openDb(":memory:");
    const game = (matchId: string, queueId: number, gameMode: string) => {
      const m = match({ queueId, gameMode });
      m.metadata.matchId = matchId;
      storeMatch(db, m);
    };
    game("EUW1_1", 480, "SWIFTPLAY");
    game("EUW1_2", 900, "URF");
    game("EUW1_3", 740, "URF");
    const ids = (queue: string) => games(db, parseFilters({ queue }, ["puuid-1"])).map((g) => g.matchId).sort();
    expect(ids("normal")).toEqual(["EUW1_1"]);
    expect(ids("urf")).toEqual(["EUW1_2", "EUW1_3"]);
    expect(ids("other")).toEqual([]);
  });
});

describe("mapSummary", () => {
  /** Two kills and deaths of the tracked players in the same spot, one death near the map's corner, and one kill of nobody tracked. */
  function withKills() {
    const { db, tracked } = setup();
    const kill = (matchId: string, t: number, killer: number, victim: number, x: number, y: number) =>
      db.$client.run("INSERT INTO kill_events (match_id, t, killer, victim, assists, x, y) VALUES (?, ?, ?, ?, '[]', ?, ?)", [matchId, t, killer, victim, x, y]);
    kill("EUW1_1", 5 * 60_000, 1, 6, 7000, 7000);
    kill("EUW1_1", 20 * 60_000, 7, 2, 7010, 7020);
    kill("EUW1_2", 3 * 60_000, 8, 1, -100, -90);
    kill("EUW1_2", 4 * 60_000, 4, 9, 3000, 3000);
    return { db, tracked };
  }

  test("counts every kill and death of the tracked accounts, and groups them in zones", () => {
    const { db, tracked } = withKills();
    const map = mapSummary(db, parseFilters({}, tracked));
    expect([map.kills, map.deaths, map.earlyDeaths]).toEqual([1, 2, 1]);
    expect(map.zones.reduce((n, z) => n + z.kills + z.deaths, 0)).toBe(3);
    // The kill and the death ten units apart share a zone.
    expect(map.zones.find((z) => z.kills === 1)).toMatchObject({ kills: 1, deaths: 1 });
    // Newest game first.
    expect(map.points.map((e) => [e.matchId, e.kind])).toEqual([["EUW1_2", "death"], ["EUW1_1", "kill"], ["EUW1_1", "death"]]);

    expect(mapSummary(db, parseFilters({ accounts: "puuid-2" }, tracked))).toMatchObject({ kills: 0, deaths: 1, earlyDeaths: 0 });
  });

  test("the points are capped, not the totals; only Summoner's Rift counts", () => {
    const { db, tracked } = withKills();
    expect(mapEvents(db, parseFilters({}, tracked), 2)).toHaveLength(2);
    db.$client.run("UPDATE matches SET map_id = 12 WHERE match_id = 'EUW1_2'");
    expect(mapSummary(db, parseFilters({}, tracked))).toMatchObject({ kills: 1, deaths: 1, earlyDeaths: 0 });
  });

  test("places every event in the zone the browser would", () => {
    const { db, tracked } = setup();
    // Spread over the whole map and a little past its edges, where coordinates go negative.
    for (let i = 0; i < 600; i++) {
      const x = ((i * 7919) % 15400) - 300;
      const y = ((i * 104729) % 15400) - 300;
      db.$client.run("INSERT INTO kill_events (match_id, t, killer, victim, assists, x, y) VALUES ('EUW1_1', ?, ?, ?, '[]', ?, ?)", [i * 1000, i % 2 ? 1 : 6, i % 2 ? 6 : 1, x, y]);
    }
    const f = parseFilters({ accounts: "puuid-1" }, tracked);
    const expected = hexbin(
      mapEvents(db, f, 10_000).map((e) => ({ ...toMapPixels(e.x, e.y), kind: e.kind })),
      MAP_HEX_RADIUS,
    );
    const byKey = (zones: { key: string }[]) => [...zones].sort((a, b) => a.key.localeCompare(b.key));
    expect(byKey(mapSummary(db, f).zones)).toEqual(byKey(expected));
  });
});

describe("featTotals", () => {
  /** Player 1 in two games (the second is newer), on the same champion. */
  function withFeats() {
    const { db, tracked } = setup();
    const set = (matchId: string, extras: unknown, feats: unknown) =>
      db.$client.run("UPDATE participants SET extras = ?, feats = ? WHERE match_id = ? AND participant_id = 1", [JSON.stringify(extras), JSON.stringify(feats), matchId]);
    set(
      "EUW1_1",
      { multikills: [2, 1, 0, 0], casts: [100, 50, 40, 8] },
      { counts: { soloKills: 3, towerDives: 0 }, form: 1, kills: { n: 2, damage: [100, 0, 300, 0, 0, 0, 0, 0] }, deaths: { n: 1, damage: [[7, 2, 500], [7, 7, 900], [0, 8, 200]] } },
    );
    set("EUW1_2", { multikills: [2, 0, 0, 0] }, { counts: { soloKills: 1 }, form: 2, kills: { n: 1, damage: [0, 0, 100, 0, 0, 50, 0, 0] }, deaths: { n: 2, damage: [[7, 2, 100]] } });
    return featTotals(db, parseFilters({ accounts: "puuid-1" }, tracked));
  }

  test("adds games up, averages only over those Riot sent a count for, and keeps the best one", () => {
    const feats = withFeats();
    expect(feats.games).toBe(2);
    expect(feats.feats.soloKills).toMatchObject({ total: 4, games: 2, best: { matchId: "EUW1_1", value: 3 } });
    // Sent once, as a zero: no best game.
    expect(feats.feats.towerDives).toEqual({ total: 0, games: 1, best: null });
    expect(feats.feats.healShield).toBeUndefined();
    // Two doubles in both games: the newest is kept.
    expect(feats.multikills.map((m) => [m.total, m.best?.matchId])).toEqual([[4, "EUW1_2"], [1, "EUW1_1"], [0, undefined], [0, undefined]]);
    expect(feats.casts).toEqual({ games: 1, total: [100, 50, 40, 8] });
    expect(feats.forms).toHaveLength(2);
  });

  test("adds damage up by ability, and ranks what hurts the most without items and runes", () => {
    const feats = withFeats();
    expect(feats.kills).toEqual({ n: 3, damage: [100, 0, 400, 0, 0, 50, 0, 0] });
    expect(feats.deaths).toEqual({
      n: 3,
      total: 1700,
      sources: [
        { championId: 7, source: "q", damage: 600 },
        { championId: 0, source: "tower", damage: 200 },
      ],
      // The enemy's items count here: it dealt them.
      champions: [{ championId: 7, damage: 1500 }],
      types: [
        { source: "other", damage: 900 },
        { source: "q", damage: 600 },
        { source: "tower", damage: 200 },
      ],
    });
  });

  test("gives each account its own sums, and leaves out one that did not play", () => {
    const { db, tracked } = setup();
    const set = (matchId: string, participantId: number, counts: unknown) =>
      db.$client.run("UPDATE participants SET extras = '{}', feats = ? WHERE match_id = ? AND participant_id = ?", [JSON.stringify({ counts }), matchId, participantId]);
    set("EUW1_1", 1, { soloKills: 3, fastestLegendary: 1500 });
    set("EUW1_2", 1, { soloKills: 1, fastestLegendary: 900 });
    set("EUW1_1", 2, { soloKills: 5 });
    const feats = featTotals(db, parseFilters({}, [...tracked, "puuid-2", "puuid-nobody"]));
    const of = (puuid: string) => feats.accounts.find((a) => a.puuid === puuid);
    expect(of("puuid-1")).toMatchObject({ games: 2, feats: { soloKills: { total: 4, best: { value: 3 } } } });
    expect(of("puuid-2")).toMatchObject({ games: 1, feats: { soloKills: { total: 5, games: 1 } } });
    expect(of("puuid-nobody")).toBeUndefined();
    expect(feats.feats.soloKills).toMatchObject({ total: 9, best: { puuid: "puuid-2", value: 5 } });
    // A time: the earliest is the best, though it is the smallest.
    expect(feats.feats.fastestLegendary).toMatchObject({ best: { matchId: "EUW1_2", value: 900 } });
  });

  test("counts who killed you, and the games against them, over the games with a timeline", () => {
    const { db } = setup();
    db.$client.run("DELETE FROM kill_events");
    db.$client.run("UPDATE matches SET timeline_raw = CASE match_id WHEN 'EUW1_1' THEN x'00' END");
    db.$client.run("UPDATE participants SET champion_id = 100 + participant_id");
    const died = (matchId: string, killer: number, victim: number) =>
      db.$client.run("INSERT INTO kill_events (match_id, t, killer, victim, assists, x, y) VALUES (?, 1, ?, ?, '[]', 1, 1)", [matchId, killer, victim]);
    died("EUW1_1", 6, 1);
    died("EUW1_1", 6, 1);
    died("EUW1_1", 7, 1);
    // Someone else's death, a tower's kill, and a game without a timeline.
    died("EUW1_1", 8, 2);
    died("EUW1_1", 0, 1);
    died("EUW1_2", 9, 1);
    const { nemeses } = featTotals(db, parseFilters({}, ["puuid-1"]));
    expect(nemeses.filter((n) => n.deaths)).toEqual([
      { championId: 106, games: 1, deaths: 2 },
      { championId: 107, games: 1, deaths: 1 },
    ]);
    // Enemies only, met but harmless included.
    expect(nemeses.map((n) => n.championId).sort()).toEqual([106, 107, 108, 109, 110]);
  });

  test("games stored before the feats existed count for nothing", () => {
    const { db, tracked } = setup();
    db.$client.run("UPDATE participants SET extras = '{}', feats = '{}'");
    expect(featTotals(db, parseFilters({}, tracked))).toMatchObject({ feats: {}, kills: { n: 0 }, deaths: { n: 0, sources: [], champions: [], types: [] }, forms: [] });
  });
});
