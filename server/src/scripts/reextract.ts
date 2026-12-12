/** Rebuilds every derived table from the stored raw JSON. Run after changing what `extract` computes. */
import { openDb } from "../db/client.ts";
import { env } from "../env.ts";
import { reextractMatch } from "../ingest/store.ts";
import { markExtracted } from "../ingest/upgrade.ts";

const db = openDb(env.dbPath);
const ids = (db.$client.query("SELECT match_id FROM matches").all() as { match_id: string }[]).map((r) => r.match_id);
ids.forEach((id, i) => {
  reextractMatch(db, id);
  if ((i + 1) % 500 === 0) console.log(`${i + 1}/${ids.length}`);
});
markExtracted(db);
console.log(`Re-extracted ${ids.length} matches in ${env.dbPath}`);
