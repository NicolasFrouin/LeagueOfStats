import { isAccountColor, isPlatform, type AccountDto, type AddAccountRequest, type ApiErrorBody, type Platform, type UpdateAccountRequest } from "@los/shared";
import { eq } from "drizzle-orm";
import type { Hono } from "hono";
import { shareAccount } from "../../auth/requests.ts";
import { can } from "../../auth/users.ts";
import { accounts } from "../../db/schema.ts";
import { demoLookup } from "../../demo/live.ts";
import { Scout } from "../../live/scout.ts";
import { RiotApiError, RiotAuthError } from "../../riot/client.ts";
import { admin, allowed, body, refused, type AppContext, type Env } from "../context.ts";

const NOTE_LENGTH = 2000;

/** The followed accounts a person may see: their settings, syncing, and live games. */
export function accountRoutes(api: Hono<Env>, { db, riot, engine, demo, listAccounts, visible, writable }: AppContext) {
  const scout = new Scout(db, demo ? demoLookup : riot);

  api.get("/accounts", (c) => {
    const seen = new Set(visible(c));
    const isAdmin = c.get("user").role === "admin";
    const list: AccountDto[] = listAccounts()
      .filter((a) => seen.has(a.puuid))
      .map((a) => ({
        puuid: a.puuid,
        gameName: a.gameName,
        tagLine: a.tagLine,
        platform: a.platform as Platform,
        profileIconId: a.profileIconId,
        summonerLevel: a.summonerLevel,
        color: a.color,
        colorLocked: a.colorLocked,
        ...(isAdmin ? { note: a.note } : {}),
        addedAt: a.addedAt,
        lastSyncAt: a.lastSyncAt,
        backfillDone: a.backfillDone,
        matchesStored: engine.storedCount(a.puuid),
        matchesPending: engine.queueCounts(a.puuid).pending,
        lastError: a.lastError,
      }));
    return c.json(list);
  });

  /** The admin adds an account; a member allowed to add one gets it shared with them (found, if it is already followed). */
  api.post("/accounts", allowed("addAccounts"), writable, async (c) => {
    const me = c.get("user");
    const request = await body<AddAccountRequest>(c);
    const platform = request.platform && (request.platform === "auto" || isPlatform(request.platform)) ? request.platform : "auto";
    try {
      const puuid = await engine.addAccount(String(request.riotId ?? ""), platform, { reuse: me.role !== "admin" });
      if (me.role !== "admin") shareAccount(db, me.id, puuid);
      return c.json({ puuid }, 201);
    } catch (error) {
      if (error instanceof RiotAuthError) return c.json({ error: error.message, code: error.code } satisfies ApiErrorBody, 502);
      if (error instanceof RiotApiError) {
        return c.json({ error: error.message, code: "riotError", params: { message: error.message } } satisfies ApiErrorBody, 502);
      }
      throw error;
    }
  });

  /** The color: the admin's, or a member's for an account shared with them while unlocked. The lock and the note: the admin's. */
  api.patch("/accounts/:puuid", writable, async (c) => {
    const puuid = c.req.param("puuid") ?? "";
    const account = visible(c).includes(puuid) ? listAccounts().find((a) => a.puuid === puuid) : undefined;
    if (!account) return c.json(refused("No such account.", "accountNotFound"), 404);
    const isAdmin = c.get("user").role === "admin";
    const request = await body<UpdateAccountRequest>(c);
    const changes: Partial<typeof accounts.$inferInsert> = {};
    if (request.color !== undefined) {
      if (!can(c.get("user"), "changeColor")) return c.json(refused("The admin has not allowed you to do this.", "notAllowed"), 403);
      if (!isAccountColor(request.color)) return c.json(refused("Pick a palette color or a #rrggbb one.", "invalidColor"), 400);
      if (account.colorLocked && !isAdmin) return c.json(refused("The admin locked this color.", "colorLocked"), 403);
      changes.color = request.color.toLowerCase();
    }
    if (request.colorLocked !== undefined || request.note !== undefined) {
      if (!isAdmin) return c.json(refused("Only the admin can do this.", "forbidden"), 403);
      if (request.colorLocked !== undefined) changes.colorLocked = !!request.colorLocked;
      if (request.note !== undefined) changes.note = String(request.note).slice(0, NOTE_LENGTH);
    }
    if (Object.keys(changes).length) db.update(accounts).set(changes).where(eq(accounts.puuid, puuid)).run();
    return c.body(null, 204);
  });

  api.delete("/accounts/:puuid", admin, writable, (c) => {
    engine.removeAccount(c.req.param("puuid") ?? "");
    return c.body(null, 204);
  });

  api.post("/sync", allowed("sync"), (c) => {
    engine.pollNow();
    return c.body(null, 202);
  });

  api.get("/live", (c) => {
    const seen = new Set(visible(c));
    return c.json([...engine.live.values()].filter((game) => seen.has(game.puuid)));
  });

  /** Ranks, mastery and shared history for the ten players of one of your accounts' live game. */
  api.get("/live/:puuid/scout", allowed("liveScout"), async (c) => {
    const puuid = c.req.param("puuid") ?? "";
    const seen = visible(c);
    const game = seen.includes(puuid) ? engine.live.get(puuid) : undefined;
    const account = listAccounts().find((a) => a.puuid === puuid);
    if (!game || !account) return c.json(refused("This account is not in a game right now.", "notInGame"), 404);
    return c.json(await scout.scout(game, account.platform as Platform, seen));
  });
}
