import { describe, expect, test } from "bun:test";
import { runeStats } from "./runeStats.ts";

describe("runeStats", () => {
  test("splits the client's lines into a label and a value to fill in", () => {
    expect(runeStats({ id: 8429, endOfGameStatDescs: ["Percent of game active: @eogvar1@%", "Total Bonus Armor: @eogvar2@"] })).toEqual([
      { label: "Percent of game active", value: "{1}%" },
      { label: "Total Bonus Armor", value: "{2}" },
    ]);
    expect(runeStats({ id: 8304, endOfGameStatDescs: ["Boots Arrival Time: @eogvar1@:@eogvar2@@eogvar3@"] })).toEqual([{ label: "Boots Arrival Time", value: "{1}:{2}{3}" }]);
  });

  test("drops tags, French spacing and the full stop some lines end with", () => {
    expect(runeStats({ id: 8105, endOfGameStatDescs: ["Move Speed Increase: <speed>@eogvar1@</speed>"] })).toEqual([{ label: "Move Speed Increase", value: "{1}" }]);
    expect(runeStats({ id: 8369, endOfGameStatDescs: ["PO gagnées\u00a0: @eogvar2@."] })).toEqual([{ label: "PO gagnées", value: "{2}" }]);
  });

  test("leaves out runes with nothing counted, and the lines the client gets wrong", () => {
    expect(runeStats({ id: 8347, endOfGameStatDescs: ["--"] })).toEqual([]);
    expect(runeStats({ id: 8000 })).toEqual([]);
    expect(runeStats({ id: 8008, endOfGameStatDescs: ["Max Attack Speed Uptime: @eogvar1@:@eogvar2@<br>Damage Dealt: @eogvar2@"] })).toEqual([{ label: "Damage Dealt", value: "{2}" }]);
    expect(runeStats({ id: 8005, endOfGameStatDescs: ["Total Damage: @eogvar1@", "Bonus Damage: @eogvar2@"] })).toEqual([{ label: "Total Damage", value: "{1}" }]);
  });
});
