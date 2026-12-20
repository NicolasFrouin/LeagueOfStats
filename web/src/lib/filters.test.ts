import { describe, expect, test } from "bun:test";
import { inPeriod, periodOf, rangeStart, toApiQuery, toggleAccount, type UiFilters } from "./filters.ts";

const filters = (patch: Partial<UiFilters> = {}): UiFilters => ({ accounts: [], queue: "all", range: "90d", zoom: null, champions: [], role: null, ...patch });

describe("zoomed period", () => {
  const zoom = { from: 1_700_000_000_000, to: 1_700_600_000_000 };

  test("replaces the date range in every query", () => {
    expect(periodOf(filters({ zoom }))).toEqual(zoom);
    expect(new URLSearchParams(toApiQuery(filters({ zoom }))).get("from")).toBe(String(zoom.from));
    expect(new URLSearchParams(toApiQuery(filters({ zoom }))).get("to")).toBe(String(zoom.to));
  });

  test("a page that needs its own period drops it", () => {
    const q = new URLSearchParams(toApiQuery(filters({ zoom }), { range: "1y", zoom: null }));
    expect(q.get("from")).toBe(String(rangeStart("1y")));
    expect(q.get("to")).toBeNull();
  });

  test("without a zoom, the range runs up to now", () => {
    expect(periodOf(filters())).toEqual({ from: rangeStart("90d"), to: null });
    expect(new URLSearchParams(toApiQuery(filters({ range: "all" }))).get("from")).toBeNull();
  });

  test("keeps its start and leaves out its end", () => {
    expect(inPeriod(zoom.from, zoom)).toBe(true);
    expect(inPeriod(zoom.to, zoom)).toBe(false);
    expect(inPeriod(0, { from: null, to: null })).toBe(true);
  });
});

describe("account selection", () => {
  const all = ["a", "b", "c"];

  test("several accounts go to the API as one list", () => {
    expect(toApiQuery(filters({ accounts: ["a", "c"], range: "all" }))).toBe("accounts=a%2Cc");
    expect(toApiQuery(filters({ range: "all" }))).toBe("");
  });

  test("unticking one of every account keeps the others", () => {
    expect(toggleAccount([], "b", all)).toEqual(["a", "c"]);
  });

  test("ticking the last one left out goes back to every account", () => {
    expect(toggleAccount(["a", "c"], "b", all)).toEqual([]);
  });

  test("the last ticked account stays ticked", () => {
    expect(toggleAccount(["a"], "a", all)).toEqual(["a"]);
  });

  test("accounts no longer tracked are dropped", () => {
    expect(toggleAccount(["gone", "a"], "b", all)).toEqual(["a", "b"]);
  });
});
