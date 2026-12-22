import {
  isAccountColor,
  isPlatform,
  normalizeUsername,
  PERMISSIONS,
  type AcceptInviteRequest,
  type AccountDto,
  type AddAccountRequest,
  type ApiErrorBody,
  type CreateFollowRequest,
  type CreateInviteRequest,
  type Credentials,
  type MeDto,
  type Permission,
  type Platform,
  type StatusDto,
  type UpdateAccountRequest,
  type UpdateOwnAccountRequest,
  type UpdateUserRequest,
  type UserDto,
} from "@los/shared";
import { asc, eq } from "drizzle-orm";
import { Hono, type Context, type Next } from "hono";
import { compress } from "hono/compress";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { HTTPException } from "hono/http-exception";
import { existsSync } from "node:fs";
import { resolve, sep } from "node:path";
import { Throttle } from "../auth/throttle.ts";
import {
  acceptLink,
  can,
  checkPassword,
  checkUsername,
  createFirstAdmin,
  createInvite,
  createResetLink,
  createSession,
  deleteInvite,
  deleteSession,
  deleteSessions,
  deleteUser,
  findInvite,
  findUser,
  linkInfo,
  listInvites,
  listUsers,
  renameUser,
  SESSION_DAYS,
  sessionUser,
  setPassword,
  setPermissions,
  setShared,
  toDto,
  userCount,
  verifyCredentials,
  visiblePuuids,
} from "../auth/users.ts";
import { createRequest, decideRequest, deleteRequest, findRequest, listRequests, pendingRequests, shareAccount } from "../auth/requests.ts";
import type { Db } from "../db/client.ts";
import { accounts } from "../db/schema.ts";
import { demoLookup } from "../demo/live.ts";
import { Scout } from "../live/scout.ts";
import { RiotApiError, RiotAuthError } from "../riot/client.ts";
import type { RiotClient } from "../riot/client.ts";
import type { StaticData } from "../riot/ddragon.ts";
import { UserError, type SyncEngine } from "../sync/engine.ts";
import { parseFilters } from "./filters.ts";
import * as q from "./queries/index.ts";

interface Deps {
  db: Db;
  riot: RiotClient;
  engine: SyncEngine;
  staticData: StaticData;
  demo: boolean;
  pollIntervalSeconds: number;
  /** False when the admin comes from ADMIN_USERNAME / ADMIN_PASSWORD: then nobody may claim it from the browser. */
  setupAllowed?: boolean;
  webDist: string;
}

type Env = { Variables: { user: UserDto; token?: string } };

const COOKIE = "los_session";
/** Demo data is generated: no sign-in, and everything that would change it is refused. */
const DEMO_USER: UserDto = { id: 0, username: "demo", role: "admin", permissions: [...PERMISSIONS] };
/** Reachable signed out: the healthcheck, signing in itself, and the one-time links. */
const PUBLIC = new Set(["/health", "/auth/me", "/auth/login", "/auth/setup", "/auth/logout"]);
const isPublic = (path: string) => PUBLIC.has(path) || /^\/auth\/invite\/[^/]+$/.test(path);
const WINDOW = 15 * 60 * 1000;
const NOTE_LENGTH = 2000;

const refused = (error: string, code: ApiErrorBody["code"]): ApiErrorBody => ({ error, code });

