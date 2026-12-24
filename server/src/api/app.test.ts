import { describe, expect, spyOn, test } from "bun:test";
import { createFirstAdmin, createUser, verifyCredentials } from "../auth/users.ts";
import { openDb } from "../db/client.ts";
import { accounts, invites } from "../db/schema.ts";
import { storeMatch } from "../ingest/store.ts";
import { RiotClient } from "../riot/client.ts";
import { StaticData } from "../riot/ddragon.ts";
import { SyncEngine, toLiveGame } from "../sync/engine.ts";
import { match, participant } from "../test/fixtures.ts";
import { createApp } from "./app.ts";

function setup({ setupAllowed = true, demo = false, clientIpHeader = "" } = {}) {
  const db = openDb(":memory:");
  const riot = new RiotClient("");
  const engine = new SyncEngine(db, riot, { pollIntervalSeconds: 60, backfill: false, backfillTimelines: false });
  const staticData = new StaticData(`${import.meta.dir}/../../../data`);
  const app = createApp({ db, riot, engine, staticData, demo, pollIntervalSeconds: 60, setupAllowed, clientIpHeader, webDist: "/nonexistent" });
  return { db, app, engine };
}

/** Two tracked accounts, each with a game of its own: "puuid-1" plays EUW1_1, "other-1" plays EUW1_2. */
function withAccounts(db: ReturnType<typeof setup>["db"]) {
  for (const [i, puuid] of ["puuid-1", "other-1"].entries()) {
    db.insert(accounts).values({ puuid, gameName: `Account${i}`, tagLine: "EUW", platform: "euw1", color: `s${i + 1}`, addedAt: i }).run();
  }
  const first = match({ gameStartTimestamp: 1_000 });
  const second = match({ gameStartTimestamp: 2_000 }, Array.from({ length: 10 }, (_, i) => participant(i + 1, { puuid: `other-${i + 1}` })));
  second.metadata.matchId = "EUW1_2";
  storeMatch(db, first);
  storeMatch(db, second);
}

const post = (body: unknown, cookie?: string, method = "POST") => ({
  method,
  body: JSON.stringify(body),
  headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) },
});

async function signIn(app: ReturnType<typeof setup>["app"], username: string, password: string) {
  const response = await app.request("/api/auth/login", post({ username, password }));
  return { response, cookie: response.headers.get("set-cookie")?.split(";")[0] ?? "" };
}

/** The admin makes an invitation; returns its token. */
async function invite(app: ReturnType<typeof setup>["app"], admin: string, puuids: string[]) {
  const response = await app.request("/api/invites", post({ puuids }, admin));
  expect(response.status).toBe(201);
  return ((await response.json()) as { token: string }).token;
}

async function accept(app: ReturnType<typeof setup>["app"], token: string, body: { username?: string; password: string }) {
  const response = await app.request(`/api/auth/invite/${token}`, post(body));
  return { response, cookie: response.headers.get("set-cookie")?.split(";")[0] ?? "" };
}

