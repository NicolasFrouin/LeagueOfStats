import { describe, expect, test } from "bun:test";
import { openDb } from "../db/client.ts";
import { RiotClient } from "../riot/client.ts";
import { StaticData } from "../riot/ddragon.ts";
import { SyncEngine } from "../sync/engine.ts";
import { createApp } from "./app.ts";

function app(basicAuth?: { username: string; password: string }) {
  const db = openDb(":memory:");
  const riot = new RiotClient("");
  const engine = new SyncEngine(db, riot, { pollIntervalSeconds: 60, backfill: false, backfillTimelines: false });
  const staticData = new StaticData(`${import.meta.dir}/../../../data`, "en_US");
  return createApp({ db, riot, engine, staticData, demo: false, pollIntervalSeconds: 60, basicAuth, webDist: "/nonexistent" });
}

describe("basic auth", () => {
  const auth = { username: "me", password: "secret" };

  test("protects the API and the UI", async () => {
    expect((await app(auth).request("/api/accounts")).status).toBe(401);
    const ui = await app(auth).request("/");
    expect(ui.status).toBe(401);
    expect(ui.headers.get("WWW-Authenticate")).toContain("Basic");
  });

  test("lets the healthcheck through without credentials", async () => {
    const response = await app(auth).request("/api/health");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
  });

  test("accepts the right credentials", async () => {
    const response = await app(auth).request("/api/accounts", { headers: { Authorization: `Basic ${btoa("me:secret")}` } });
    expect(response.status).toBe(200);
  });
});
