import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { openDb } from "../db/client.ts";
import { accounts, matchQueue, rankSnapshots } from "../db/schema.ts";
import { reextractMatch } from "../ingest/store.ts";
import { RiotClient } from "../riot/client.ts";
import { match, participant, timeline } from "../test/fixtures.ts";
import { SyncEngine } from "./engine.ts";

const ME = "puuid-3";

/** A fake Riot API: `history` is the account's match ids, newest first. */
function fakeRiot(
  history: string[],
  { lp = () => 50, season = () => ({}), start, refuse = () => false }: { lp?: () => number; season?: () => object; start?: (matchId: string) => number; refuse?: (puuid: string) => boolean } = {},
) {
  const calls: string[] = [];
  let games = 0;
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  const handler = async (input: string | URL | Request) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    const path = url.pathname;
    calls.push(path);
    if (path.startsWith("/riot/account/v1/accounts/by-riot-id/")) return json({ puuid: ME, gameName: "Player3", tagLine: "EUW" });
    if (path.startsWith("/riot/account/v1/accounts/by-puuid/")) return json({ puuid: ME, gameName: "Player3", tagLine: "EUW" });
    if (path.startsWith("/riot/account/v1/region/")) return json({ puuid: ME, game: "lol", region: "euw1" });
    if (path.startsWith("/lol/summoner/v4/")) return json({ puuid: ME, profileIconId: 1, summonerLevel: 100, revisionDate: 0 });
    if (path.startsWith("/lol/spectator/v5/")) return json({ status: { status_code: 404 } }, 404);
    if (path.startsWith("/lol/champion-mastery/v4/")) return json([{ championId: 3, championLevel: 7, championPoints: 50_000, lastPlayTime: 1, ...season() }]);
    if (path.startsWith("/lol/league/v4/entries/by-puuid/")) {
      if (refuse(path.split("/").at(-1)!)) return json({}, 400);
      return json([{ queueType: "RANKED_SOLO_5x5", tier: "GOLD", rank: "II", leaguePoints: lp(), wins: 10 + games, losses: 10, hotStreak: false }]);
    }
    if (path.endsWith("/ids")) {
      const start = Number(url.searchParams.get("start") ?? 0);
      const count = Number(url.searchParams.get("count") ?? 20);
      return json(history.slice(start, start + count));
    }
    const id = path.match(/\/lol\/match\/v5\/matches\/([^/]+)(\/timeline)?$/);
    if (id) {
      const [, matchId, isTimeline] = id;
      if (!history.includes(matchId)) return json({}, 404);
      if (isTimeline) return json({ ...timeline(), metadata: { matchId } });
      const m = match({ gameStartTimestamp: start?.(matchId) ?? 1_700_000_000_000 + (history.length - history.indexOf(matchId)) * 3_600_000 }, Array.from({ length: 10 }, (_, i) => participant(i + 1)));
      m.metadata.matchId = matchId;
      return json(m);
    }
    return json({ error: path }, 500);
  };
  return {
    calls,
    winGame: () => {
      games++;
    },
    install: () => {
      const original = globalThis.fetch;
      globalThis.fetch = handler as typeof fetch;
      return () => {
        globalThis.fetch = original;
      };
    },
  };
}

function setup(history: string[], options?: Parameters<typeof fakeRiot>[1]) {
  const riot = fakeRiot(history, options);
  const restore = riot.install();
  const db = openDb(":memory:");
  const client = new RiotClient("RGAPI-test");
  for (const host of ["euw1", "europe"]) client.limiter.setLimits(host, [{ count: 10_000, windowMs: 1000 }]);
  const engine = new SyncEngine(db, client, { pollIntervalSeconds: 60, backfill: true, backfillTimelines: true });
  const account = () => db.select().from(accounts).get()!;
  const pending = () => db.select().from(matchQueue).all().filter((q) => q.status === "pending");
  /** One worker pass: fetch every queued game, then one backfill page; true while there is work left. */
  const work = async () => {
    for (const item of pending()) await engine["fetchMatch"](item);
    return engine["backfillPage"]();
  };
  return { riot, restore, db, engine, account, pending, work };
}

let cleanup: (() => void) | null = null;
beforeEach(() => {
  cleanup = null;
});
afterEach(() => cleanup?.());

