import { describe, expect, test } from "bun:test";
import { createFirstAdmin, createUser } from "../auth/users.ts";
import { openDb } from "../db/client.ts";
import { accounts, invites } from "../db/schema.ts";
import { storeMatch } from "../ingest/store.ts";
import { RiotClient } from "../riot/client.ts";
import { StaticData } from "../riot/ddragon.ts";
import { SyncEngine, toLiveGame } from "../sync/engine.ts";
import { match, participant } from "../test/fixtures.ts";
import { createApp } from "./app.ts";

function setup({ setupAllowed = true, demo = false } = {}) {
  const db = openDb(":memory:");
  const riot = new RiotClient("");
  const engine = new SyncEngine(db, riot, { pollIntervalSeconds: 60, backfill: false, backfillTimelines: false });
  const staticData = new StaticData(`${import.meta.dir}/../../../data`);
  const app = createApp({ db, riot, engine, staticData, demo, pollIntervalSeconds: 60, setupAllowed, webDist: "/nonexistent" });
  return { db, app, engine };
}

/** Two tracked accounts, each with a game of its own: "puuid-1" plays EUW1_1, "other-1" plays EUW1_2. */
function withAccounts(db: ReturnType<typeof setup>["db"]) {
  for (const [i, puuid] of ["puuid-1", "other-1"].entries()) {
    db.insert(accounts).values({ puuid, gameName: `Account${i}`, tagLine: "EUW", platform: "euw1", colorSlot: i + 1, addedAt: i }).run();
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

  test("refuses changes posted from another site", async () => {
    const { db, app } = setup();
    await createFirstAdmin(db, { username: "nico", password: "correct horse" });
    const { cookie } = await signIn(app, "nico", "correct horse");
    const request = post({ puuids: [] }, cookie);
    const response = await app.request("http://stats.example.com/api/invites", { ...request, headers: { ...request.headers, Origin: "https://evil.example" } });
    expect(response.status).toBe(403);
    const same = await app.request("http://stats.example.com/api/invites", { ...request, headers: { ...request.headers, Origin: "http://stats.example.com" } });
    expect(same.status).toBe(201);
  });
});

describe("members", () => {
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
  });

  test("cannot add or remove accounts, nor manage users, nor read the server's errors", async () => {
    const { app, member, id } = await adminAndMember();
    expect(await (await app.request("/api/status", { headers: { Cookie: member } })).json()).toMatchObject({ lastError: null, rateLimits: [] });
    const add = await app.request("/api/accounts", post({ riotId: "Name#EUW", platform: "euw1" }, member));
    expect(add.status).toBe(403);
    expect(await add.json()).toMatchObject({ code: "forbidden" });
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
