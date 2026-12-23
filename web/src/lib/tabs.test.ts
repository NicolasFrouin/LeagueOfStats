import { describe, expect, test } from "bun:test";
import { lastTab, openingTab, rememberTab } from "./tabs.ts";

describe("openingTab", () => {
  test("stays on the tab last picked when this page has it, else opens the first", () => {
    expect(openingTab(["overview", "map", "player"], "map")).toBe("map");
    // An ARAM game has no map.
    expect(openingTab(["overview", "player"], "map")).toBe("overview");
    expect(openingTab(["overview", "player"], null)).toBe("overview");
  });

  test("does without storage, as in a private window", () => {
    rememberTab("match", "map");
    expect(openingTab(["overview", "map"], lastTab("match"))).toBeOneOf(["overview", "map"]);
  });
});
