import { COMMUNITY_DRAGON, DATA_DRAGON, type ApiErrorBody } from "@los/shared";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { compress } from "hono/compress";
import { getCookie } from "hono/cookie";
import { HTTPException } from "hono/http-exception";
import { secureHeaders } from "hono/secure-headers";
import { existsSync, statSync } from "node:fs";
import { resolve, sep } from "node:path";
import { sessionUser } from "../auth/users.ts";
import { UserError } from "../sync/engine.ts";
import { COOKIE, createContext, DEMO_USER, https, refused, startSession, type Deps, type Env } from "./context.ts";
import { accountRoutes } from "./routes/accounts.ts";
import { authRoutes } from "./routes/auth.ts";
import { followRequestRoutes } from "./routes/followRequests.ts";
import { statsRoutes } from "./routes/stats.ts";
import { statusRoutes } from "./routes/status.ts";
import { userRoutes } from "./routes/users.ts";

/** Reachable signed out: the healthcheck, signing in itself, and the one-time links. */
const PUBLIC = new Set(["/health", "/auth/me", "/auth/login", "/auth/setup", "/auth/logout"]);
const isPublic = (path: string) => PUBLIC.has(path) || /^\/auth\/invite\/[^/]+$/.test(path);

/** Far more than any request of the UI, and nothing that could fill the memory. */
const MAX_BODY = 256 * 1024;

/**
 * What the browser may do with our pages: run only our own scripts, load images only from us and Riot's art, and never
 * show the app inside another site, where a click could be steered onto a button of ours.
 */
const HEADERS = secureHeaders({
  contentSecurityPolicy: {
    defaultSrc: ["'self'"],
    imgSrc: ["'self'", "data:", DATA_DRAGON, COMMUNITY_DRAGON],
    objectSrc: ["'none'"],
    baseUri: ["'none'"],
    formAction: ["'self'"],
    frameAncestors: ["'self'"],
  },
  // The address of an invitation is a secret: other sites never get to see where a request came from.
  referrerPolicy: "same-origin",
  // Set below, only when the visitor came over https.
  strictTransportSecurity: false,
});

/** An address that does not decode ("/%") is no file of ours. */
function decoded(path: string) {
  try {
    return decodeURIComponent(path);
  } catch {
    return "/";
  }
}

export function createApp(deps: Deps) {
  const { db, demo, webDist } = deps;
  const app = new Hono<Env>();
  app.use("*", HEADERS);
  app.use("*", async (c, next) => {
    await next();
    // Six months, for this name only: the domain's other sites decide for themselves.
    if (https(c)) c.res.headers.set("Strict-Transport-Security", "max-age=15552000");
  });
  app.use("/api/*", compress());

  const api = new Hono<Env>();

  // A form on another site cannot post here with the visitor's cookie (SameSite=Lax), and a script cannot either:
  // any request that changes something must come from this origin. Browsers say so themselves in Sec-Fetch-Site (over
  // https); the Origin is checked too, for the others.
  api.use("*", async (c, next) => {
    const reads = ["GET", "HEAD", "OPTIONS"].includes(c.req.method);
    const site = c.req.header("sec-fetch-site");
    if (!reads && site && site !== "same-origin" && site !== "none") return c.json(refused("Requests from another site are refused.", "forbidden"), 403);
    const origin = c.req.header("origin");
    if (!reads && origin) {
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

  api.use("*", bodyLimit({ maxSize: MAX_BODY, onError: (c) => c.json({ error: "This request is too large." } satisfies ApiErrorBody, 413) }));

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

  const context = createContext(deps);
  authRoutes(api, context);
  userRoutes(api, context);
  followRequestRoutes(api, context);
  statusRoutes(api, context);
  accountRoutes(api, context);
  statsRoutes(api, context);

  app.route("/api", api);
  app.notFound((c) => (c.req.path.startsWith("/api/") ? c.json({ error: "Not found" }, 404) : serveWeb(c.req.path)));
  app.onError((error, c) => {
    if (error instanceof UserError) return c.json({ error: error.message, code: error.code, params: error.params } satisfies ApiErrorBody, 400);
    if (error instanceof HTTPException) return error.getResponse();
    // The details are for the log: they can say things about the server that no visitor needs.
    console.error(error);
    return c.json({ error: "Something went wrong on the server." }, 500);
  });

  /** The built UI: real files when they exist, index.html for every other path (client-side routing). */
  function serveWeb(path: string) {
    const root = resolve(webDist);
    const file = resolve(root, `.${decoded(path)}`);
    if (file.startsWith(root + sep) && existsSync(file) && statSync(file).isFile()) {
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
