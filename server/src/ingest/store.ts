import { eq } from "drizzle-orm";
import { gunzipSync, gzipSync } from "node:zlib";
import type { Db } from "../db/client.ts";
import { itemBuys, killEvents, matches, participants, teams } from "../db/schema.ts";
import type { MatchDto, TimelineDto } from "../riot/types.ts";
import { extract, type Extracted } from "./extract.ts";

export const pack = (value: unknown) => gzipSync(JSON.stringify(value));
export const unpack = <T>(value: Buffer | Uint8Array): T => JSON.parse(gunzipSync(value).toString("utf8")) as T;

function writeDerived(db: Db, rows: Extracted) {
  const matchId = rows.match.matchId;
  db.delete(participants).where(eq(participants.matchId, matchId)).run();
  db.delete(teams).where(eq(teams.matchId, matchId)).run();
  db.delete(killEvents).where(eq(killEvents.matchId, matchId)).run();
  db.delete(itemBuys).where(eq(itemBuys.matchId, matchId)).run();
  if (rows.participants.length) db.insert(participants).values(rows.participants).run();
  if (rows.teams.length) db.insert(teams).values(rows.teams).run();
  for (let i = 0; i < rows.kills.length; i += 200) db.insert(killEvents).values(rows.kills.slice(i, i + 200)).run();
  for (let i = 0; i < rows.itemBuys.length; i += 200) db.insert(itemBuys).values(rows.itemBuys.slice(i, i + 200)).run();
}

/** Stores the raw JSON and every table derived from it, in one transaction. */
export function storeMatch(db: Db, match: MatchDto, timeline?: TimelineDto | null) {
  const rows = extract(match, timeline ?? undefined);
  db.transaction((tx) => {
    const values = {
      ...rows.match,
      raw: pack(match),
      timelineRaw: timeline ? pack(timeline) : null,
      fetchedAt: Date.now(),
    };
    tx.insert(matches).values(values).onConflictDoUpdate({ target: matches.matchId, set: values }).run();
    writeDerived(tx as unknown as Db, rows);
  });
  return rows;
}

/** Rebuilds the derived tables of one stored match from its raw JSON (after changing `extract`). */
export function reextractMatch(db: Db, matchId: string) {
  const row = db.select({ raw: matches.raw, timelineRaw: matches.timelineRaw }).from(matches).where(eq(matches.matchId, matchId)).get();
  if (!row) return;
  const match = unpack<MatchDto>(row.raw);
  const timeline = row.timelineRaw ? unpack<TimelineDto>(row.timelineRaw) : undefined;
  const rows = extract(match, timeline);
  db.transaction((tx) => {
    tx.update(matches).set(rows.match).where(eq(matches.matchId, matchId)).run();
    writeDerived(tx as unknown as Db, rows);
  });
}
