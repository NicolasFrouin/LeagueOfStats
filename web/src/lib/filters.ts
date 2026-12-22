import { isQueueGroup, POSITIONS, type Position, type QueueGroup } from "@los/shared";
import { useCallback, useMemo } from "react";
import { useSearchParams } from "react-router";
import { date, shortDate } from "./format.ts";

/** Date ranges; their names are in the dictionaries (filters.ranges). */
export const RANGES = {
  "7d": { days: 7 },
  "30d": { days: 30 },
  "90d": { days: 90 },
  "1y": { days: 365 },
  all: { days: null },
} as const;
export type RangeKey = keyof typeof RANGES;

/** A stretch of time in epoch ms, `to` excluded. */
export interface Period {
  from: number;
  to: number;
}

export interface UiFilters {
  /** Games of any of these accounts; empty means every account. */
  accounts: string[];
  queue: QueueGroup;
  range: RangeKey;
  /** A period dragged across a chart: it replaces the range until it is reset or another range is picked. */
  zoom: Period | null;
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

/** The period the filters cover: the zoom when there is one, else the range up to now. */
export function periodOf(f: Pick<UiFilters, "range" | "zoom">): { from: number | null; to: number | null } {
  return f.zoom ?? { from: rangeStart(f.range), to: null };
}

/** "4 Mar – 12 Apr 2026" (the year once when both ends share it), or one date when the period is a single day. */
export function periodName(p: Period) {
  const last = date(p.to - 1);
  if (date(p.from) === last) return last;
  const sameYear = new Date(p.from).getFullYear() === new Date(p.to - 1).getFullYear();
  return `${sameYear ? shortDate(p.from) : date(p.from)} – ${last}`;
}

export const inPeriod = (t: number, p: { from: number | null; to: number | null }) => (p.from === null || t >= p.from) && (p.to === null || t < p.to);

function parseZoom(from: string | null, to: string | null): Period | null {
  const start = Number(from);
  const end = Number(to);
  return Number.isSafeInteger(start) && Number.isSafeInteger(end) && start > 0 && end > start ? { from: start, to: end } : null;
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
      accounts: [...new Set((params.get("account") ?? "").split(",").filter(Boolean))],
      queue: isQueueGroup(queue) ? queue : "all",
      range: range in RANGES ? (range as RangeKey) : DEFAULT_RANGE,
      zoom: parseZoom(params.get("from"), params.get("to")),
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
            // Accounts and champions keep the URL names they had when there could be only one, so old links still work.
            if (key === "champions" || key === "accounts") {
              const ids = value as (number | string)[];
              const name = key === "champions" ? "champion" : "account";
              // Picking accounts on a match page shows one of them, not the player its link asked for.
              if (key === "accounts") next.delete("player");
              if (ids.length) next.set(name, ids.join(","));
              else next.delete(name);
              continue;
            }
            // Picking a range ends a zoom; a zoom is two numbers in the URL.
            if (key === "zoom" || key === "range") {
              const zoom = key === "zoom" ? (value as Period | null) : null;
              if (zoom) {
                next.set("from", String(Math.round(zoom.from)));
                next.set("to", String(Math.round(zoom.to)));
              } else {
                next.delete("from");
                next.delete("to");
              }
              if (key === "zoom") continue;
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
  // Whose game a link opened (see matchLink): the match page's own business, so other links leave it behind.
  const player = params.get("player");
  const search = useMemo(() => {
    const kept = new URLSearchParams(params);
    kept.delete("player");
    return kept.toString();
  }, [params]);
  return { filters, set, apiQuery, search, player };
}

/** A link to a game, seen from one player: several accounts may have played it. */
export function matchLink(matchId: string, puuid: string, search: string) {
  const params = new URLSearchParams(search);
  params.set("player", puuid);
  return { pathname: `/matches/${matchId}`, search: params.toString() };
}

/**
 * The player a match page opens on: the one its link names, else the first of the filtered accounts in the game, else
 * the first tracked account, else anyone.
 */
export function openingPlayer<P extends { puuid: string; color: string | null }>(participants: P[], player: string | null, accounts: string[]): P {
  const tracked = participants.filter((p) => p.color !== null);
  return participants.find((p) => p.puuid === player) ?? tracked.find((p) => accounts.includes(p.puuid)) ?? tracked[0] ?? participants[0];
}

export function toApiQuery(f: UiFilters, overrides: Partial<UiFilters> = {}): string {
  const merged = { ...f, ...overrides };
  const q = new URLSearchParams();
  if (merged.accounts.length) q.set("accounts", merged.accounts.join(","));
  if (merged.queue !== "all") q.set("queue", merged.queue);
  const { from, to } = periodOf(merged);
  if (from !== null) q.set("from", String(from));
  if (to !== null) q.set("to", String(to));
  if (merged.champions.length) q.set("champion", merged.champions.join(","));
  if (merged.role) q.set("role", merged.role);
  return q.toString();
}

/**
 * Ticks or unticks one account. The selection never ends up empty by unticking (empty means every account), and
 * ticking the last one left out goes back to every account.
 */
export function toggleAccount(selected: string[], puuid: string, all: string[]): string[] {
  const current = selected.filter((p) => all.includes(p));
  const shown = current.length ? current : all;
  const next = shown.includes(puuid) ? shown.filter((p) => p !== puuid) : [...shown, puuid];
  if (!next.length) return current;
  return all.every((p) => next.includes(p)) ? [] : next;
}

/** The filters' query without the period's start: rolling means need the games just before it. */
export function historyQuery(f: UiFilters): string {
  const q = new URLSearchParams(toApiQuery(f, { range: "all", zoom: null }));
  const { to } = periodOf(f);
  if (to !== null) q.set("to", String(to));
  return q.toString();
}

/** Zooming a chart narrows every page to the period dragged across; resetting goes back to the date range. */
export function usePeriodZoom() {
  const { filters, set } = useFilters();
  const zoom = useCallback((from: number, to: number) => set({ zoom: { from, to } }), [set]);
  const reset = useCallback(() => set({ zoom: null }), [set]);
  return { zoomed: filters.zoom !== null, zoom, reset };
}
