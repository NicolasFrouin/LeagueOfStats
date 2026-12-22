import { DAMAGE_SOURCES, deathDamage, type DamageSource } from "@los/shared";
import { describe, expect, test } from "bun:test";
import type { TimelineEventDto, VictimDamageDto } from "../riot/types.ts";
import { participant } from "../test/fixtures.ts";
import { damageAroundKills, featsOf, sourceOf } from "./feats.ts";

const hit = (participantId: number, spellSlot: number, spellName: string, physicalDamage: number, more: Partial<VictimDamageDto> = {}): VictimDamageDto => ({
  type: "OTHER",
  participantId,
  spellSlot,
  spellName,
  physicalDamage,
  magicDamage: 0,
  trueDamage: 0,
  basic: false,
  ...more,
});
const kill = (killerId: number, victimId: number, victimDamageReceived: VictimDamageDto[], assistingParticipantIds: number[] = []): TimelineEventDto => ({
  type: "CHAMPION_KILL",
  timestamp: 60_000,
  killerId,
  victimId,
  assistingParticipantIds,
  position: { x: 1, y: 1 },
  victimDamageReceived,
});

// Names and slots as real timelines have them.
describe("sourceOf", () => {
  const source = (champion: string, spellSlot: number, spellName: string, basic = false) => sourceOf(hit(1, spellSlot, spellName, 1, { basic }), champion);

  test("reads abilities from their slot, whatever the spell is called", () => {
    expect(source("Ahri", 0, "ahriq")).toBe("q");
    expect(source("Malphite", 1, "obduracy")).toBe("w");
    expect(source("Shaco", 2, "twoshivpoison")).toBe("e");
    expect(source("Zed", 3, "zedr")).toBe("r");
    expect(source("Vi", 1, "")).toBe("w");
    // An ability that empowers a basic attack is still the ability.
    expect(source("Vayne", 0, "vaynetumble", true)).toBe("q");
  });

  test("does not take items and runes for the Q: slot 0 is also what Riot sends when it does not know", () => {
    expect(source("Ezreal", 0, "")).toBe("other");
    expect(source("Smolder", 0, "burning")).toBe("other");
    expect(source("Lux", 0, "srx_dragonsoulbuffinfernal")).toBe("other");
    expect(source("Zed", 7, "6693active")).toBe("other");
    expect(source("Zac", -1, "")).toBe("other");
    expect(source("Briar", 3144, "")).toBe("other");
  });

  test("tells basic attacks, passives and summoner spells apart", () => {
    expect(source("Jinx", 64, "jinxbasicattack", true)).toBe("attack");
    expect(source("Jinx", 73, "jinxqcritattack")).toBe("attack");
    expect(source("Graves", 63, "gravesbasicattack", true)).toBe("attack");
    expect(source("Kayle", 50, "kaylebasicattack4", true)).toBe("attack");
    expect(source("Sylas", 63, "sylaspassive")).toBe("passive");
    expect(source("Lucian", 0, "lucianpassiveattack")).toBe("passive");
    expect(source("Naafiri", 0, "naafirip")).toBe("passive");
    expect(source("Seraphine", 46, "seraphinepassive")).toBe("passive");
    expect(source("Thresh", 2, "threshepassive")).toBe("e");
    expect(source("Leona", 4, "summonerdot")).toBe("summoner");
  });

  test("gives the parts of an ability to it", () => {
    expect(source("Akshan", 47, "akshaneattack")).toBe("e");
    expect(source("Zyra", 46, "zyraqplant")).toBe("q");
    expect(source("Jhin", 52, "")).toBe("other");
  });
});

