import { GROUPED_MODES, GROUPED_QUEUES, isQueueGroup, POSITIONS, QUEUE_GROUPS, type QueueGroup } from "@los/shared";

export interface Filters {
  puuids: string[];
  queue: QueueGroup;
  from: number | null;
  to: number | null;
  championIds: number[];
  position: string | null;
  includeRemakes: boolean;
}

const int = (value: string | undefined) => {
  const n = Number(value);
  return value && Number.isFinite(n) ? n : null;
};

/** "1,2,3": positive integers, each once, at most 50. */
const ids = (value: string | undefined) => [...new Set((value ?? "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 50);

/** Query string: accounts=puuid,puuid (empty = every tracked account), queue, from, to (epoch ms), champion=id,id (any of them), role, remakes=1. */
export function parseFilters(query: Record<string, string | undefined>, tracked: string[]): Filters {
  const requested = [...new Set((query.accounts ?? "").split(",").filter(Boolean))];
  const puuids = requested.length ? requested.filter((p) => tracked.includes(p)) : tracked;
  const queue = query.queue && isQueueGroup(query.queue) ? query.queue : "all";
  const position = POSITIONS.find((p) => p === query.role) ?? null;
  return {
    puuids,
    queue,
    from: int(query.from),
    to: int(query.to),
    championIds: ids(query.champion),
    position,
    includeRemakes: query.remakes === "1",
  };
}

/** WHERE clause over `participants p JOIN matches m`, with positional parameters for bun:sqlite. */
export function whereSql(f: Filters): { sql: string; params: (string | number)[] } {
  const clauses: string[] = [];
  const params: (string | number)[] = [];

  if (!f.puuids.length) return { sql: "1 = 0", params };
  clauses.push(`p.puuid IN (${f.puuids.map(() => "?").join(",")})`);
  params.push(...f.puuids);

  const group: { queues: readonly number[] | null; modes?: readonly string[] } = QUEUE_GROUPS[f.queue];
  if (group.queues) {
    const modes = group.modes ?? [];
    clauses.push(modes.length ? `(m.queue_id IN (${group.queues.join(",")}) OR m.game_mode IN (${modes.map(() => "?").join(",")}))` : `m.queue_id IN (${group.queues.join(",")})`);
    params.push(...modes);
  } else if (f.queue === "other") {
    clauses.push(`m.queue_id NOT IN (${GROUPED_QUEUES.join(",")}) AND m.game_mode NOT IN (${GROUPED_MODES.map(() => "?").join(",")})`);
    params.push(...GROUPED_MODES);
  }
  if (f.from !== null) {
    clauses.push("m.game_start >= ?");
    params.push(f.from);
  }
  if (f.to !== null) {
    clauses.push("m.game_start < ?");
    params.push(f.to);
  }
  if (f.championIds.length) {
    clauses.push(`p.champion_id IN (${f.championIds.map(() => "?").join(",")})`);
    params.push(...f.championIds);
  }
  if (f.position) {
    // The + keeps SQLite off the index on roles, which holds everyone met: these accounts' own games are far fewer.
    clauses.push("+p.position = ?");
    params.push(f.position);
  }
  if (!f.includeRemakes) clauses.push("m.is_remake = 0");
  return { sql: clauses.join(" AND "), params };
}
