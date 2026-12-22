import { normalizeUsername, type AcceptInviteRequest, type Credentials, type MeDto, type UpdateOwnAccountRequest } from "@los/shared";
import type { Context, Hono } from "hono";
import { deleteCookie, getCookie } from "hono/cookie";
import { Throttle } from "../../auth/throttle.ts";
import {
  acceptLink,
  checkPassword,
  checkUsername,
  createFirstAdmin,
  createSession,
  deleteSession,
  deleteSessions,
  findUser,
  linkInfo,
  renameUser,
  sessionUser,
  setPassword,
  toDto,
  userCount,
  verifyCredentials,
} from "../../auth/users.ts";
import { body, COOKIE, DEMO_USER, refused, startSession, type AppContext, type Env } from "../context.ts";

const WINDOW = 15 * 60 * 1000;

/** Signing in and out, the first admin, one-time links, and your own account. */
export function authRoutes(api: Hono<Env>, { db, demo, setupAllowed = true, clientIpHeader, writable }: AppContext) {
  const triesByName = new Throttle(10, WINDOW);
  const triesByAddress = new Throttle(30, WINDOW);
  /** Apart from the sign-ins, whose names anyone can make up. */
  const triesByUser = new Throttle(10, WINDOW);

  /**
   * Who is asking, as the nearest proxy saw them: it adds the last X-Forwarded-For entry, and the visitor can make up
   * the ones before. Behind a CDN that entry is the CDN itself; CLIENT_IP_HEADER names the header with the visitor's.
   */
  const address = (c: Context<Env>) =>
    (clientIpHeader && c.req.header(clientIpHeader)?.trim()) || c.req.header("x-forwarded-for")?.split(",").at(-1)?.trim() || c.req.header("x-real-ip") || "direct";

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
    if (triesByName.blocked(name) || triesByAddress.blocked(from)) {
      return c.json(refused("Too many attempts: wait 15 minutes.", "tooManyAttempts"), 429);
    }
    triesByName.count(name);
    triesByAddress.count(from);
    const user = await verifyCredentials(db, name, String(credentials.password ?? ""));
    if (!user) return c.json(refused("Wrong username or password.", "badCredentials"), 401);
    triesByName.reset(name);
    triesByAddress.takeBack(from);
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
    const key = String(me.id);
    if (triesByUser.blocked(key)) return c.json(refused("Too many attempts: wait 15 minutes.", "tooManyAttempts"), 429);
    triesByUser.count(key);
    if (!(await verifyCredentials(db, me.username, String(request.currentPassword ?? "")))) {
      return c.json(refused("Your current password is wrong.", "wrongPassword"), 400);
    }
    triesByUser.reset(key);
    const username = request.username !== undefined ? checkUsername(request.username) : null;
    const password = request.newPassword ? checkPassword(request.newPassword) : null;
    if (username && username !== me.username) renameUser(db, me.id, username);
    if (password) {
      await setPassword(db, me.id, password);
      deleteSessions(db, me.id, c.get("token"));
    }
    return c.json({ user: toDto(findUser(db, me.id)!), setupRequired: false } satisfies MeDto);
  });
}