describe("SyncEngine", () => {
  test("adds an account with its detected server and the first color", async () => {
    const t = setup([]);
    cleanup = t.restore;
    await t.engine.addAccount("Player3#EUW", "auto");
    expect(t.account()).toMatchObject({ puuid: ME, platform: "euw1", color: "s1", gameName: "Player3" });
    await expect(t.engine.addAccount("Player3#EUW", "auto")).rejects.toThrow("already tracked");
  });

  test("polls new games, stores them with timelines and reads the rank after each ranked one", async () => {
    const t = setup(["EUW1_3", "EUW1_2", "EUW1_1"]);
    cleanup = t.restore;
    await t.engine.addAccount("Player3#EUW", "euw1");
    await t.engine["pollAccount"](t.account());
    expect(t.pending().map((q) => [q.matchId, q.priority])).toEqual([
      ["EUW1_3", 0],
      ["EUW1_2", 0],
      ["EUW1_1", 0],
    ]);
    await t.work();
    const stored = t.db.$client.query("SELECT match_id, timeline_raw IS NOT NULL AS tl FROM matches ORDER BY match_id").all();
    expect(stored).toEqual([
      { match_id: "EUW1_1", tl: 1 },
      { match_id: "EUW1_2", tl: 1 },
      { match_id: "EUW1_3", tl: 1 },
    ]);
    expect(t.db.select().from(rankSnapshots).all().length).toBe(1);
    expect(t.riot.calls.filter((c) => c.includes("/lol/league/")).length).toBeGreaterThanOrEqual(2);
  });

  test("keeps the season's milestone and grades, which can change without a point won", async () => {
    let season = {};
    const t = setup([], { season: () => season });
    cleanup = t.restore;
    await t.engine.addAccount("Player3#EUW", "euw1");
    const readAgain = async () => {
      t.db.update(accounts).set({ lastMasteryAt: null }).run();
      await t.engine["pollAccount"](t.account());
      return t.db.$client.query("SELECT milestone, grades, tokens, (SELECT COUNT(*) FROM mastery_snapshots) AS snapshots FROM mastery").get();
    };
    expect(await readAgain()).toEqual({ milestone: 0, grades: "[]", tokens: 0, snapshots: 1 });
    season = { championSeasonMilestone: 2, milestoneGrades: ["S-", "A"], tokensEarned: 1 };
    // Saved, but no new snapshot: those follow points and levels.
    expect(await readAgain()).toEqual({ milestone: 2, grades: '["S-","A"]', tokens: 1, snapshots: 1 });
  });

  test("pages back through history until the first game", async () => {
    const history = Array.from({ length: 230 }, (_, i) => `EUW1_${1000 - i}`);
    const t = setup(history);
    cleanup = t.restore;
    await t.engine.addAccount("Player3#EUW", "euw1");
    await t.engine["pollAccount"](t.account());
    while (await t.work());
    expect(t.account().backfillDone).toBe(true);
    const stored = t.db.$client.query("SELECT COUNT(*) AS n FROM matches").get() as { n: number };
    expect(stored.n).toBe(230);
  }, 20_000);

  test("after downtime, keeps paging until it reaches a game it already has", async () => {
    const history = ["EUW1_1"];
    const t = setup(history);
    cleanup = t.restore;
    await t.engine.addAccount("Player3#EUW", "euw1");
    await t.engine["pollAccount"](t.account());
    while (await t.work());
    // 150 games played while the server was off: more than one poll page.
    history.unshift(...Array.from({ length: 150 }, (_, i) => `EUW1_${500 - i}`));
    await t.engine["pollAccount"](t.account());
    expect(t.pending().length).toBe(150);
    expect(t.pending().every((q) => q.priority === 0)).toBe(true);
  });

  test("attributes LP to a new ranked game", async () => {
    let lp = 50;
    const history = ["EUW1_1"];
    const t = setup(history, { lp: () => lp });
    cleanup = t.restore;
    await t.engine.addAccount("Player3#EUW", "euw1");
    await t.engine["pollAccount"](t.account());
    while (await t.work());

    history.unshift("EUW1_2");
    t.riot.winGame();
    lp = 72;
    await t.engine["pollAccount"](t.account());
    await t.work();
    const { lpDeltas } = await import("../ranked.ts");
    expect(lpDeltas(t.db, [ME]).get(`${ME}:EUW1_2`)).toBe(22);
  });

  describe("the ranks of a game's players", () => {
    const HOUR = 3_600_000;
    const saved = (t: ReturnType<typeof setup>) =>
      (t.db.$client.query("SELECT match_id || ' ' || puuid AS k FROM game_ranks ORDER BY k").all() as { k: string }[]).map((r) => r.k);
    const everyone = (matchId: string) => Array.from({ length: 10 }, (_, i) => `${matchId} puuid-${i + 1}`).sort();

    test("are read once for each game that just ended, never for an old one", async () => {
      // One over for half an hour, one that ended 25 hours ago.
      const t = setup(["EUW1_2", "EUW1_1"], { start: (id) => Date.now() - (id === "EUW1_2" ? 1 : 25.5) * HOUR });
      cleanup = t.restore;
      await t.engine.addAccount("Player3#EUW", "euw1");
      await t.engine["pollAccount"](t.account());
      await t.work();
      // The followed account's rank was read with its LP: it is not asked for again.
      expect(saved(t)).toEqual([`EUW1_2 ${ME}`]);
      const before = t.riot.calls.length;
      expect(await t.engine["readGameRanks"]()).toBe(true);
      expect(t.riot.calls.length - before).toBe(9);
      expect(saved(t)).toEqual(everyone("EUW1_2"));
      expect(await t.engine["readGameRanks"]()).toBe(false);
      expect(t.riot.calls.length - before).toBe(9);
    });

    test("that could not be read are tried again later, alone, and not forever", async () => {
      let refused = true;
      const t = setup(["EUW1_1"], { start: () => Date.now() - HOUR, refuse: (puuid) => refused && puuid === "puuid-7" });
      cleanup = t.restore;
      const log = spyOn(console, "error").mockImplementation(() => {});
      await t.engine.addAccount("Player3#EUW", "euw1");
      await t.engine["pollAccount"](t.account());
      await t.work();
      expect(await t.engine["readGameRanks"]()).toBe(true);
      expect(saved(t)).toEqual(everyone("EUW1_1").filter((k) => !k.endsWith("puuid-7")));
      // Not right away…
      expect(await t.engine["readGameRanks"]()).toBe(false);
      const due = () => (t.engine["rankRetries"].get("EUW1_1")!.at = 0);
      due();
      const before = t.riot.calls.length;
      expect(await t.engine["readGameRanks"]()).toBe(true);
      expect(t.riot.calls.slice(before)).toEqual(["/lol/league/v4/entries/by-puuid/puuid-7"]);
      due();
      refused = false;
      expect(await t.engine["readGameRanks"]()).toBe(true);
      expect(saved(t)).toEqual(everyone("EUW1_1"));

      // …and three times at most.
      t.db.$client.run("DELETE FROM game_ranks WHERE puuid = 'puuid-7'");
      refused = true;
      for (let i = 0; i < 3; i++) {
        expect(await t.engine["readGameRanks"]()).toBe(true);
        due();
      }
      expect(await t.engine["readGameRanks"]()).toBe(false);
      log.mockRestore();
    });

    test("stay when the stats of stored games are rebuilt", async () => {
      const t = setup(["EUW1_1"], { start: () => Date.now() - HOUR });
      cleanup = t.restore;
      await t.engine.addAccount("Player3#EUW", "euw1");
      await t.engine["pollAccount"](t.account());
      await t.work();
      await t.engine["readGameRanks"]();
      reextractMatch(t.db, "EUW1_1");
      expect(saved(t)).toEqual(everyone("EUW1_1"));
    });
  });

  test("marks a match Riot no longer serves as missing instead of retrying forever", async () => {
    const t = setup(["EUW1_1"]);
    cleanup = t.restore;
    await t.engine.addAccount("Player3#EUW", "euw1");
    t.db.insert(matchQueue).values({ matchId: "EUW1_404", discoveredBy: ME, priority: 1, status: "pending", discoveredAt: 0 }).run();
    await t.engine["fetchMatch"](t.pending().find((q) => q.matchId === "EUW1_404")!);
    expect(t.db.select().from(matchQueue).all().find((q) => q.matchId === "EUW1_404")?.status).toBe("missing");
  });
});
