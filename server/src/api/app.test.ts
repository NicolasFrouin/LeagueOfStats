import { describe, expect, test } from "bun:test";
import { createFirstAdmin, createUser } from "../auth/users.ts";
import { openDb } from "../db/client.ts";
import { accounts } from "../db/schema.ts";
import { storeMatch } from "../ingest/store.ts";
import { RiotClient } from "../riot/client.ts";
import { StaticData } from "../riot/ddragon.ts";
import { SyncEngine } from "../sync/engine.ts";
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
    const request = post({ username: "eve", password: "password1", puuids: [] }, cookie);
    const response = await app.request("http://stats.example.com/api/users", { ...request, headers: { ...request.headers, Origin: "https://evil.example" } });
    expect(response.status).toBe(403);
    const same = await app.request("http://stats.example.com/api/users", { ...request, headers: { ...request.headers, Origin: "http://stats.example.com" } });
    expect(same.status).toBe(201);
  });
});

describe("members", () => {
  async function adminAndMember() {
    const { db, app } = setup();
    withAccounts(db);
    await createFirstAdmin(db, { username: "nico", password: "correct horse" });
    const admin = (await signIn(app, "nico", "correct horse")).cookie;
    const created = await app.request("/api/users", post({ username: "Friend", password: "friend pass", puuids: ["puuid-1"] }, admin));
    expect(created.status).toBe(201);
    const { id } = (await created.json()) as { id: number };
    const member = (await signIn(app, "friend", "friend pass")).cookie;
    return { db, app, admin, member, id };
  }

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
  });

  test("the admin changes what a member sees, and a password reset signs the member out", async () => {
    const { app, admin, member, id } = await adminAndMember();
    expect((await app.request(`/api/users/${id}`, post({ puuids: ["other-1"] }, admin, "PATCH"))).status).toBe(204);
    const list = (await (await app.request("/api/accounts", { headers: { Cookie: member } })).json()) as { puuid: string }[];
    expect(list.map((a) => a.puuid)).toEqual(["other-1"]);

    expect((await app.request(`/api/users/${id}`, post({ password: "new friend pass" }, admin, "PATCH"))).status).toBe(204);
    expect((await app.request("/api/accounts", { headers: { Cookie: member } })).status).toBe(401);
    expect((await signIn(app, "friend", "new friend pass")).response.status).toBe(200);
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
    expect((await app.request(`/api/users/${self.id}`, post({ password: "taken over" }, admin, "PATCH"))).status).toBe(403);
  });

  test("usernames and passwords are checked", async () => {
    const { db } = setup();
    await expect(createUser(db, { username: "a b", password: "long enough", role: "member" })).rejects.toMatchObject({ code: "invalidUsername" });
    await expect(createUser(db, { username: "ok", password: "short", role: "member" })).rejects.toMatchObject({ code: "weakPassword" });
    await createUser(db, { username: "ok", password: "long enough", role: "member" });
    await expect(createUser(db, { username: "OK", password: "long enough", role: "member" })).rejects.toMatchObject({ code: "usernameTaken" });
  });
});

describe("demo", () => {
  test("needs no sign-in and cannot be changed", async () => {
    const { app } = setup({ demo: true });
    expect(await (await app.request("/api/auth/me")).json()).toMatchObject({ user: { role: "admin" } });
    expect((await app.request("/api/accounts")).status).toBe(200);
    expect(await (await app.request("/api/users", post({ username: "x1", password: "password1", puuids: [] }))).json()).toMatchObject({ code: "demoReadOnly" });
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
