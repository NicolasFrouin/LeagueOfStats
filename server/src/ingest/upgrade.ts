import { eq } from "drizzle-orm";
import type { Db } from "../db/client.ts";
import { meta } from "../db/schema.ts";
import { reextractMatch } from "./store.ts";

/**
 * Bump when `extract` computes something new: on the next start, every stored game is re-extracted from its raw JSON,
 * so stats tables catch up without refetching anything from Riot.
 * 1: first release. 2: role quests. 3: item purchases. 4: stat shards. 5: the recap's extras (pings, casts…); 6: vision extras (wards bought, destroyed, guarded…).
 * 7: champion feats, and damage by ability around kills and deaths. 8: nineteen more feats (bounties, leads, comebacks…).
 * 9: damage to objectives, crowd control, heals and shields. 10: what each rune did.
 * 11: Arena's real teams, places and augments. 12: the damage of each item around kills (also when its table is measured again).
 */
export const EXTRACT_VERSION = 12;
const KEY = "extract_version";

export function extractedVersion(db: Db): number {
  return Number(db.select().from(meta).where(eq(meta.key, KEY)).get()?.value ?? 1);
}

export function markExtracted(db: Db, version = EXTRACT_VERSION) {
  db.insert(meta).values({ key: KEY, value: String(version) }).onConflictDoUpdate({ target: meta.key, set: { value: String(version) } }).run();
}

/** Re-extracts every stored game if an older `extract` built them, in small batches so the server keeps answering. */
export async function upgradeExtracted(db: Db, { batch = 200, log = console.log } = {}) {
  const from = extractedVersion(db);
  if (from >= EXTRACT_VERSION) return 0;
  const ids = (db.$client.query("SELECT match_id FROM matches ORDER BY game_start DESC").all() as { match_id: string }[]).map((r) => r.match_id);
  if (ids.length) log(`[upgrade] rebuilding stats of ${ids.length} stored games (extract v${from} → v${EXTRACT_VERSION})`);
  for (let i = 0; i < ids.length; i += batch) {
    for (const id of ids.slice(i, i + batch)) reextractMatch(db, id);
    await new Promise((r) => setTimeout(r, 0));
  }
  markExtracted(db);
  if (ids.length) log("[upgrade] done");
  return ids.length;
}
