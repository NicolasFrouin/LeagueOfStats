import type { StatusDto } from "@los/shared";
import type { Hono } from "hono";
import { pendingRequests } from "../../auth/requests.ts";
import type { AppContext, Env } from "../context.ts";

/** The server's health, and the names and icons of the game (Data Dragon). */
export function statusRoutes(api: Hono<Env>, { db, riot, engine, staticData, demo, pollIntervalSeconds }: AppContext) {
  /** Sync health; the server's own errors and rate limits are the admin's business only. */
  api.get("/status", (c) => {
    const counts = engine.queueCounts();
    const isAdmin = c.get("user").role === "admin";
    const status: StatusDto = {
      demo,
      apiKeyConfigured: riot.configured,
      apiKeyValid: riot.keyValid,
      lastError: isAdmin ? engine.lastError : null,
      lastErrorCode: isAdmin ? engine.lastErrorCode : null,
      queue: { pending: counts.pending, done: counts.done, missing: counts.missing + counts.error },
      rateLimits: isAdmin ? riot.limiter.usage() : [],
      ddragonVersion: staticData.version,
      pollIntervalSeconds,
      followRequests: isAdmin && !demo ? pendingRequests(db) : 0,
    };
    return c.json(status);
  });

  api.get("/static", async (c) => {
    const data = await staticData.get(c.req.query("locale"));
    if (!data) return c.json({ error: "Data Dragon is unreachable and nothing is cached yet." }, 503);
    c.header("Cache-Control", "private, max-age=3600");
    return c.json(data);
  });

  api.get("/static/items", async (c) => {
    const data = await staticData.items(c.req.query("patch"), c.req.query("locale"));
    if (!data) return c.json({ error: "Data Dragon is unreachable and nothing is cached yet." }, 503);
    c.header("Cache-Control", "private, max-age=86400");
    return c.json(data);
  });

  api.get("/static/champions/:id", async (c) => {
    const id = Number(c.req.param("id"));
    if (!Number.isInteger(id) || id <= 0) return c.json({ error: "Unknown champion." }, 400);
    const data = await staticData.champion(id, c.req.query("locale"));
    if (!data) return c.json({ error: "Data Dragon is unreachable or does not know this champion." }, 503);
    c.header("Cache-Control", "private, max-age=86400");
    return c.json(data);
  });
}
