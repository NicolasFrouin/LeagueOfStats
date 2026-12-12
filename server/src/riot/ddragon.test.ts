import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { StaticData } from "./ddragon.ts";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

/** Data Dragon with patches 16.23 and 16.24 (the latest); 16.1 has no data. */
function fakeDDragon(calls: string[]) {
  const itemJson = (name: string) => ({ data: { "3031": { name, description: "<mainText>…</mainText>", gold: { total: 3500 } } } });
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = String(input);
    calls.push(url);
    const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
    if (url.endsWith("/api/versions.json")) return json(["16.24.1", "16.23.1"]);
    if (url.includes("/16.24.1/data/en_US/item.json")) return json(itemJson("Infinity Edge 16.24"));
    if (url.includes("/16.23.1/data/en_US/item.json")) return json(itemJson("Infinity Edge 16.23"));
    if (url.includes("/16.24.1/data/en_US/")) return json(url.endsWith("runesReforged.json") ? [] : { data: {} });
    if (url.includes("queues.json")) return json([]);
    return new Response("not found", { status: 404 });
  }) as typeof fetch;
}

describe("StaticData.items", () => {
  test("returns the items of the game's patch and keeps them on disk", async () => {
    const calls: string[] = [];
    fakeDDragon(calls);
    const dir = mkdtempSync(join(tmpdir(), "los-ddragon-"));
    const items = await new StaticData(dir).items("16.23", "en_US");
    expect(items).toEqual({ version: "16.23.1", items: { 3031: { name: "Infinity Edge 16.23", description: "<mainText>…</mainText>", gold: 3500 } } });
    expect(readdirSync(join(dir, "ddragon"))).toContain("items-16.23.1-en_US.json");

    // A new process reads the file instead of downloading it again.
    calls.length = 0;
    expect((await new StaticData(dir).items("16.23", "en_US"))?.items[3031].name).toBe("Infinity Edge 16.23");
    expect(calls).toEqual([]);
  });

  test("falls back to the latest patch when the game's patch has no data, or is not a patch", async () => {
    const calls: string[] = [];
    fakeDDragon(calls);
    const data = new StaticData(mkdtempSync(join(tmpdir(), "los-ddragon-")));
    expect((await data.items("16.1", "en_US"))?.version).toBe("16.24.1");
    expect((await data.items("../../etc", "en_US"))?.version).toBe("16.24.1");
    expect(calls.some((url) => url.includes(".."))).toBe(false);
  });

  test("reads a cached file written by an earlier version", async () => {
    globalThis.fetch = (async () => new Response("offline", { status: 503 })) as unknown as typeof fetch;
    const dir = mkdtempSync(join(tmpdir(), "los-ddragon-"));
    const data = new StaticData(dir);
    writeFileSync(join(dir, "ddragon", "items-16.20.1-fr_FR.json"), JSON.stringify({ version: "16.20.1", items: {} }));
    expect(await data.items("16.20", "fr_FR")).toEqual({ version: "16.20.1", items: {} });
  });
});