describe("damageAroundKills", () => {
  const players = Array.from({ length: 10 }, (_, i) => participant(i + 1, { championId: 100 + i + 1, championName: i === 0 ? "Ahri" : "Zed" }));
  const at = (source: string) => DAMAGE_SOURCES.indexOf(source as never);

  test("credits the killer and the helpers with their own damage, and the victim with all of it", () => {
    const events = [
      kill(1, 6, [hit(1, 0, "ahriq", 300), hit(1, 3, "ahrir", 200, { magicDamage: 100 }), hit(2, 0, "zedq", 50), hit(0, 64, "turretbasicattack", 80, { type: "TOWER", basic: true })], [2]),
      kill(1, 7, [hit(1, 0, "ahriq", 100)]),
    ];
    const damage = damageAroundKills(players, events);
    expect(damage.get(1)?.kills).toEqual({ n: 2, damage: [0, 0, 400, 0, 0, 300, 0, 0] });
    expect(damage.get(2)).toEqual({ kills: undefined, assists: { n: 1, damage: [0, 0, 50, 0, 0, 0, 0, 0] }, deaths: undefined });
    expect(damage.get(6)?.deaths).toEqual({ n: 1, damage: [[101, at("q"), 300], [101, at("r"), 300], [102, at("q"), 50], [0, at("tower"), 80]] });
  });

  test("drops damage credited to the victim's own side, and kills Riot gave no detail for", () => {
    const damage = damageAroundKills(players, [kill(1, 6, [hit(7, 0, "zedq", 500), hit(6, 0, "zedq", 90), hit(1, 0, "ahriq", 10)]), kill(1, 6, [])]);
    expect(damage.get(1)?.kills?.n).toBe(1);
    expect(damage.get(6)?.deaths).toEqual({ n: 1, damage: [[101, at("q"), 10]] });
  });

  test("tells sides by pair in Arena, where opponents can share a team", () => {
    const arena = [1, 2, 3].map((i) => participant(i, { teamId: 100, championId: i, championName: "Ahri", playerSubteamId: i === 3 ? 2 : 1 }));
    const damage = damageAroundKills(arena, [kill(3, 1, [hit(3, 0, "ahriq", 70), hit(2, 0, "ahriq", 30)])]);
    expect(damage.get(1)?.deaths).toEqual({ n: 1, damage: [[3, at("q"), 70]] });
  });
});

describe("featsOf", () => {
  test("keeps what Riot sent, and only that: a missing count is not a zero", () => {
    const p = participant(1, { challenges: { killsNearEnemyTurret: 2, effectiveHealAndShielding: 1234.56, saveAllyFromDeath: 0 }, largestKillingSpree: 5, championTransform: 0 });
    expect(featsOf(p, undefined)).toEqual({ counts: { towerDives: 2, healShield: 1235, alliesSaved: 0, killingSpree: 5 } });
    expect(featsOf(participant(1, { championTransform: 2 }), undefined)).toEqual({ form: 2 });
  });

  test("a defeat has no comeback, and a game without a streak of 8 no time for it", () => {
    const counts = (win: boolean, challenges: Record<string, number>) => featsOf(participant(1, { win, challenges }), undefined).counts;
    expect(counts(true, { maxKillDeficit: 7, fastestLegendary: 1234.5 })).toEqual({ comeback: 7, fastestLegendary: 1235 });
    expect(counts(true, { maxKillDeficit: 0, fastestLegendary: 0 })).toEqual({ comeback: 0 });
    expect(counts(false, { maxKillDeficit: 0, bountyGold: 450.4 })).toEqual({ bountyGold: 450 });
    expect(featsOf(participant(1, { win: true, playerSubteamId: 3, challenges: { maxKillDeficit: 60, soloKills: 1 } }), undefined).counts).toEqual({ soloKills: 1 });
  });
});

describe("deathDamage", () => {
  const index = (source: DamageSource) => DAMAGE_SOURCES.indexOf(source);

  test("merges the same enemy's ability over several deaths and puts the biggest first", () => {
    expect(deathDamage([[7, index("q"), 100], [0, index("tower"), 150], [7, index("q"), 80], [8, index("q"), 20]])).toMatchObject({
      total: 350,
      sources: [
        { championId: 7, source: "q", damage: 180 },
        { championId: 0, source: "tower", damage: 150 },
        { championId: 8, source: "q", damage: 20 },
      ],
    });
  });

  test("leaves items and runes out of the abilities, not out of the enemy's total, and stops at the limit", () => {
    expect(deathDamage([[7, index("other"), 500], [7, index("e"), 30], [7, index("r"), 20], [8, index("q"), 25]], 1)).toEqual({
      total: 575,
      sources: [{ championId: 7, source: "e", damage: 30 }],
      champions: [{ championId: 7, damage: 550 }],
      types: [
        { source: "other", damage: 500 },
        { source: "e", damage: 30 },
        { source: "q", damage: 25 },
        { source: "r", damage: 20 },
      ],
    });
  });
});
