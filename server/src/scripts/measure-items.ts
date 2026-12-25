/**
 * Writes ingest/itemDamageTable.ts: which items, runes and champions deal damage Riot leaves unnamed, in which channel,
 * and how much in a usual fight. Reads the stored games, all ten players of each. Run it when a season brings new items
 * and a few hundred games were played with them, then raise EXTRACT_VERSION: until then, fights with an item missing
 * from the table have no estimate.
 */
import { ARENA_MODE } from "@los/shared";
import { Database } from "bun:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { env } from "../env.ts";
import { CHANNELS, during, fights, runesOf, unnamed, type Channel, type Suspect } from "../ingest/itemDamage.ts";
import { unpack } from "../ingest/store.ts";
import type { MatchDto, TimelineDto } from "../riot/types.ts";

/** Seen in fewer fights than this, nothing can be said of it. */
const ENOUGH_FIGHTS = 50;
/** Fights where it was the only suspect, to tell how often and how much it deals. */
const ENOUGH_ALONE = 25;
const TABLE = join(import.meta.dir, "../ingest/itemDamageTable.ts");

type Cause = `${"item" | "rune" | "champion"}:${number}`;
const kindOf = (cause: Cause) => cause.split(":")[0] as "item" | "rune" | "champion";
const idOf = (cause: Cause) => Number(cause.split(":")[1]);

const causes: Cause[] = [];
const indexes = new Map<Cause, number>();
const seen: number[] = [];
const samples: { patch: string; causes: Int32Array; channels: Map<Channel, number> }[] = [];
const indexOf = (cause: Cause) => {
  let index = indexes.get(cause);
  if (index === undefined) {
    index = causes.push(cause) - 1;
    indexes.set(cause, index);
    seen.push(0);
  }
  seen[index]++;
  return index;
};

const db = new Database(env.dbPath, { readonly: true });
const ids = db.query("SELECT match_id, patch FROM matches WHERE typeof(timeline_raw) != 'null' AND game_mode != ? AND is_remake = 0").all(ARENA_MODE) as { match_id: string; patch: string }[];
const read = db.query("SELECT raw, timeline_raw FROM matches WHERE match_id = ?");
for (const { match_id, patch } of ids) {
  const row = read.get(match_id) as { raw: Uint8Array; timeline_raw: Uint8Array };
  const players = unpack<MatchDto>(row.raw).info.participants;
  const events = unpack<TimelineDto>(row.timeline_raw).info.frames.flatMap((f) => f.events);
  for (const { dealer, bought, given, hits } of fights(players, events)) {
    const present = new Set<Cause>([...bought, ...given].map((id): Cause => `item:${id}`));
    for (const id of runesOf(dealer)) present.add(`rune:${id}`);
    present.add(`champion:${dealer.championId}`);
    samples.push({ patch, causes: Int32Array.from(present, indexOf), channels: unnamed(hits) });
  }
}
const patches = [...new Set(ids.map((r) => r.patch))].sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
console.log(`${samples.length} fights in ${ids.length} games, patches ${patches[0]} to ${patches.at(-1)}`);

/**
 * How often each cause fills the channel by itself, all of them weighed together (a noisy-OR, fitted by expectation
 * maximisation): an item often bought with a guilty one is not guilty for it.
 */
function guilt(channel: Channel): Float64Array {
  const p = new Float64Array(causes.length).fill(0.05);
  const filled = samples.filter((s) => s.channels.has(channel));
  for (let round = 0; round < 120; round++) {
    const credit = new Float64Array(causes.length);
    for (const { causes: present } of filled) {
      let none = 0.999;
      for (const c of present) none *= 1 - p[c];
      for (const c of present) credit[c] += p[c] / (1 - none);
    }
    for (let c = 0; c < p.length; c++) p[c] = seen[c] < ENOUGH_FIGHTS ? 0 : Math.min(0.995, credit[c] / seen[c]);
  }
  return p;
}

interface Alone {
  fights: number;
  filled: number;
  damage: number;
}

/** What each suspect does in the fights it is the only one in, by patch. */
function aloneByPatch(channel: Channel, suspects: Map<number, Suspect>) {
  const alone = new Map<number, Map<string, Alone>>();
  let clean = 0;
  let unexplained = 0;
  for (const s of samples) {
    const present = [...s.causes].filter((c) => suspects.has(c) && during(suspects.get(c)!, s.patch));
    const amount = s.channels.get(channel) ?? 0;
    if (!present.length) {
      clean++;
      if (amount) unexplained++;
    }
    if (present.length !== 1) continue;
    const byPatch = alone.get(present[0]) ?? new Map<string, Alone>();
    alone.set(present[0], byPatch);
    const sum = byPatch.get(s.patch) ?? { fights: 0, filled: 0, damage: 0 };
    byPatch.set(s.patch, { fights: sum.fights + 1, filled: sum.filled + (amount ? 1 : 0), damage: sum.damage + amount });
  }
  return { alone, unexplained: unexplained / clean };
}

