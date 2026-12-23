import { describe, expect, test } from "bun:test";
import { MAX_ZOOM, panBy, reveal, WHOLE_MAP, zoomAt } from "./mapView.ts";

describe("zoomAt", () => {
  test("keeps the point under the pointer where it is", () => {
    const v = zoomAt(zoomAt(WHOLE_MAP, 2, 0.3, 0.6), 1.7, 0.8, 0.4);
    const before = zoomAt(WHOLE_MAP, 2, 0.3, 0.6);
    expect(v.x + 0.8 / v.z).toBeCloseTo(before.x + 0.8 / before.z);
    expect(v.y + 0.4 / v.z).toBeCloseTo(before.y + 0.4 / before.z);
  });

  test("stops at the whole map and at the largest zoom", () => {
    expect(zoomAt(zoomAt(WHOLE_MAP, 3, 0.9, 0.9), 0.01, 0.1, 0.1)).toEqual(WHOLE_MAP);
    expect(zoomAt(WHOLE_MAP, 100, 0.5, 0.5).z).toBe(MAX_ZOOM);
  });
});

test("panBy never leaves the map", () => {
  const v = zoomAt(WHOLE_MAP, 2, 0.5, 0.5);
  expect(panBy(v, 5, 5)).toEqual({ z: 2, x: 0, y: 0 });
  expect(panBy(v, -5, -5)).toEqual({ z: 2, x: 0.5, y: 0.5 });
  expect(panBy(WHOLE_MAP, 0.3, 0.3)).toEqual(WHOLE_MAP);
});

describe("reveal", () => {
  test("moves the window onto a point out of sight, at the same zoom", () => {
    const v = reveal({ z: 4, x: 0, y: 0 }, 0.9, 0.5);
    expect(v.z).toBe(4);
    expect(v.x).toBeLessThan(0.9);
    expect(v.x + 0.25).toBeGreaterThan(0.9);
    expect(v.y + 0.25).toBeGreaterThan(0.5);
  });

  test("does not move for a point already in sight", () => {
    const v = { z: 4, x: 0.3, y: 0.3 };
    expect(reveal(v, 0.42, 0.42)).toEqual(v);
  });
});
