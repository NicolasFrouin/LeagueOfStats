import { isPlatform, type AccountDto, type AddAccountRequest, type ApiErrorBody, type Platform, type StatusDto } from "@los/shared";
import { asc } from "drizzle-orm";
import { Hono } from "hono";
import { basicAuth } from "hono/basic-auth";
import { compress } from "hono/compress";
import { HTTPException } from "hono/http-exception";
import { existsSync } from "node:fs";
import { resolve, sep } from "node:path";
import type { Db } from "../db/client.ts";
import { accounts } from "../db/schema.ts";
import { RiotApiError, RiotAuthError } from "../riot/client.ts";
import type { RiotClient } from "../riot/client.ts";
import type { StaticData } from "../riot/ddragon.ts";
import { UserError, type SyncEngine } from "../sync/engine.ts";
import { parseFilters } from "./filters.ts";
import * as q from "./queries.ts";

interface Deps {
  db: Db;
  riot: RiotClient;
  engine: SyncEngine;
  staticData: StaticData;
  demo: boolean;
  pollIntervalSeconds: number;
  basicAuth?: { username: string; password: string };
  webDist: string;
}

export function createApp({ db, riot, engine, staticData, demo, pollIntervalSeconds, basicAuth: auth, webDist }: Deps) {
  const app = new Hono();
  if (auth) {
    const guard = basicAuth(auth);
    // The container healthcheck has no credentials.
    app.use("*", (c, next) => (c.req.path === "/api/health" ? next() : guard(c, next)));
  }
  app.use("/api/*", compress());

  const listAccounts = () => db.select().from(accounts).orderBy(asc(accounts.addedAt)).all();
  const trackedPuuids = () => listAccounts().map((a) => a.puuid);

  const api = new Hono();

  api.get("/health", (c) => c.json({ ok: true }));

  api.get("/status", (c) => {
    const counts = engine.queueCounts();
    const status: StatusDto = {
      demo,
      apiKeyConfigured: riot.configured,
      apiKeyValid: riot.keyValid,
      lastError: engine.lastError,
      lastErrorCode: engine.lastErrorCode,
      queue: { pending: counts.pending, done: counts.done, missing: counts.missing + counts.error },
      rateLimits: riot.limiter.usage(),
      ddragonVersion: staticData.version,
      pollIntervalSeconds,
    };
    return c.json(status);
  });

  api.get("/static", async (c) => {
    const data = await staticData.get(c.req.query("locale"));
    if (!data) return c.json({ error: "Data Dragon is unreachable and nothing is cached yet." }, 503);
    c.header("Cache-Control", "public, max-age=3600");
    return c.json(data);
  });

  api.get("/static/items", async (c) => {
    const data = await staticData.items(c.req.query("patch"), c.req.query("locale"));
    if (!data) return c.json({ error: "Data Dragon is unreachable and nothing is cached yet." }, 503);
    c.header("Cache-Control", "public, max-age=86400");
    return c.json(data);
  });

  api.get("/accounts", (c) => {
    const list: AccountDto[] = listAccounts().map((a) => ({
      puuid: a.puuid,
      gameName: a.gameName,
      tagLine: a.tagLine,
      platform: a.platform as Platform,
      profileIconId: a.profileIconId,
      summonerLevel: a.summonerLevel,
      colorSlot: a.colorSlot,
      addedAt: a.addedAt,
      lastSyncAt: a.lastSyncAt,
      backfillDone: a.backfillDone,
      matchesStored: engine.storedCount(a.puuid),
      matchesPending: engine.queueCounts(a.puuid).pending,
      lastError: a.lastError,
    }));
    return c.json(list);
  });

  api.post("/accounts", async (c) => {
    if (demo) return c.json({ error: "Accounts cannot be added in demo mode.", code: "demoReadOnly" } satisfies ApiErrorBody, 400);
    const body = (await c.req.json().catch(() => ({}))) as Partial<AddAccountRequest>;
    const platform = body.platform && (body.platform === "auto" || isPlatform(body.platform)) ? body.platform : "auto";
    try {
      const puuid = await engine.addAccount(String(body.riotId ?? ""), platform);
      return c.json({ puuid }, 201);
    } catch (error) {
      if (error instanceof UserError) return c.json({ error: error.message, code: error.code, params: error.params } satisfies ApiErrorBody, 400);
      if (error instanceof RiotAuthError) return c.json({ error: error.message, code: error.code } satisfies ApiErrorBody, 502);
      if (error instanceof RiotApiError) {
        return c.json({ error: error.message, code: "riotError", params: { message: error.message } } satisfies ApiErrorBody, 502);
      }
      throw error;
    }
  });

  api.delete("/accounts/:puuid", (c) => {
    engine.removeAccount(c.req.param("puuid"));
    return c.body(null, 204);
  });

  api.post("/sync", (c) => {
    engine.pollNow();
    return c.body(null, 202);
  });

  api.get("/live", (c) => c.json([...engine.live.values()]));

  api.get("/games", (c) => c.json(q.games(db, parseFilters(c.req.query(), trackedPuuids()))));

  api.get("/matches", (c) => {
    const limit = Math.min(100, Math.max(1, Number(c.req.query("limit") ?? 20)));
    const offset = Math.max(0, Number(c.req.query("offset") ?? 0));
    return c.json(q.matchList(db, parseFilters(c.req.query(), trackedPuuids()), limit, offset));
  });

  api.get("/matches/:matchId", (c) => {
    const slots = new Map(listAccounts().map((a) => [a.puuid, a.colorSlot]));
    const detail = q.matchDetail(db, c.req.param("matchId"), slots);
    return detail ? c.json(detail) : c.json({ error: "Match not found" }, 404);
  });

  api.get("/ranked", (c) => c.json(q.ranked(db, parseFilters(c.req.query(), trackedPuuids()).puuids)));

  api.get("/mastery", (c) => c.json(q.masteries(db, parseFilters(c.req.query(), trackedPuuids()).puuids)));

  api.get("/teammates", (c) => {
    const tracked = trackedPuuids();
    return c.json(q.teammates(db, parseFilters(c.req.query(), tracked), new Set(tracked)));
  });

  api.get("/map-events", (c) => c.json(q.mapEvents(db, parseFilters(c.req.query(), trackedPuuids()))));

  app.route("/api", api);
  app.notFound((c) => (c.req.path.startsWith("/api/") ? c.json({ error: "Not found" }, 404) : serveWeb(c.req.path)));
  app.onError((error, c) => {
    // A 401 from basic auth must keep its WWW-Authenticate header, or the browser never asks for a login.
    if (error instanceof HTTPException) return error.getResponse();
    console.error(error);
    return c.json({ error: error.message }, 500);
  });

  /** The built UI: real files when they exist, index.html for every other path (client-side routing). */
  function serveWeb(path: string) {
    const root = resolve(webDist);
    const file = resolve(root, `.${decodeURIComponent(path)}`);
    if (file.startsWith(root + sep) && existsSync(file) && Bun.file(file).size > 0 && !file.endsWith(sep)) {
      const immutable = file.includes(`${sep}assets${sep}`);
      return new Response(Bun.file(file), {
        headers: immutable ? { "Cache-Control": "public, max-age=31536000, immutable" } : {},
      });
    }
    const index = resolve(root, "index.html");
    if (existsSync(index)) return new Response(Bun.file(index), { headers: { "Content-Type": "text/html; charset=utf-8" } });
    return new Response("UI not built yet: run `bun run build`, or use `bun run dev` and open http://localhost:5173", {
      status: 404,
    });
  }

  return app;
}
