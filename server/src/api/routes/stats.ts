import { POSITIONS } from "@los/shared";
import type { Hono } from "hono";
import { platformOfMatch } from "../../riot/platform.ts";
import { allowed, refused, riotFailed, type AppContext, type Env } from "../context.ts";
import { parseFilters } from "../filters.ts";
import * as q from "../queries/index.ts";

/** A whole number from the address, within bounds; anything else is the fallback. */
const whole = (value: string | undefined, fallback: number, min: number, max: number) => {
  const n = Math.trunc(Number(value ?? fallback));
  return Number.isNaN(n) ? fallback : Math.min(max, Math.max(min, n));
};

/** Every stats page, over the filters and limited to the accounts the person may see. */
export function statsRoutes(api: Hono<Env>, { db, staticData, scout, listAccounts, visible }: AppContext) {
  api.get("/games", (c) => c.json(q.games(db, parseFilters(c.req.query(), visible(c)))));

  api.get("/matches", (c) => {
    const limit = whole(c.req.query("limit"), 20, 1, 100);
    const offset = whole(c.req.query("offset"), 0, 0, Number.MAX_SAFE_INTEGER);
    return c.json(q.matchList(db, parseFilters(c.req.query(), visible(c)), limit, offset));
  });

  /** Only games one of your accounts played in; the other tracked accounts in it show as anyone else. */
  api.get("/matches/:matchId", (c) => {
    const seen = new Set(visible(c));
    const colors = new Map(listAccounts().flatMap((a) => (seen.has(a.puuid) ? [[a.puuid, a.color] as const] : [])));
    const detail = q.matchDetail(db, c.req.param("matchId"), colors);
    if (!detail || !detail.participants.some((p) => seen.has(p.puuid))) return c.json({ error: "Match not found" }, 404);
    return c.json(detail);
  });

  /** Each player of the game next to other players' games in the same role; nothing when it does not compare (ARAM, Arena…). */
  api.get("/matches/:matchId/performance", (c) => {
    const seen = new Set(visible(c));
    const matchId = c.req.param("matchId");
    if (!q.playedBy(db, matchId, seen)) return c.json({ error: "Match not found" }, 404);
    return c.json(q.matchPerformance(db, matchId, seen));
  });

  /** The players' ranks today, for a game played before they were saved. It asks Riot, so it goes with the live scout. */
  api.get("/matches/:matchId/ranks", allowed("liveScout"), async (c) => {
    const matchId = c.req.param("matchId") ?? "";
    const platform = platformOfMatch(matchId);
    if (!platform || !q.playedBy(db, matchId, new Set(visible(c)))) return c.json({ error: "Match not found" }, 404);
    try {
      const ranks = await scout.ranksNow(platform, q.playersOf(db, matchId));
      return ranks ? c.json(ranks) : c.json(refused("Riot's limit is nearly reached: try again in a minute or two.", "riotBusy"), 429);
    } catch (error) {
      return riotFailed(c, error);
    }
  });

  /** A champion's last games, graded: `champion` is one id here, `position` the role to look at. */
  api.get("/performance/:championId", (c) => {
    const championId = whole(c.req.param("championId"), 0, 0, Number.MAX_SAFE_INTEGER);
    const position = POSITIONS.find((p) => p === c.req.query("position")) ?? null;
    return c.json(q.championPerformance(db, parseFilters(c.req.query(), visible(c)), championId, position));
  });

  api.get("/ranked", (c) => c.json(q.ranked(db, parseFilters(c.req.query(), visible(c)).puuids)));

  api.get("/mastery", (c) => c.json(q.masteries(db, parseFilters(c.req.query(), visible(c)).puuids)));

  api.get("/teammates", (c) => {
    const seen = visible(c);
    return c.json(q.teammates(db, parseFilters(c.req.query(), seen), new Set(seen)));
  });

  /** Starting items (first 90 s), finished items and boots; the rest (components, potions later on) is left out. */
  api.get("/items", async (c) => {
    const kinds = (await staticData.get())?.items;
    const keep = (itemId: number, t: number) => {
      const kind = kinds?.[itemId]?.kind;
      if (!kind) return true;
      return kind === "legendary" || kind === "boots" || (t < 90_000 && kind !== "trinket");
    };
    return c.json(q.itemGames(db, parseFilters(c.req.query(), visible(c)), keep));
  });

  api.get("/items/damage", (c) => c.json(q.itemDamageTotals(db, parseFilters(c.req.query(), visible(c)))));

  api.get("/runes", (c) => c.json(q.runeGames(db, parseFilters(c.req.query(), visible(c)))));
  api.get("/recap", (c) => c.json(q.recapGames(db, parseFilters(c.req.query(), visible(c)))));

  api.get("/feats", (c) => c.json(q.featTotals(db, parseFilters(c.req.query(), visible(c)))));

  api.get("/map", (c) => c.json(q.mapSummary(db, parseFilters(c.req.query(), visible(c)))));
}