describe("first start", () => {
  test("the first visitor creates the admin, once", async () => {
    const { app } = setup();
    expect(await (await app.request("/api/auth/me")).json()).toEqual({ user: null, setupRequired: true });
    const created = await app.request("/api/auth/setup", post({ username: "Nico", password: "correct horse" }));
    expect(created.status).toBe(201);
    expect(await created.json()).toMatchObject({ user: { username: "nico", role: "admin" } });
    const cookie = created.headers.get("set-cookie")!;
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");

    const again = await app.request("/api/auth/setup", post({ username: "intruder", password: "another one" }));
    expect(again.status).toBe(400);
    expect(await again.json()).toMatchObject({ code: "setupDone" });
    expect(await (await app.request("/api/auth/me")).json()).toEqual({ user: null, setupRequired: false });
  });

  test("with the admin from the environment, nobody can claim it from the browser", async () => {
    const { app } = setup({ setupAllowed: false });
    expect(await (await app.request("/api/auth/me")).json()).toEqual({ user: null, setupRequired: false });
    expect((await app.request("/api/auth/setup", post({ username: "intruder", password: "another one" }))).status).toBe(400);
  });

  test("two sign-ups at the same time make one admin", async () => {
    const { db } = setup();
    const results = await Promise.allSettled([
      createFirstAdmin(db, { username: "first", password: "password1" }),
      createFirstAdmin(db, { username: "second", password: "password2" }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  });
});

describe("signing in", () => {
  test("everything but the healthcheck and sign-in needs a session", async () => {
    const { app } = setup();
    expect((await app.request("/api/health")).status).toBe(200);
    for (const path of ["/api/accounts", "/api/games", "/api/matches", "/api/status", "/api/static", "/api/users", "/api/live"]) {
      const response = await app.request(path);
      expect(response.status).toBe(401);
      expect(await response.json()).toMatchObject({ code: "unauthenticated" });
    }
  });

  test("a session cookie opens the API until signing out", async () => {
    const { db, app } = setup();
    await createFirstAdmin(db, { username: "nico", password: "correct horse" });
    const { response, cookie } = await signIn(app, "NICO", "correct horse");
    expect(response.status).toBe(200);
    expect((await app.request("/api/accounts", { headers: { Cookie: cookie } })).status).toBe(200);
    expect(await (await app.request("/api/auth/me", { headers: { Cookie: cookie } })).json()).toMatchObject({ user: { username: "nico" } });

    await app.request("/api/auth/logout", post({}, cookie));
    expect((await app.request("/api/accounts", { headers: { Cookie: cookie } })).status).toBe(401);
  });

  test("a wrong password says so, then too many attempts lock the username for a while", async () => {
    const { db, app } = setup();
    await createFirstAdmin(db, { username: "nico", password: "correct horse" });
    const wrong = await signIn(app, "nico", "nope nope");
    expect(wrong.response.status).toBe(401);
    expect(await wrong.response.json()).toMatchObject({ code: "badCredentials" });
    expect((await signIn(app, "nobody", "nope nope")).response.status).toBe(401);
    for (let i = 0; i < 9; i++) await signIn(app, "nico", "nope nope");
    const locked = await signIn(app, "nico", "correct horse");
    expect(locked.response.status).toBe(429);
    expect(await locked.response.json()).toMatchObject({ code: "tooManyAttempts" });
  });

  test("tries sent all at once count as much as one after the other", async () => {
    const { db, app } = setup();
    await createFirstAdmin(db, { username: "nico", password: "correct horse" });
    const guesses = Array.from({ length: 30 }, (_, i) => (i === 29 ? "correct horse" : `guess number ${i}`));
    const statuses = (await Promise.all(guesses.map((guess) => signIn(app, "nico", guess)))).map((r) => r.response.status);
    expect(statuses.filter((s) => s === 401).length).toBe(10);
    expect(statuses.filter((s) => s === 429).length).toBe(20);
  });

  test("a right password does not count as a try, for the name nor the address", async () => {
    const { db, app } = setup();
    await createFirstAdmin(db, { username: "nico", password: "correct horse" });
    for (let i = 0; i < 31; i++) expect((await signIn(app, "nico", "correct horse")).response.status).toBe(200);
  });

  test("an address is blocked after 30 wrong tries, whatever the visitor claims theirs is", async () => {
    const { app } = setup();
    const from = (i: number, headers: Record<string, string>) => {
      const request = post({ username: `name${i}`, password: "nope nope" });
      return app.request("/api/auth/login", { ...request, headers: { ...request.headers, ...headers } });
    };
    // The proxy adds what it saw at the end; the first part came with the request.
    for (let i = 0; i < 30; i++) expect((await from(i, { "X-Forwarded-For": `10.0.0.${i}, 203.0.113.7` })).status).toBe(401);
    expect((await from(30, { "X-Forwarded-For": "10.0.0.99, 203.0.113.7" })).status).toBe(429);
    expect((await from(31, { "X-Forwarded-For": "203.0.113.8" })).status).toBe(401);
  });

  test("behind a CDN, the address comes from the header it is configured with", async () => {
    const { app } = setup({ clientIpHeader: "cf-connecting-ip" });
    const from = (i: number, visitor: string) => {
      const request = post({ username: `name${i}`, password: "nope nope" });
      return app.request("/api/auth/login", { ...request, headers: { ...request.headers, "X-Forwarded-For": "198.51.100.1", "CF-Connecting-IP": visitor } });
    };
    for (let i = 0; i < 30; i++) expect((await from(i, "203.0.113.7")).status).toBe(401);
    expect((await from(30, "203.0.113.7")).status).toBe(429);
    // Someone else through the same CDN server.
    expect((await from(31, "203.0.113.8")).status).toBe(401);
  });

  test("takes as long for a username that exists as for one that does not", async () => {
    const { db } = setup();
    await createFirstAdmin(db, { username: "nico", password: "correct horse" });
    const verify = spyOn(Bun.password, "verify");
    try {
      for (const name of ["nico", "nobody"]) {
        for (const password of ["wrong one", "", "x".repeat(300)]) {
          verify.mockClear();
          expect(await verifyCredentials(db, name, password)).toBeNull();
          expect(verify).toHaveBeenCalledTimes(1);
        }
      }
    } finally {
      verify.mockRestore();
    }
  });

  test("refuses changes posted from another site", async () => {
    const { db, app } = setup();
    await createFirstAdmin(db, { username: "nico", password: "correct horse" });
    const { cookie } = await signIn(app, "nico", "correct horse");
    const request = post({ puuids: [] }, cookie);
    const response = await app.request("http://stats.example.com/api/invites", { ...request, headers: { ...request.headers, Origin: "https://evil.example" } });
    expect(response.status).toBe(403);
    const same = await app.request("http://stats.example.com/api/invites", { ...request, headers: { ...request.headers, Origin: "http://stats.example.com" } });
    expect(same.status).toBe(201);
    // What the browser itself says counts, even without an Origin or with made-up proxy headers.
    for (const headers of [{ "Sec-Fetch-Site": "cross-site" }, { "Sec-Fetch-Site": "same-site" }, { "Sec-Fetch-Site": "cross-site", Origin: "https://evil.example", "X-Forwarded-Host": "evil.example" }]) {
      expect((await app.request("http://stats.example.com/api/invites", { ...request, headers: { ...request.headers, ...headers } as Record<string, string> })).status).toBe(403);
    }
  });
});

describe("every answer", () => {
  test("tells the browser to run only our scripts and never to show the app in another site", async () => {
    const { app } = setup();
    for (const path of ["/", "/api/health", "/api/accounts", "/api/nothing"]) {
      const { headers } = await app.request(path);
      expect(headers.get("content-security-policy")).toContain("default-src 'self'");
      expect(headers.get("content-security-policy")).toContain("frame-ancestors 'self'");
      expect(headers.get("x-frame-options")).toBe("SAMEORIGIN");
      expect(headers.get("x-content-type-options")).toBe("nosniff");
      expect(headers.get("referrer-policy")).toBe("same-origin");
      expect(headers.get("strict-transport-security")).toBeNull();
    }
    const secure = await app.request("/", { headers: { "X-Forwarded-Proto": "https" } });
    expect(secure.headers.get("strict-transport-security")).toBe("max-age=15552000");
  });

  test("refuses a body no page would send", async () => {
    const { app } = setup();
    expect((await app.request("/api/auth/login", post({ username: "n".repeat(300_000), password: "x" }))).status).toBe(413);
  });

  test("odd input is refused or ignored, and never says how the server works", async () => {
    const { db, app } = setup();
    withAccounts(db);
    await createFirstAdmin(db, { username: "nico", password: "correct horse" });
    const { cookie } = await signIn(app, "nico", "correct horse");
    for (const query of ["limit=abc", "limit=1.5", "limit=-3", "offset=1e400", "offset=x", "queue=constructor", "from=x"]) {
      expect((await app.request(`/api/matches?${query}`, { headers: { Cookie: cookie } })).status).toBe(200);
    }
    for (const json of ["null", "3", "[]", "{bad"]) {
      expect((await app.request("/api/auth/login", { method: "POST", body: json })).status).toBe(401);
    }
    // No page is built in the tests, so what matters is that these do not crash.
    for (const path of ["/%", "/%ff", "/assets", "/..%2f.env", "/a%00b"]) expect((await app.request(path)).status).toBe(404);

    const log = spyOn(console, "error").mockImplementation(() => {});
    db.$client.exec("DROP TABLE mastery");
    const broken = await app.request("/api/mastery", { headers: { Cookie: cookie } });
    log.mockRestore();
    expect(broken.status).toBe(500);
    expect(await broken.text()).not.toContain("mastery");
  });
});

async function adminAndMember() {
  const { db, app, engine } = setup();
  withAccounts(db);
  await createFirstAdmin(db, { username: "nico", password: "correct horse" });
  const admin = (await signIn(app, "nico", "correct horse")).cookie;
  const token = await invite(app, admin, ["puuid-1"]);
  const joined = await accept(app, token, { username: "Friend", password: "friend pass" });
  expect(joined.response.status).toBe(201);
  const { user } = (await joined.response.json()) as { user: { id: number; username: string; role: string } };
  expect(user).toMatchObject({ username: "friend", role: "member" });
  return { db, app, engine, admin, member: joined.cookie, id: user.id };
}

describe("members", () => {
  test("scout only the live games of accounts shared with them", async () => {
    const { app, engine, admin, member } = await adminAndMember();
    const game = (puuid: string) =>
      toLiveGame(puuid, {
        gameId: 1,
        gameMode: "CLASSIC",
        gameStartTime: 0,
        gameLength: 0,
        participants: [{ puuid, championId: 1, teamId: 100 }, { puuid: "puuid-2", championId: 2, teamId: 200 }],
        bannedChampions: [],
      });
    engine.live.set("puuid-1", game("puuid-1"));
    engine.live.set("other-1", game("other-1"));
    const scout = (puuid: string, cookie: string) => app.request(`/api/live/${puuid}/scout`, { headers: { Cookie: cookie } });

    const mine = await scout("puuid-1", member);
    expect(mine.status).toBe(200);
    const body = (await mine.json()) as { players: { puuid: string; ranks: unknown; together: { games: number } }[] };
    // No Riot key here: the ranks are unknown, the local history still shows.
    expect(body.players.map((p) => [p.puuid, p.ranks])).toEqual([["puuid-1", null], ["puuid-2", null]]);
    // puuid-2 was in puuid-1's team in EUW1_1.
    expect(body.players[1].together.games).toBe(1);

    expect((await scout("other-1", member)).status).toBe(404);
    expect((await scout("other-1", admin)).status).toBe(200);
    engine.live.delete("puuid-1");
    expect(await (await scout("puuid-1", member)).json()).toMatchObject({ code: "notInGame" });
  });

  test("today's ranks are only asked for about the games a member may see", async () => {
    const { app, admin, member } = await adminAndMember();
    const ranks = (matchId: string, cookie: string) => app.request(`/api/matches/${matchId}/ranks`, { headers: { Cookie: cookie } });
    // No Riot key here: getting as far as Riot means the game was found.
    const mine = await ranks("EUW1_1", member);
    expect(mine.status).toBe(502);
    expect(await mine.json()).toMatchObject({ code: "keyMissing" });
    expect((await ranks("EUW1_2", member)).status).toBe(404);
    expect((await ranks("EUW1_2", admin)).status).toBe(502);
    expect((await ranks("EUW1_999", admin)).status).toBe(404);
    expect((await ranks("nowhere", admin)).status).toBe(404);
  });

  test("see only the accounts shared with them, everywhere", async () => {
    const { app, admin, member } = await adminAndMember();
    const get = async (path: string, cookie: string) => (await app.request(path, { headers: { Cookie: cookie } })).json();

    expect(((await get("/api/accounts", admin)) as { puuid: string }[]).map((a) => a.puuid)).toEqual(["puuid-1", "other-1"]);
    expect(((await get("/api/accounts", member)) as { puuid: string }[]).map((a) => a.puuid)).toEqual(["puuid-1"]);
    expect(((await get("/api/games", member)) as { puuid: string }[]).map((g) => g.puuid)).toEqual(["puuid-1"]);
    // Asking for an account that is not shared gives nothing, not that account.
    expect(await get("/api/games?accounts=other-1", member)).toEqual([]);
    expect(((await get("/api/matches", member)) as { total: number }).total).toBe(1);
    expect((await app.request("/api/matches/EUW1_2", { headers: { Cookie: member } })).status).toBe(404);
    expect((await app.request("/api/matches/EUW1_1", { headers: { Cookie: member } })).status).toBe(200);
    expect((await app.request("/api/matches/EUW1_2", { headers: { Cookie: admin } })).status).toBe(200);
    expect((await app.request("/api/matches/EUW1_2/performance", { headers: { Cookie: member } })).status).toBe(404);
    expect((await app.request("/api/matches/EUW1_1/performance", { headers: { Cookie: member } })).status).toBe(200);
    expect((await app.request("/api/performance/1")).status).toBe(401);
  });

  test("cannot add or remove accounts, nor manage users, nor read the server's errors", async () => {
    const { app, member, id } = await adminAndMember();
    expect(await (await app.request("/api/status", { headers: { Cookie: member } })).json()).toMatchObject({ lastError: null, rateLimits: [] });
    const add = await app.request("/api/accounts", post({ riotId: "Name#EUW", platform: "euw1" }, member));
    expect(add.status).toBe(403);
    expect(await add.json()).toMatchObject({ code: "notAllowed" });
    expect((await app.request("/api/accounts/puuid-1", { method: "DELETE", headers: { Cookie: member } })).status).toBe(403);
    expect((await app.request("/api/users", { headers: { Cookie: member } })).status).toBe(403);
    expect((await app.request(`/api/users/${id}`, post({ puuids: ["other-1"] }, member, "PATCH"))).status).toBe(403);
    expect((await app.request("/api/invites", post({ puuids: ["other-1"] }, member))).status).toBe(403);
    expect((await app.request(`/api/users/${id}/reset-link`, post({}, member))).status).toBe(403);
  });

  test("the admin changes what a member sees", async () => {
    const { app, admin, member, id } = await adminAndMember();
    expect((await app.request(`/api/users/${id}`, post({ puuids: ["other-1"] }, admin, "PATCH"))).status).toBe(204);
    const list = (await (await app.request("/api/accounts", { headers: { Cookie: member } })).json()) as { puuid: string }[];
    expect(list.map((a) => a.puuid)).toEqual(["other-1"]);
  });

  test("a reset link sets a new password and signs the member out everywhere", async () => {
    const { app, admin, member, id } = await adminAndMember();
    const link = await app.request(`/api/users/${id}/reset-link`, post({}, admin));
    const { token } = (await link.json()) as { token: string };
    expect(await (await app.request(`/api/auth/invite/${token}`)).json()).toMatchObject({ kind: "reset", username: "friend" });
    const reset = await accept(app, token, { password: "new friend pass" });
    expect(reset.response.status).toBe(201);
    expect((await app.request("/api/accounts", { headers: { Cookie: member } })).status).toBe(401);
    expect((await app.request("/api/accounts", { headers: { Cookie: reset.cookie } })).status).toBe(200);
    expect((await signIn(app, "friend", "friend pass")).response.status).toBe(401);
  });

  test("changing their password cancels a reset link still waiting", async () => {
    const { app, admin, member, id } = await adminAndMember();
    const { token } = (await (await app.request(`/api/users/${id}/reset-link`, post({}, admin))).json()) as { token: string };
    expect((await app.request("/api/auth/account", post({ currentPassword: "friend pass", newPassword: "whatever123" }, member, "PATCH"))).status).toBe(200);
    expect((await app.request(`/api/auth/invite/${token}`)).status).toBe(404);
    expect((await accept(app, token, { password: "taken over" })).response.status).toBe(400);
    expect((await signIn(app, "friend", "whatever123")).response.status).toBe(200);
  });

  test("nobody signed out can block a member's own password change", async () => {
    const { app, member, id } = await adminAndMember();
    for (let i = 0; i < 12; i++) for (const name of [`account:${id}`, String(id)]) await signIn(app, name, "nope nope");
    expect((await app.request("/api/auth/account", post({ currentPassword: "friend pass", newPassword: "whatever123" }, member, "PATCH"))).status).toBe(200);
  });

  test("removing a tracked account removes it from every member", async () => {
    const { app, admin, member } = await adminAndMember();
    expect((await app.request("/api/accounts/puuid-1", { method: "DELETE", headers: { Cookie: admin } })).status).toBe(204);
    expect(await (await app.request("/api/accounts", { headers: { Cookie: member } })).json()).toEqual([]);
    const users = (await (await app.request("/api/users", { headers: { Cookie: admin } })).json()) as { username: string; puuids: string[] }[];
    expect(users.find((u) => u.username === "friend")?.puuids).toEqual([]);
  });

  test("change their own password with the current one; the admin cannot delete itself", async () => {
    const { app, admin, member } = await adminAndMember();
    const wrong = await app.request("/api/auth/account", post({ currentPassword: "nope nope", newPassword: "whatever123" }, member, "PATCH"));
    expect(await wrong.json()).toMatchObject({ code: "wrongPassword" });
    const changed = await app.request("/api/auth/account", post({ currentPassword: "friend pass", username: "buddy", newPassword: "whatever123" }, member, "PATCH"));
    expect(await changed.json()).toMatchObject({ user: { username: "buddy", role: "member" } });
    expect((await signIn(app, "buddy", "whatever123")).response.status).toBe(200);

    const users = (await (await app.request("/api/users", { headers: { Cookie: admin } })).json()) as { id: number; role: string }[];
    const self = users.find((u) => u.role === "admin")!;
    expect(await (await app.request(`/api/users/${self.id}`, { method: "DELETE", headers: { Cookie: admin } })).json()).toMatchObject({ code: "cannotDeleteSelf" });
    // Without the current password, a session alone cannot change the admin's password.
    expect((await app.request(`/api/users/${self.id}/reset-link`, post({}, admin))).status).toBe(403);
  });

  test("usernames and passwords are checked", async () => {
    const { db } = setup();
    await expect(createUser(db, { username: "a b", password: "long enough", role: "member" })).rejects.toMatchObject({ code: "invalidUsername" });
    await expect(createUser(db, { username: "ok", password: "short", role: "member" })).rejects.toMatchObject({ code: "weakPassword" });
    await createUser(db, { username: "ok", password: "long enough", role: "member" });
    await expect(createUser(db, { username: "OK", password: "long enough", role: "member" })).rejects.toMatchObject({ code: "usernameTaken" });
  });
});

describe("account colors and notes", () => {
  const patch = (app: ReturnType<typeof setup>["app"], puuid: string, body: unknown, cookie: string) => app.request(`/api/accounts/${puuid}`, post(body, cookie, "PATCH"));
  const list = async (app: ReturnType<typeof setup>["app"], cookie: string) =>
    (await (await app.request("/api/accounts", { headers: { Cookie: cookie } })).json()) as { puuid: string; color: string; colorLocked: boolean; note?: string }[];

  test("a member recolors an account shared with them, until the admin locks it; everyone sees the same color", async () => {
    const { app, admin, member } = await adminAndMember();
    expect((await patch(app, "puuid-1", { color: "#FF8800" }, member)).status).toBe(204);
    expect((await list(app, admin)).find((a) => a.puuid === "puuid-1")?.color).toBe("#ff8800");
    // Not shared with them: as if it did not exist.
    expect((await patch(app, "other-1", { color: "s4" }, member)).status).toBe(404);
    expect(await (await patch(app, "puuid-1", { color: "red" }, member)).json()).toMatchObject({ code: "invalidColor" });

    expect((await patch(app, "puuid-1", { colorLocked: true }, member)).status).toBe(403);
    expect((await patch(app, "puuid-1", { colorLocked: true }, admin)).status).toBe(204);
    expect(await (await patch(app, "puuid-1", { color: "s5" }, member)).json()).toMatchObject({ code: "colorLocked" });
    expect((await patch(app, "puuid-1", { color: "s5" }, admin)).status).toBe(204);
    expect((await list(app, member))[0]).toMatchObject({ color: "s5", colorLocked: true });
  });

  test("the note is the admin's alone", async () => {
    const { app, admin, member } = await adminAndMember();
    expect((await patch(app, "puuid-1", { note: "Plays mid on weekends" }, member)).status).toBe(403);
    expect((await patch(app, "puuid-1", { note: "Plays mid on weekends" }, admin)).status).toBe(204);
    expect((await list(app, admin))[0].note).toBe("Plays mid on weekends");
    expect((await list(app, member))[0]).not.toHaveProperty("note");
  });
});

describe("follow requests", () => {
  const ask = (app: ReturnType<typeof setup>["app"], cookie: string, riotId = "Someone#EUW") => app.request("/api/follow-requests", post({ riotId, platform: "euw1", message: "my duo" }, cookie));
  const requests = async (app: ReturnType<typeof setup>["app"], cookie: string) =>
    (await (await app.request("/api/follow-requests", { headers: { Cookie: cookie } })).json()) as { id: number; riotId: string; status: string; username: string; message: string }[];

  test("a member asks, the admin approves: the account is shared with them", async () => {
    const { app, engine, admin, member } = await adminAndMember();
    const asked = await ask(app, member);
    expect(asked.status).toBe(201);
    const { id } = (await asked.json()) as { id: number };
    expect(await requests(app, admin)).toEqual([expect.objectContaining({ id, riotId: "Someone#EUW", status: "pending", username: "friend", message: "my duo" })]);
    expect(await (await app.request("/api/status", { headers: { Cookie: admin } })).json()).toMatchObject({ followRequests: 1 });
    expect((await app.request(`/api/follow-requests/${id}/approve`, post({}, member))).status).toBe(403);

    // No Riot key in tests: the account asked for turns out to be one already tracked.
    engine.addAccount = async () => "other-1";
    expect((await app.request(`/api/follow-requests/${id}/approve`, post({}, admin))).status).toBe(200);
    const seen = (await (await app.request("/api/accounts", { headers: { Cookie: member } })).json()) as { puuid: string }[];
    expect(seen.map((a) => a.puuid)).toEqual(["puuid-1", "other-1"]);
    expect((await requests(app, member))[0].status).toBe("approved");
    expect(await (await app.request(`/api/follow-requests/${id}/decline`, post({}, admin))).json()).toMatchObject({ code: "requestDecided" });
  });

  test("a member sees and withdraws only their own; the admin can decline", async () => {
    const { app, admin, member } = await adminAndMember();
    const { id } = (await (await ask(app, member)).json()) as { id: number };
    const other = await accept(app, await invite(app, admin, []), { username: "Other", password: "other pass" });
    expect(await requests(app, other.cookie)).toEqual([]);
    expect((await app.request(`/api/follow-requests/${id}`, { method: "DELETE", headers: { Cookie: other.cookie } })).status).toBe(404);

    expect((await app.request(`/api/follow-requests/${id}/decline`, post({}, admin))).status).toBe(204);
    expect((await requests(app, member))[0].status).toBe("declined");
    expect(await (await app.request("/api/status", { headers: { Cookie: admin } })).json()).toMatchObject({ followRequests: 0 });
    expect((await app.request(`/api/follow-requests/${id}`, { method: "DELETE", headers: { Cookie: member } })).status).toBe(204);
    expect(await requests(app, member)).toEqual([]);
  });

  test("need a full Riot ID, and a member can have five waiting at once", async () => {
    const { app, admin, member } = await adminAndMember();
    for (const id of ["NoTag", `${"A".repeat(5_000)}#EUW`]) expect(await (await ask(app, member, id)).json()).toMatchObject({ code: "invalidRiotId" });
    for (let i = 0; i < 5; i++) expect((await ask(app, member, `Player${i}#EUW`)).status).toBe(201);
    expect(await (await ask(app, member, "Player5#EUW")).json()).toMatchObject({ code: "tooManyRequests" });
    // The admin adds accounts directly.
    expect((await ask(app, admin)).status).toBe(403);
  });
});

describe("permissions", () => {
  const me = async (app: ReturnType<typeof setup>["app"], cookie: string) =>
    ((await (await app.request("/api/auth/me", { headers: { Cookie: cookie } })).json()) as { user: { permissions: string[] } }).user.permissions;
  const allow = (app: ReturnType<typeof setup>["app"], admin: string, id: number, permissions: Record<string, unknown>) =>
    app.request(`/api/users/${id}`, post({ permissions }, admin, "PATCH"));

  test("members start with the defaults; the admin changes them, and they apply at once", async () => {
    const { app, engine, admin, member, id } = await adminAndMember();
    expect(await me(app, member)).toEqual(["requestFollow", "changeColor", "sync", "liveScout"]);
    expect(await me(app, admin)).toEqual(["requestFollow", "addAccounts", "invite", "changeColor", "sync", "liveScout"]);
    const users = (await (await app.request("/api/users", { headers: { Cookie: admin } })).json()) as { id: number; permissions: string[] }[];
    expect(users.find((u) => u.id === id)?.permissions).toEqual(["requestFollow", "changeColor", "sync", "liveScout"]);

    // Only the permissions given change; unknown names and non-booleans are ignored.
    expect((await allow(app, admin, id, { changeColor: false, sync: false, root: true, liveScout: "no" })).status).toBe(204);
    expect(await me(app, member)).toEqual(["requestFollow", "liveScout"]);
    expect((await allow(app, admin, id, { requestFollow: false, liveScout: false })).status).toBe(204);
    expect(await me(app, member)).toEqual([]);

    const refused = async (response: Response) => {
      expect(response.status).toBe(403);
      expect(await response.json()).toMatchObject({ code: "notAllowed" });
    };
    await refused(await app.request("/api/accounts/puuid-1", post({ color: "s4" }, member, "PATCH")));
    await refused(await app.request("/api/sync", post({}, member)));
    await refused(await app.request("/api/follow-requests", post({ riotId: "Someone#EUW", platform: "euw1" }, member)));
    engine.live.set("puuid-1", toLiveGame("puuid-1", { gameId: 1, gameMode: "CLASSIC", gameStartTime: 0, gameLength: 0, participants: [{ puuid: "puuid-1", championId: 1, teamId: 100 }], bannedChampions: [] }));
    await refused(await app.request("/api/live/puuid-1/scout", { headers: { Cookie: member } }));
    await refused(await app.request("/api/matches/EUW1_1/ranks", { headers: { Cookie: member } }));
    // Reading is never taken away.
    expect((await app.request("/api/games", { headers: { Cookie: member } })).status).toBe(200);

    // The admin keeps everything.
    const adminId = users.find((u) => u.id !== id)!.id;
    expect((await allow(app, admin, adminId, { sync: false })).status).toBe(204);
    expect((await app.request("/api/sync", post({}, admin))).status).toBe(202);
  });

  test("a member allowed to add players adds one without asking, and it is shared with them", async () => {
    const { app, engine, admin, member, id } = await adminAndMember();
    expect((await allow(app, admin, id, { addAccounts: true })).status).toBe(204);
    let reuse: boolean | undefined;
    // No Riot key in tests: the player turns out to be an account already followed, which is then shared.
    engine.addAccount = async (_riotId, _platform, options) => {
      reuse = options?.reuse;
      return "other-1";
    };
    expect((await app.request("/api/accounts", post({ riotId: "Other#EUW", platform: "euw1" }, member))).status).toBe(201);
    expect(reuse).toBe(true);
    const seen = (await (await app.request("/api/accounts", { headers: { Cookie: member } })).json()) as { puuid: string }[];
    expect(seen.map((a) => a.puuid)).toEqual(["puuid-1", "other-1"]);
  });

  test("a member allowed to invite shares only what they see, and manages only their own links", async () => {
    const { app, admin, member, id } = await adminAndMember();
    expect((await app.request("/api/invites", post({ puuids: [] }, member))).status).toBe(403);
    expect((await allow(app, admin, id, { invite: true })).status).toBe(204);

    const made = await app.request("/api/invites", post({ puuids: ["puuid-1", "other-1"] }, member));
    expect(made.status).toBe(201);
    const { invite: link, token } = (await made.json()) as { invite: { id: number; puuids: string[]; invitedBy: string }; token: string };
    expect(link).toMatchObject({ puuids: ["puuid-1"], invitedBy: "friend" });

    await invite(app, admin, ["other-1"]);
    const theirs = (await (await app.request("/api/invites", { headers: { Cookie: member } })).json()) as { id: number }[];
    expect(theirs.map((i) => i.id)).toEqual([link.id]);
    const all = (await (await app.request("/api/invites", { headers: { Cookie: admin } })).json()) as { id: number; invitedBy: string }[];
    expect(all.map((i) => i.invitedBy)).toEqual(["friend", "nico"]);
    // The admin's link is not theirs to revoke.
    const adminLink = all.at(-1)!;
    await app.request(`/api/invites/${adminLink.id}`, { method: "DELETE", headers: { Cookie: member } });
    expect(((await (await app.request("/api/invites", { headers: { Cookie: admin } })).json()) as unknown[]).length).toBe(2);

    const joined = await accept(app, token, { username: "Third", password: "third pass" });
    expect(joined.response.status).toBe(201);
    const seen = (await (await app.request("/api/accounts", { headers: { Cookie: joined.cookie } })).json()) as { puuid: string }[];
    expect(seen.map((a) => a.puuid)).toEqual(["puuid-1"]);
    expect(await me(app, joined.cookie)).toEqual(["requestFollow", "changeColor", "sync", "liveScout"]);

    // An account taken from them is gone from the links they made with it.
    const { token: older } = (await (await app.request("/api/invites", post({ puuids: ["puuid-1"] }, member))).json()) as { token: string };
    expect((await app.request(`/api/users/${id}`, post({ puuids: ["other-1"] }, admin, "PATCH"))).status).toBe(204);
    const listed = (await (await app.request("/api/invites", { headers: { Cookie: member } })).json()) as { puuids: string[] }[];
    expect(listed.at(-1)?.puuids).toEqual([]);
    const late = await accept(app, older, { username: "Fourth", password: "fourth pass" });
    expect(late.response.status).toBe(201);
    expect(await (await app.request("/api/accounts", { headers: { Cookie: late.cookie } })).json()).toEqual([]);

    // No longer allowed to invite: their unused links stop working.
    const later = ((await (await app.request("/api/invites", post({ puuids: [] }, member))).json()) as { token: string }).token;
    expect((await allow(app, admin, id, { invite: false })).status).toBe(204);
    expect((await app.request(`/api/auth/invite/${later}`)).status).toBe(404);
  });
});

describe("invitation links", () => {
  async function asAdmin() {
    const { db, app } = setup();
    withAccounts(db);
    await createFirstAdmin(db, { username: "nico", password: "correct horse" });
    return { db, app, admin: (await signIn(app, "nico", "correct horse")).cookie };
  }

  test("work once", async () => {
    const { app, admin } = await asAdmin();
    const token = await invite(app, admin, ["puuid-1"]);
    expect(await (await app.request(`/api/auth/invite/${token}`)).json()).toMatchObject({ kind: "invite", username: null });
    expect((await accept(app, token, { username: "first", password: "password1" })).response.status).toBe(201);
    const again = await accept(app, token, { username: "second", password: "password2" });
    expect(again.response.status).toBe(400);
    expect(await again.response.json()).toMatchObject({ code: "inviteInvalid" });
    expect((await app.request(`/api/auth/invite/${token}`)).status).toBe(404);
  });

  test("used twice at the same time, make one account", async () => {
    const { app, admin } = await asAdmin();
    const token = await invite(app, admin, []);
    const results = await Promise.all([accept(app, token, { username: "one", password: "password1" }), accept(app, token, { username: "two", password: "password2" })]);
    expect(results.map((r) => r.response.status).sort()).toEqual([201, 400]);
  });

  test("a taken username keeps the link usable", async () => {
    const { app, admin } = await asAdmin();
    const token = await invite(app, admin, []);
    expect(await (await accept(app, token, { username: "nico", password: "password1" })).response.json()).toMatchObject({ code: "usernameTaken" });
    expect((await accept(app, token, { username: "other", password: "password1" })).response.status).toBe(201);
  });

  test("expire, and can be revoked", async () => {
    const { db, app, admin } = await asAdmin();
    const expired = await invite(app, admin, []);
    db.update(invites).set({ expiresAt: Date.now() - 1 }).run();
    expect((await app.request(`/api/auth/invite/${expired}`)).status).toBe(404);
    expect((await accept(app, expired, { username: "late", password: "password1" })).response.status).toBe(400);

    const revoked = await invite(app, admin, []);
    const [pending] = (await (await app.request("/api/invites", { headers: { Cookie: admin } })).json()) as { id: number }[];
    expect((await app.request(`/api/invites/${pending.id}`, { method: "DELETE", headers: { Cookie: admin } })).status).toBe(204);
    expect((await app.request(`/api/auth/invite/${revoked}`)).status).toBe(404);
  });
});

describe("demo", () => {
  test("needs no sign-in and cannot be changed", async () => {
    const { app } = setup({ demo: true });
    expect(await (await app.request("/api/auth/me")).json()).toMatchObject({ user: { role: "admin" } });
    expect((await app.request("/api/accounts")).status).toBe(200);
    expect(await (await app.request("/api/invites", post({ puuids: [] }))).json()).toMatchObject({ code: "demoReadOnly" });
  });
});

describe("errors people see", () => {
  async function asAdmin() {
    const { db, app } = setup();
    await createFirstAdmin(db, { username: "nico", password: "correct horse" });
    return { app, cookie: (await signIn(app, "nico", "correct horse")).cookie };
  }

  test("come with a code the UI can translate", async () => {
    const { app, cookie } = await asAdmin();
    const response = await app.request("/api/accounts", post({ riotId: "no tag", platform: "euw1" }, cookie));
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "invalidRiotId", error: expect.any(String) });
  });

  test("say when the key is missing", async () => {
    const { app, cookie } = await asAdmin();
    const response = await app.request("/api/accounts", post({ riotId: "Name#EUW", platform: "euw1" }, cookie));
    expect(response.status).toBe(502);
    expect(await response.json()).toMatchObject({ code: "keyMissing" });
  });
});