const add = (list: Alone[]) => list.reduce((a, b) => ({ fights: a.fights + b.fights, filled: a.filled + b.filled, damage: a.damage + b.damage }), { fights: 0, filled: 0, damage: 0 });
const rate = (a: Alone) => (a.fights ? a.filled / a.fights : 0);

/** The patch an item started or stopped dealing in the channel, when there is one: next to never on one side, often on the other. */
function rangeOf(byPatch: Map<string, Alone>): Pick<Suspect, "from" | "to"> {
  let best: { gap: number; range: Pick<Suspect, "from" | "to"> } = { gap: 0, range: {} };
  for (let i = 1; i < patches.length; i++) {
    const [before, after] = [patches.slice(0, i), patches.slice(i)].map((side) => add(side.flatMap((p) => byPatch.get(p) ?? [])));
    if (Math.min(before.fights, after.fights) < ENOUGH_ALONE || Math.min(rate(before), rate(after)) > 0.05 || Math.max(rate(before), rate(after)) < 0.25) continue;
    const gap = Math.abs(rate(after) - rate(before));
    if (gap > best.gap) best = { gap, range: rate(after) > rate(before) ? { from: patches[i] } : { to: patches[i - 1] } };
  }
  return best.range;
}

const names: { items: Record<string, { name: string }>; runes: Record<string, { name: string }>; champions: Record<string, { name: string }> } = { items: {}, runes: {}, champions: {} };
try {
  const file = readdirSync(join(env.dataDir, "ddragon")).filter((f) => /^\d.*-en_US\.json$/.test(f)).sort((a, b) => a.localeCompare(b, "en", { numeric: true })).at(-1);
  if (file) Object.assign(names, JSON.parse(readFileSync(join(env.dataDir, "ddragon", file), "utf8")));
} catch {
  // Without Data Dragon's cache, the table only has numbers.
}
const nameOf = (cause: Cause) => names[`${kindOf(cause)}s`][idOf(cause)]?.name ?? "?";

const channels = CHANNELS.map((channel) => {
  const p = guilt(channel);
  const suspects = new Map<number, Suspect>();
  p.forEach((guilty, c) => guilty >= 0.06 && suspects.set(c, { weight: null }));
  // Items change with patches; runes and champions too, but the only cost of suspecting them for too long is a blank.
  const first = aloneByPatch(channel, suspects).alone;
  for (const [c, s] of suspects) if (kindOf(causes[c]) === "item") Object.assign(s, rangeOf(first.get(c) ?? new Map()));
  const { alone, unexplained } = aloneByPatch(channel, suspects);
  for (const [c, s] of suspects) {
    const sum = add([...(alone.get(c)?.values() ?? [])]);
    // An item gets the damage it explains, so it has to stand out of what nobody explains; the others only stand in the way.
    const bar = kindOf(causes[c]) === "item" ? Math.max(0.08, unexplained * 10) : 0.08;
    if (sum.fights >= ENOUGH_ALONE) {
      if (rate(sum) < bar) suspects.delete(c);
      else s.weight = Math.max(1, Math.round(sum.damage / sum.fights));
    } else if (p[c] < 0.2) suspects.delete(c);
  }
  console.log(`${channel}: ${suspects.size} suspects; filled in ${(unexplained * 100).toFixed(2)}% of the fights without any`);
  const lines = (["item", "rune", "champion"] as const).map((kind) => {
    const own = [...suspects].filter(([c]) => kindOf(causes[c]) === kind).sort(([, a], [, b]) => (b.weight ?? 1e9) - (a.weight ?? 1e9));
    const line = ([c, s]: (typeof own)[number]) => `        ${idOf(causes[c])}: ${JSON.stringify(s).replaceAll('"', "").replace(/(from|to):([\d.]+)/g, '$1:"$2"').replace(/([:,])/g, "$1 ").replace("{", "{ ").replace("}", " }")}, // ${nameOf(causes[c])}`;
    return `      ${kind}s: {${own.length ? `\n${own.map(line).join("\n")}\n      ` : ""}},`;
  });
  return `    "${channel}": {\n${lines.join("\n")}\n    },`;
});

const known = (kind: string) => causes.filter((c, i) => kindOf(c) === kind && seen[i] >= ENOUGH_FIGHTS).map(idOf).sort((a, b) => a - b);
const wrapped = (list: number[]) => `[\n${Array.from({ length: Math.ceil(list.length / 20) }, (_, i) => `    ${list.slice(i * 20, i * 20 + 20).join(", ")},`).join("\n")}\n  ]`;
await Bun.write(
  TABLE,
  `// Written by scripts/measure-items.ts from ${samples.length} fights, patches ${patches[0]} to ${patches.at(-1)}. Do not edit by hand.
import type { Measured } from "./itemDamage.ts";

export const MEASURED: Measured = {
  since: "${patches[0]}",
  items: ${wrapped(known("item"))},
  runes: ${wrapped(known("rune"))},
  champions: ${wrapped(known("champion"))},
  channels: {
${channels.join("\n")}
  },
};
`,
);
console.log(`Wrote ${TABLE}`);
