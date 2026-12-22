import type { Hono } from "hono";
import type { AppContext, Env } from "../context.ts";
import { parseFilters } from "../filters.ts";
import * as q from "../queries/index.ts";

/** A whole number from the address, within bounds; anything else is the fallback. */
const whole = (value: string | undefined, fallback: number, min: number, max: number) => {
  const n = Math.trunc(Number(value ?? fallback));
  return Number.isNaN(n) ? fallback : Math.min(max, Math.max(min, n));
};

/** Every stats page, over the filters and limited to the accounts the person may see. */
export function statsRoutes(api: Hono<Env>, { db, staticData, listAccounts, visible }: AppContext) {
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

  api.get("/runes", (c) => c.json(q.runeGames(db, parseFilters(c.req.query(), visible(c)))));
  api.get("/recap", (c) => c.json(q.recapGames(db, parseFilters(c.req.query(), visible(c)))));

  api.get("/feats", (c) => c.json(q.championFeats(db, parseFilters(c.req.query(), visible(c)))));

  api.get("/map", (c) => c.json(q.mapSummary(db, parseFilters(c.req.query(), visible(c)))));
}
