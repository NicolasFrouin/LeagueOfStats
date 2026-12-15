import { isQueueGroup, POSITIONS, type Position, type QueueGroup } from "@los/shared";
import { useCallback, useMemo } from "react";
import { useSearchParams } from "react-router";

/** Date ranges; their names are in the dictionaries (filters.ranges). */
export const RANGES = {
  "7d": { days: 7 },
  "30d": { days: 30 },
  "90d": { days: 90 },
  "1y": { days: 365 },
  all: { days: null },
} as const;
export type RangeKey = keyof typeof RANGES;

export interface UiFilters {
  account: string | null;
  queue: QueueGroup;
  range: RangeKey;
  /** Games on any of these; empty means every champion. */
  champions: number[];
  role: Position | null;
}

const DEFAULT_RANGE: RangeKey = "90d";

/** Start of the range, at local midnight so the value (and the query cache key) is stable all day. */
export function rangeStart(range: RangeKey): number | null {
  const days = RANGES[range].days;
  if (days === null) return null;
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - (days - 1));
  return start.getTime();
}

/** Filters live in the URL so every page, link and reload shows the same slice. */
export function useFilters() {
  const [params, setParams] = useSearchParams();

  const filters: UiFilters = useMemo(() => {
    const queue = params.get("queue") ?? "";
    const range = params.get("range") ?? "";
    const champions = [...new Set((params.get("champion") ?? "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0))];
    const role = params.get("role") ?? "";
    return {
      account: params.get("account"),
      queue: isQueueGroup(queue) ? queue : "all",
      range: range in RANGES ? (range as RangeKey) : DEFAULT_RANGE,
      champions,
      role: (POSITIONS as readonly string[]).includes(role) ? (role as Position) : null,
    };
  }, [params]);

  const set = useCallback(
    (patch: Partial<UiFilters>) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          for (const [key, value] of Object.entries(patch)) {
            // The champions keep the URL name they had when there could be only one, so old links still work.
            if (key === "champions") {
              const ids = value as number[];
              if (ids.length) next.set("champion", ids.join(","));
              else next.delete("champion");
              continue;
            }
            // Each filter has its own default: "all" for the queue, 90 days for the range (where "all" is a real choice).
            const isDefault = value === null || (key === "range" ? value === DEFAULT_RANGE : value === "all");
            if (isDefault) next.delete(key);
            else next.set(key, String(value));
          }
          return next;
        },
        { replace: true },
      );
    },
    [setParams],
  );

  const apiQuery = useMemo(() => toApiQuery(filters), [filters]);
  return { filters, set, apiQuery, search: params.toString() };
}

export function toApiQuery(f: UiFilters, overrides: Partial<UiFilters> = {}): string {
  const merged = { ...f, ...overrides };
  const q = new URLSearchParams();
  if (merged.account) q.set("accounts", merged.account);
  if (merged.queue !== "all") q.set("queue", merged.queue);
  const from = rangeStart(merged.range);
  if (from !== null) q.set("from", String(from));
  if (merged.champions.length) q.set("champion", merged.champions.join(","));
  if (merged.role) q.set("role", merged.role);
  return q.toString();
}
