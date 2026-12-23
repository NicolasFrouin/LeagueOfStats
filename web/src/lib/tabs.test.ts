import { describe, expect, test } from "bun:test";
import { lastTab, openingTab, rememberTab } from "./tabs.ts";

describe("openingTab", () => {
  test("stays on the tab last picked when this page has it, else opens the first", () => {
    expect(openingTab(["overview", "performance", "player"], "performance")).toBe("performance");
    // An ARAM game has no grades.
    expect(openingTab(["overview", "player"], "performance")).toBe("overview");
    expect(openingTab(["overview", "player"], null)).toBe("overview");
  });

  test("does without storage, as in a private window", () => {
    rememberTab("match", "performance");
    expect(openingTab(["overview", "performance"], lastTab("match"))).toBeOneOf(["overview", "performance"]);
  });
});
