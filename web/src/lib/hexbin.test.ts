import { describe, expect, test } from "bun:test";
import { hexbin, hexPath } from "./hexbin.ts";

describe("hexbin", () => {
  test("puts close points in one hexagon and counts kills and deaths apart", () => {
    const bins = hexbin(
      [
        { x: 100, y: 100, kind: "kill" },
        { x: 103, y: 98, kind: "death" },
        { x: 101, y: 104, kind: "kill" },
        { x: 300, y: 300, kind: "death" },
      ],
      16,
    );
    expect(bins).toHaveLength(2);
    const near = bins.find((b) => b.kills > 0)!;
    expect([near.kills, near.deaths]).toEqual([2, 1]);
    // Each point sits within one radius of its hexagon's center.
    expect(Math.hypot(near.x - 100, near.y - 100)).toBeLessThanOrEqual(16);
    const far = bins.find((b) => b.kills === 0)!;
    expect(Math.hypot(far.x - 300, far.y - 300)).toBeLessThanOrEqual(16);
  });

  test("every point of a dense field lands in the hexagon whose center is nearest", () => {
    const points = Array.from({ length: 400 }, (_, i) => ({ x: (i * 37) % 512, y: (i * 91) % 512, kind: "kill" as const }));
    const bins = hexbin(points, 14);
    expect(bins.reduce((n, b) => n + b.kills, 0)).toBe(400);
    for (const p of points) {
      const distances = bins.map((b) => Math.hypot(b.x - p.x, b.y - p.y));
      expect(Math.min(...distances)).toBeLessThanOrEqual(14 + 1e-9);
    }
  });

  test("draws six corners", () => {
    expect(hexPath(0, 0, 10).split("L")).toHaveLength(6);
  });
});