export function createApp({ db, riot, engine, staticData, demo, pollIntervalSeconds, setupAllowed = true, webDist }: Deps) {
  const app = new Hono<Env>();
  app.use("/api/*", compress());

  const failuresByName = new Throttle(10, WINDOW);
  const failuresByAddress = new Throttle(30, WINDOW);

  const listAccounts = () => db.select().from(accounts).orderBy(asc(accounts.addedAt)).all();
  const scout = new Scout(db, demo ? demoLookup : riot);
  const visible = (c: Context<Env>) => visiblePuuids(db, c.get("user"));

  const https = (c: Context<Env>) =>
    c.req.header("x-forwarded-proto")?.split(",")[0]?.trim() === "https" || new URL(c.req.url).protocol === "https:";
  const startSession = (c: Context<Env>, token: string) =>
    setCookie(c, COOKIE, token, { httpOnly: true, sameSite: "Lax", secure: https(c), path: "/", maxAge: SESSION_DAYS * 24 * 60 * 60 });
  /** Behind Coolify's proxy the first forwarded address is the visitor's. */
  const address = (c: Context<Env>) => c.req.header("x-forwarded-for")?.split(",")[0]?.trim() || c.req.header("x-real-ip") || "direct";
  const body = async <T,>(c: Context<Env>) => (await c.req.json().catch(() => ({}))) as Partial<T>;

  const admin = async (c: Context<Env>, next: Next) => {
    if (c.get("user").role !== "admin") return c.json(refused("Only the admin can do this.", "forbidden"), 403);
    await next();
  };
  /** What the admin lets members do; the admin passes them all. */
  const allowed = (permission: Permission) => async (c: Context<Env>, next: Next) => {
    if (!can(c.get("user"), permission)) return c.json(refused("The admin has not allowed you to do this.", "notAllowed"), 403);
    await next();
  };
  const writable = async (c: Context<Env>, next: Next) => {
    if (demo) return c.json(refused("The demo cannot be changed.", "demoReadOnly"), 400);
    await next();
  };

  const api = new Hono<Env>();

  // A form on another site cannot post here with the visitor's cookie (SameSite=Lax), and a script cannot either:
  // any request that changes something must come from this origin.
  api.use("*", async (c, next) => {
    const origin = c.req.header("origin");
    if (origin && !["GET", "HEAD", "OPTIONS"].includes(c.req.method)) {
      const hosts = [c.req.header("x-forwarded-host"), c.req.header("host"), new URL(c.req.url).host].flatMap((h) => (h ? h.split(",").map((s) => s.trim()) : []));
      let host = "";
      try {
        host = new URL(origin).host;
      } catch {
        // An unreadable Origin is refused below.
      }
      if (!hosts.includes(host)) return c.json(refused("Requests from another site are refused.", "forbidden"), 403);
    }
    await next();
  });

  api.use("*", async (c, next) => {
    if (demo) {
      c.set("user", DEMO_USER);
      return next();
    }
    if (isPublic(c.req.path.replace(/^\/api/, ""))) return next();
    const token = getCookie(c, COOKIE);
    const session = sessionUser(db, token);
    if (!session || !token) return c.json(refused("Sign in first.", "unauthenticated"), 401);
    if (session.extended) startSession(c, token);
    c.set("user", session.user);
    c.set("token", token);
    await next();
  });

  api.get("/health", (c) => c.json({ ok: true }));

  // --- Signing in ---

  api.get("/auth/me", (c) => {
    if (demo) return c.json({ user: DEMO_USER, setupRequired: false } satisfies MeDto);
    const session = sessionUser(db, getCookie(c, COOKIE));
    return c.json({ user: session?.user ?? null, setupRequired: !session && setupAllowed && userCount(db) === 0 } satisfies MeDto);
  });

  api.post("/auth/setup", async (c) => {
    if (demo || !setupAllowed) return c.json(refused("The admin account already exists.", "setupDone"), 400);
    const { username = "", password = "" } = await body<Credentials>(c);
    const user = await createFirstAdmin(db, { username, password });
    startSession(c, createSession(db, user.id));
    return c.json({ user, setupRequired: false } satisfies MeDto, 201);
  });

  api.post("/auth/login", async (c) => {
    if (demo) return c.json({ user: DEMO_USER, setupRequired: false } satisfies MeDto);
    const credentials = await body<Credentials>(c);
    const name = normalizeUsername(String(credentials.username ?? ""));
    const from = address(c);
    if (failuresByName.blocked(name) || failuresByAddress.blocked(from)) {
      return c.json(refused("Too many attempts: wait 15 minutes.", "tooManyAttempts"), 429);
    }
    const user = await verifyCredentials(db, name, String(credentials.password ?? ""));
    if (!user) {
      failuresByName.fail(name);
      failuresByAddress.fail(from);
      return c.json(refused("Wrong username or password.", "badCredentials"), 401);
    }
    failuresByName.reset(name);
    startSession(c, createSession(db, user.id));
    return c.json({ user, setupRequired: false } satisfies MeDto);
  });

  api.post("/auth/logout", (c) => {
    deleteSession(db, getCookie(c, COOKIE));
    deleteCookie(c, COOKIE, { path: "/" });
    return c.body(null, 204);
  });

  /** What a one-time link is for, before using it; an unknown, used or expired link is a 404. */
  api.get("/auth/invite/:token", (c) => {
    const info = linkInfo(db, c.req.param("token") ?? "");
    return info ? c.json(info) : c.json(refused("This link has expired or was already used.", "inviteInvalid"), 404);
  });

  /** Uses a link (creates the account, or sets the new password) and signs in. */
  api.post("/auth/invite/:token", writable, async (c) => {
    const request = await body<AcceptInviteRequest>(c);
    const user = await acceptLink(db, c.req.param("token") ?? "", { username: request.username, password: String(request.password ?? "") });
    startSession(c, createSession(db, user.id));
    return c.json({ user, setupRequired: false } satisfies MeDto, 201);
  });

  /** Your own username or password; the current password is asked again, and a new one signs your other browsers out. */
  api.patch("/auth/account", writable, async (c) => {
    const me = c.get("user");
    const request = await body<UpdateOwnAccountRequest>(c);
    const key = `account:${me.id}`;
    if (failuresByName.blocked(key)) return c.json(refused("Too many attempts: wait 15 minutes.", "tooManyAttempts"), 429);
    if (!(await verifyCredentials(db, me.username, String(request.currentPassword ?? "")))) {
      failuresByName.fail(key);
      return c.json(refused("Your current password is wrong.", "wrongPassword"), 400);
    }
    failuresByName.reset(key);
    const username = request.username !== undefined ? checkUsername(request.username) : null;
    const password = request.newPassword ? checkPassword(request.newPassword) : null;
    if (username && username !== me.username) renameUser(db, me.id, username);
    if (password) {
      await setPassword(db, me.id, password);
      deleteSessions(db, me.id, c.get("token"));
    }
    return c.json({ user: toDto(findUser(db, me.id)!), setupRequired: false } satisfies MeDto);
  });

  // --- Users (admin) ---

  api.get("/users", admin, (c) => c.json(demo ? [] : listUsers(db)));

  /**
   * Which accounts a member sees, and what they may do. Accounts are created by invitation only: the admin never knows
   * a password. The admin's own access never changes.
   */
  api.patch("/users/:id", admin, writable, async (c) => {
    const target = findUser(db, Number(c.req.param("id")));
    if (!target) return c.json(refused("No such user.", "userNotFound"), 404);
    const request = await body<UpdateUserRequest>(c);
    if (target.role === "member") {
      if (Array.isArray(request.puuids)) setShared(db, target.id, request.puuids.map(String));
      if (request.permissions && typeof request.permissions === "object") setPermissions(db, target.id, request.permissions);
    }
    return c.body(null, 204);
  });

  /** A link that lets a member choose a new password. Not for yourself: Your account asks for the current one. */
  api.post("/users/:id/reset-link", admin, writable, (c) => {
    const target = findUser(db, Number(c.req.param("id")));
    if (!target) return c.json(refused("No such user.", "userNotFound"), 404);
    if (target.id === c.get("user").id) return c.json(refused("Change your own password in Your account.", "forbidden"), 403);
    return c.json(createResetLink(db, target.id, c.get("user").id), 201);
  });

  // --- Invitations: the admin's, and those of members allowed to invite ---

  api.get("/invites", allowed("invite"), (c) => c.json(demo ? [] : listInvites(db, c.get("user"))));

  /** A member shares only accounts they see themselves. */
  api.post("/invites", allowed("invite"), writable, async (c) => {
    const request = await body<CreateInviteRequest>(c);
    const seen = new Set(visible(c));
    const puuids = (Array.isArray(request.puuids) ? request.puuids.map(String) : []).filter((p) => seen.has(p));
    return c.json(createInvite(db, puuids, c.get("user").id), 201);
  });

  /** The admin revokes any link; a member their own invitations. */
  api.delete("/invites/:id", allowed("invite"), writable, (c) => {
    const me = c.get("user");
    const link = findInvite(db, Number(c.req.param("id")));
    if (link && (me.role === "admin" || (link.kind === "invite" && link.createdBy === me.id))) deleteInvite(db, link.id);
    return c.body(null, 204);
  });

  api.delete("/users/:id", admin, writable, (c) => {
    const id = Number(c.req.param("id"));
    if (id === c.get("user").id) return c.json(refused("You cannot delete your own account.", "cannotDeleteSelf"), 400);
    if (!findUser(db, id)) return c.json(refused("No such user.", "userNotFound"), 404);
    deleteUser(db, id);
    return c.body(null, 204);
  });

  // --- Follow requests: members ask, the admin answers ---

  api.get("/follow-requests", (c) => c.json(demo ? [] : listRequests(db, c.get("user"))));

  api.post("/follow-requests", allowed("requestFollow"), writable, async (c) => {
    if (c.get("user").role === "admin") return c.json(refused("Add the account yourself.", "forbidden"), 403);
    return c.json(createRequest(db, c.get("user"), await body<CreateFollowRequest>(c)), 201);
  });

  /** Tracks the account (or finds it, when it already is) and shares it with whoever asked. */
  api.post("/follow-requests/:id/approve", admin, writable, async (c) => {
    const request = findRequest(db, Number(c.req.param("id")));
    if (!request) return c.json(refused("No such request.", "requestNotFound"), 404);
    if (request.status !== "pending") return c.json(refused("This request was already answered.", "requestDecided"), 409);
    const platform = isPlatform(request.platform) ? request.platform : "auto";
    try {
      const puuid = await engine.addAccount(request.riotId, platform, { reuse: true });
      shareAccount(db, request.userId, puuid);
      decideRequest(db, request.id, "approved");
      return c.json({ puuid });
    } catch (error) {
      if (error instanceof RiotAuthError) return c.json({ error: error.message, code: error.code } satisfies ApiErrorBody, 502);
      if (error instanceof RiotApiError) {
        return c.json({ error: error.message, code: "riotError", params: { message: error.message } } satisfies ApiErrorBody, 502);
      }
      throw error;
    }
  });

  api.post("/follow-requests/:id/decline", admin, writable, (c) => {
    const request = findRequest(db, Number(c.req.param("id")));
    if (!request) return c.json(refused("No such request.", "requestNotFound"), 404);
    if (request.status !== "pending") return c.json(refused("This request was already answered.", "requestDecided"), 409);
    decideRequest(db, request.id, "declined");
    return c.body(null, 204);
  });

  /** A member withdraws one of theirs; the admin clears any. */
  api.delete("/follow-requests/:id", writable, (c) => {
    const me = c.get("user");
    const request = findRequest(db, Number(c.req.param("id")));
    if (!request || (me.role !== "admin" && request.userId !== me.id)) return c.json(refused("No such request.", "requestNotFound"), 404);
    deleteRequest(db, request.id);
    return c.body(null, 204);
  });

  // --- App data, limited to the accounts the user may see ---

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

  api.get("/games", (c) => c.json(q.games(db, parseFilters(c.req.query(), visible(c)))));

  api.get("/matches", (c) => {
    const limit = Math.min(100, Math.max(1, Number(c.req.query("limit") ?? 20)));
    const offset = Math.max(0, Number(c.req.query("offset") ?? 0));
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

  app.route("/api", api);
  app.notFound((c) => (c.req.path.startsWith("/api/") ? c.json({ error: "Not found" }, 404) : serveWeb(c.req.path)));
  app.onError((error, c) => {
    if (error instanceof UserError) return c.json({ error: error.message, code: error.code, params: error.params } satisfies ApiErrorBody, 400);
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
