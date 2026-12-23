import { describe, expect, test } from "bun:test";
import { buildingAt, GAME_MAPS, onMap } from "./gameMaps.ts";

const rift = GAME_MAPS[11]!;

describe("buildingAt", () => {
  test("finds the building in spite of the few units Riot moves it between patches", () => {
    expect(buildingAt(rift, 200, "TOWER_BUILDING", 13861, 4516)).toMatchObject({ lane: "BOT_LANE", tower: "OUTER_TURRET" });
    expect(buildingAt(rift, 100, "INHIBITOR_BUILDING", 3191, 3233)).toMatchObject({ lane: "MID_LANE", tower: null });
  });

  test("tells the two Nexus towers apart", () => {
    const left = buildingAt(rift, 100, "TOWER_BUILDING", 1758, 2246);
    const right = buildingAt(rift, 100, "TOWER_BUILDING", 2177, 1807);
    expect(left?.tower).toBe("NEXUS_TURRET");
    expect(right?.tower).toBe("NEXUS_TURRET");
    expect(left).not.toBe(right);
  });

  test("never answers with the other side's building, nor a far one", () => {
    expect(buildingAt(rift, 100, "TOWER_BUILDING", 13861, 4516)).toBeNull();
    expect(buildingAt(rift, 100, "TOWER_BUILDING", 7400, 7400)).toBeNull();
  });
});

test("onMap puts the blue base at the bottom left and the red one at the top right", () => {
  const blue = onMap(rift, 1551, 1659);
  const red = onMap(rift, 13142, 12964);
  expect(blue.left).toBeLessThan(0.15);
  expect(blue.top).toBeGreaterThan(0.85);
  expect(red.left).toBeGreaterThan(0.85);
  expect(red.top).toBeLessThan(0.15);
});
