import { describe, expect, test } from "bun:test";
import { augmentsOf, augmentText, type ArenaAugment } from "./augments.ts";

const augment = (desc: string, dataValues: Record<string, number[]> = {}): ArenaAugment => ({ id: 1, desc, dataValues });

describe("augmentText", () => {
  test("fills in the numbers of the first level, in the language's own way", () => {
    const body = augment("Gain <scaleHealth>@Health@ Health</scaleHealth>, but deal @Reduction*100@% less, every @Delay@ s.", { Health: [900, 1000, 1100], reduction: [0.1, 0.1], Delay: [2.5, 2.5] });
    expect(augmentText(body, "en_US")).toBe("Gain <scaleHealth>1,000 Health</scaleHealth>, but deal 10% less, every 2.5 s.");
    expect(augmentText(body, "fr_FR")).toContain("every 2,5 s.");
  });

  test("names the abilities, and drops icons and trailing line breaks", () => {
    expect(augmentText(augment("Your @spell3KeyBind@ gains %i:cooldown% 100 Ability Haste.<br><br>"), "en_US")).toBe("Your E gains 100 Ability Haste.");
  });

  test("has no text when a number is missing", () => {
    expect(augmentText(augment("Restores @HealAmount@ Health."), "en_US")).toBeUndefined();
    expect(augmentText(augment("{{ Cherry_Vengeance@TeamSize@_Summary }}", { TeamSize: [3, 3] }), "en_US")).toBeUndefined();
    expect(augmentText(augment(""), "en_US")).toBeUndefined();
  });
});

test("augmentsOf keeps the client's names and icons, with a text where there is one", () => {
  const client = [
    { id: 1, nameTRA: "Celestial Body", augmentSmallIconPath: "/lol-game-data/assets/ASSETS/UX/Cherry/Augments/Icons/CelestialBody_small.png", rarity: "kGold" },
    { id: 341, nameTRA: "Gain an Augment slot", augmentSmallIconPath: "/lol-game-data/assets/ASSETS/UX/Cherry/Augments/Icons/Slot_small.png", rarity: "kEventChoice" },
  ];
  expect(augmentsOf(client, [augment("Gain Health.")], "en_US")).toEqual({
    1: { name: "Celestial Body", icon: "ux/cherry/augments/icons/celestialbody_small.png", rarity: "gold", desc: "Gain Health." },
    341: { name: "Gain an Augment slot", icon: "ux/cherry/augments/icons/slot_small.png", rarity: null },
  });
});
