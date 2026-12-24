import { PERMISSIONS, type ApiErrorBody, type Permission, type UserDto } from "@los/shared";
import { asc } from "drizzle-orm";
import type { Context, Next } from "hono";
import { setCookie } from "hono/cookie";
import { can, SESSION_DAYS, visiblePuuids } from "../auth/users.ts";
import type { Db } from "../db/client.ts";
import { accounts } from "../db/schema.ts";
import { demoLookup } from "../demo/live.ts";
import { Scout } from "../live/scout.ts";
import { RiotApiError, RiotAuthError, type RiotClient } from "../riot/client.ts";
import type { StaticData } from "../riot/ddragon.ts";
import type { SyncEngine } from "../sync/engine.ts";

// What the route files share: the app's parts, who is asking, and the guards in front of each route.

export interface Deps {
  db: Db;
  riot: RiotClient;
  engine: SyncEngine;
  staticData: StaticData;
  demo: boolean;
  pollIntervalSeconds: number;
  /** False when the admin comes from ADMIN_USERNAME / ADMIN_PASSWORD: then nobody may claim it from the browser. */
  setupAllowed?: boolean;
  /** The header a CDN puts the visitor's address in, when there is one in front (CLIENT_IP_HEADER). */
  clientIpHeader?: string;
  webDist: string;
}

export type Env = { Variables: { user: UserDto; token?: string } };

export const COOKIE = "los_session";
/** Demo data is generated: no sign-in, and everything that would change it is refused. */
export const DEMO_USER: UserDto = { id: 0, username: "demo", role: "admin", permissions: [...PERMISSIONS] };

export const refused = (error: string, code: ApiErrorBody["code"]): ApiErrorBody => ({ error, code });

/** Says why Riot did not answer; any other error goes on. */
export const riotFailed = (c: Context<Env>, error: unknown) => {
  if (error instanceof RiotAuthError) return c.json(refused(error.message, error.code), 502);
  if (error instanceof RiotApiError) return c.json({ ...refused(error.message, "riotError"), params: { message: error.message } }, 502);
  throw error;
};

/** What was sent, or {} when it is not a JSON object. */
export const body = async <T,>(c: Context<Env>) => {
  const json: unknown = await c.req.json().catch(() => null);
  return (json && typeof json === "object" ? json : {}) as Partial<T>;
};

export const admin = async (c: Context<Env>, next: Next) => {
  if (c.get("user").role !== "admin") return c.json(refused("Only the admin can do this.", "forbidden"), 403);
  await next();
};
/** What the admin lets members do; the admin passes them all. */
export const allowed = (permission: Permission) => async (c: Context<Env>, next: Next) => {
  if (!can(c.get("user"), permission)) return c.json(refused("The admin has not allowed you to do this.", "notAllowed"), 403);
  await next();
};

export const https = (c: Context<Env>) =>
  c.req.header("x-forwarded-proto")?.split(",")[0]?.trim() === "https" || new URL(c.req.url).protocol === "https:";
export const startSession = (c: Context<Env>, token: string) =>
  setCookie(c, COOKIE, token, { httpOnly: true, sameSite: "Lax", secure: https(c), path: "/", maxAge: SESSION_DAYS * 24 * 60 * 60 });

/** The helpers that need the app's parts, handed to each route file along with them. */
export function createContext(deps: Deps) {
  const { db, demo, riot } = deps;
  const scout = new Scout(db, demo ? demoLookup : riot);
  const listAccounts = () => db.select().from(accounts).orderBy(asc(accounts.addedAt)).all();
  const visible = (c: Context<Env>) => visiblePuuids(db, c.get("user"));
  const writable = async (c: Context<Env>, next: Next) => {
    if (demo) return c.json(refused("The demo cannot be changed.", "demoReadOnly"), 400);
    await next();
  };
  return { ...deps, scout, listAccounts, visible, writable };
}
export type AppContext = ReturnType<typeof createContext>;
