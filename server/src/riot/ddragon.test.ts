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
    if (url.endsWith("/16.24.1/data/en_US/champion.json")) return json({ data: { Ahri: { key: "103", id: "Ahri", name: "Ahri" } } });
    if (url.endsWith("/16.24.1/data/en_US/champion/Ahri.json")) {
      const spell = (name: string, file: string) => ({ name, image: { full: file } });
      return json({ data: { Ahri: { spells: [spell("Orb of Deception", "AhriQ.png"), spell("Fox-Fire", "AhriW.png"), spell("Charm", "AhriE.png"), spell("Spirit Rush", "AhriR.png")] } } });
    }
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

describe("StaticData.champion", () => {
  test("returns a champion's abilities and asks Data Dragon once", async () => {
    const calls: string[] = [];
    fakeDDragon(calls);
    const data = new StaticData(mkdtempSync(join(tmpdir(), "los-ddragon-")));
    const ahri = await data.champion(103, "en_US");
    expect(ahri?.version).toBe("16.24.1");
    expect(ahri?.spells.map((s) => s.image)).toEqual(["AhriQ.png", "AhriW.png", "AhriE.png", "AhriR.png"]);
    expect(ahri?.spells[0].name).toBe("Orb of Deception");
    await data.champion(103, "en_US");
    expect(calls.filter((url) => url.endsWith("/champion/Ahri.json"))).toHaveLength(1);
  });

  test("knows nothing of a champion Data Dragon does not list", async () => {
    fakeDDragon([]);
    expect(await new StaticData(mkdtempSync(join(tmpdir(), "los-ddragon-"))).champion(99999, "en_US")).toBeNull();
  });
});

describe("StaticData runes", () => {
  test("say what their numbers count, and keep saying it when CommunityDragon stops answering", async () => {
    const dir = mkdtempSync(join(tmpdir(), "los-ddragon-"));
    const serve = (perks: boolean) => {
      fakeDDragon([]);
      const dragon = globalThis.fetch;
      globalThis.fetch = (async (input: string | URL | Request) => {
        const url = String(input);
        if (url.endsWith("/runesReforged.json")) return new Response(JSON.stringify([{ id: 8000, key: "Precision", name: "Precision", icon: "p.png", slots: [{ runes: [{ id: 9111, name: "Triumph", icon: "t.png" }] }] }]));
        if (perks && url.endsWith("/global/default/v1/perks.json")) return new Response(JSON.stringify([{ id: 9111, endOfGameStatDescs: ["Total Health Restored: @eogvar1@"] }]));
        return dragon(input);
      }) as typeof fetch;
    };
    const stats = [{ label: "Total Health Restored", value: "{1}" }];
    serve(true);
    expect((await new StaticData(dir).get("en_US"))?.runes[9111].stats).toEqual(stats);
    serve(false);
    const later = await new StaticData(dir).get("en_US");
    expect(later?.runes[9111].stats).toEqual(stats);
    expect(later?.runes[8000].stats).toBeUndefined();
  });
});

describe("StaticData augments", () => {
  test("are read from CommunityDragon, and kept when it stops answering", async () => {
    const dir = mkdtempSync(join(tmpdir(), "los-ddragon-"));
    const serve = (answers: boolean) => {
      fakeDDragon([]);
      const dragon = globalThis.fetch;
      globalThis.fetch = (async (input: string | URL | Request) => {
        const url = String(input);
        if (answers && url.endsWith("/global/default/v1/cherry-augments.json")) return new Response(JSON.stringify([{ id: 13, nameTRA: "Celestial Body", augmentSmallIconPath: "/lol-game-data/assets/ASSETS/UX/a_small.png", rarity: "kGold" }]));
        return dragon(input);
      }) as typeof fetch;
    };
    // Without the texts (a 404 here), the names are still there.
    const augments = { 13: { name: "Celestial Body", icon: "ux/a_small.png", rarity: "gold" as const } };
    serve(true);
    expect((await new StaticData(dir).get("en_US"))?.augments).toEqual(augments);
    serve(false);
    expect((await new StaticData(dir).get("en_US"))?.augments).toEqual(augments);
  });
});
