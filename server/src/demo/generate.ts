/**
 * Builds data/demo.sqlite: three made-up accounts and ~8 months of generated games, shaped like real
 * match-v5 / timeline JSON and stored through the same ingestion code as real games.
 * Run with `bun run demo` (generates, then starts the server on that database).
 */
import { TIERS } from "@los/shared";
import { rmSync } from "node:fs";
import { openDb } from "../db/client.ts";
import { accounts, mastery } from "../db/schema.ts";
import { env } from "../env.ts";
import { saveGameRank } from "../ingest/gameRanks.ts";
import { CHANNELS } from "../ingest/itemDamage.ts";
import { MEASURED } from "../ingest/itemDamageTable.ts";
import { storeMatch } from "../ingest/store.ts";
import { markExtracted } from "../ingest/upgrade.ts";
import { recordRank } from "../ranked.ts";
import { StaticData } from "../riot/ddragon.ts";
import type { MatchDto, ParticipantDto, TimelineDto, TimelineEventDto, VictimDamageDto } from "../riot/types.ts";

let seed = 20261211;
function rand() {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const between = (min: number, max: number) => min + rand() * (max - min);

// The recap's extras (pings, challenges…) draw from their own sequence, so adding them left the rest of the demo as it was.
let extraSeed = 7;
function extraRand() {
  extraSeed = (extraSeed + 0x6d2b79f5) | 0;
  let t = extraSeed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const xint = (min: number, max: number) => Math.floor(min + extraRand() * (max - min + 1));

// Same for the champions' feats and the damage around each kill.
let featSeed = 11;
function featRand() {
  featSeed = (featSeed + 0x6d2b79f5) | 0;
  let t = featSeed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const fint = (min: number, max: number) => Math.floor(min + featRand() * (max - min + 1));

/** The more games, the further this season's milestones. */
const demoSeason = (games: number) => ({
  milestone: Math.min(4, Math.floor(games / 25)),
  grades: Array.from({ length: Math.min(4, fint(0, Math.ceil(games / 8))) }, () => pickGrade()),
  tokens: fint(0, 3),
});
const pickGrade = () => ["S+", "S", "S-", "A+", "A", "A-", "B+", "B"][fint(0, 7)];

/** The counters only the champion pages read, under Riot's names. */
function featStats(o: { minutes: number; role: string; kills: number; assists: number; multi: number; aram: boolean; win: boolean; streak: number }) {
  const support = o.role === "UTILITY";
  const some = (max: number) => Math.min(max, fint(0, max));
  return {
    outnumberedKills: some(Math.ceil(o.kills / 3)),
    killsNearEnemyTurret: some(Math.ceil(o.kills / 3)),
    killsUnderOwnTurret: some(Math.ceil(o.kills / 5)),
    multiKillOneSpell: o.multi >= 2 && featRand() < 0.08 ? 1 : 0,
    multikillsAfterAggressiveFlash: o.multi >= 2 && featRand() < 0.15 ? 1 : 0,
    enemyChampionImmobilizations: Math.round(o.minutes * (support ? 1.6 : 0.7) * featRand() * 1.6),
    saveAllyFromDeath: support && featRand() < 0.35 ? fint(1, 3) : 0,
    effectiveHealAndShielding: support ? o.minutes * (40 + featRand() * 420) : featRand() < 0.2 ? featRand() * 900 : 0,
    epicMonsterSteals: o.role === "JUNGLE" && !o.aram && featRand() < 0.06 ? 1 : 0,
    buffsStolen: o.aram ? 0 : o.role === "JUNGLE" ? fint(0, 3) : featRand() < 0.1 ? 1 : 0,
    survivedSingleDigitHpCount: featRand() < 0.05 ? 1 : 0,
    takedownsInEnemyFountain: o.win && featRand() < 0.03 ? 1 : 0,
    elderDragonMultikills: !o.aram && o.minutes > 34 && o.multi >= 2 && featRand() < 0.05 ? 1 : 0,
    ...(o.streak >= 8 ? { fastestLegendary: Math.min(o.minutes, 13 + featRand() * 15) * 60 } : {}),
    bountyGold: o.kills && featRand() < 0.27 ? 150 + featRand() * 900 : 0,
    dodgeSkillShotsSmallWindow: featRand() < 0.33 ? fint(1, 12) : 0,
    quickCleanse: featRand() < 0.004 ? 1 : 0,
    tookLargeDamageSurvived: featRand() < 0.03 ? 1 : 0,
    killAfterHiddenWithAlly: featRand() < 0.48 ? some(Math.ceil((o.kills + o.assists) / 5)) : 0,
    knockEnemyIntoTeamAndKill: featRand() < 0.25 ? some(5) : 0,
    flawlessAces: featRand() < 0.15 ? 1 : 0,
    maxKillDeficit: o.win && featRand() < 0.55 ? fint(1, 9) : 0,
    fistBumpParticipation: featRand() < 0.02 ? 1 : 0,
    ...(o.aram ? {} : { maxCsAdvantageOnLaneOpponent: featRand() * (support ? 20 : 75), maxLevelLeadLaneOpponent: fint(0, 3) }),
    turretPlatesTaken: o.aram ? 0 : some(support ? 5 : 14),
    epicMonsterStolenWithoutSmite: !o.aram && featRand() < 0.015 ? 1 : 0,
    blastConeOppositeOpponentCount: !o.aram && featRand() < 0.01 ? 1 : 0,
    InfernalScalePickup: !o.aram && featRand() < 0.16 ? fint(3, 30) : 0,
  };
}

/** Each champion kills its own way: a fixed taste for its passive, abilities or attacks, drawn from its id. */
function killStyle(championId: number, role: string) {
  const taste = (n: number) => 0.25 + ((Math.imul(championId * 31 + n * 97, 2654435761) >>> 0) / 4294967296) * 1.6;
  return { attack: (role === "BOTTOM" ? 3.2 : 0.7) * taste(0), passive: 0.35 * taste(1), q: 1.5 * taste(2), w: 0.7 * taste(3), e: 0.8 * taste(4), r: 1.1 * taste(5) };
}

/** Minute the n-th of a player's items is bought. */
const boughtAt = (n: number) => 6 + n * 6;
const itemsOf = (p: ParticipantDto) => [p.roleBoundItem && p.roleBoundItem > 2055 ? p.roleBoundItem : 0, p.item0, p.item1, p.item2, p.item3, p.item4, p.item5].filter(Boolean);

/** What the items held deal, unnamed as in Riot's timelines. */
function itemHits(p: ParticipantDto, minute: number): VictimDamageDto[] {
  const held = itemsOf(p).filter((_, i) => boughtAt(i) < minute);
  return held.flatMap((id) =>
    CHANNELS.flatMap((channel) => {
      const weight = MEASURED.channels[channel].items[id]?.weight;
      if (!weight) return [];
      const [, slot, basic, type] = channel.match(/^(-?\d)(b?)(.)$/)!;
      const amount = Math.round(weight * (0.4 + featRand() * 1.2));
      return [{ type: "OTHER", participantId: p.participantId, basic: !!basic, spellName: "", spellSlot: Number(slot), physicalDamage: type === "P" ? amount : 0, magicDamage: type === "M" ? amount : 0, trueDamage: type === "T" ? amount : 0 }];
    }),
  );
}

/** One attacker's part in a kill, as Riot lists it: a few entries, item burns filed under the Q's slot. */
function damageOf(p: ParticipantDto, role: string, amount: number): VictimDamageDto[] {
  const key = p.championName.toLowerCase();
  const style = killStyle(p.championId, role);
  const parts: [string, number, boolean, number][] = [
    [`${key}basicattack`, 64, true, style.attack],
    [`${key}passive`, 63, false, style.passive],
    [`${key}q`, 0, false, style.q],
    [`${key}w`, 1, false, style.w],
    [`${key}e`, 2, false, style.e],
    [`${key}r`, 3, false, featRand() < 0.7 ? style.r : 0],
    ["burning", 0, false, 0.5],
    ["summonerdot", 4, false, featRand() < 0.06 ? 0.4 : 0],
  ];
  const weights = parts.map(([, , , w]) => w * (0.3 + featRand() * 1.4));
  const total = weights.reduce((a, b) => a + b, 0);
  return parts.flatMap(([spellName, spellSlot, basic], i) => {
    const damage = Math.round((amount * weights[i]) / total);
    return damage > 0 ? [{ type: "OTHER", participantId: p.participantId, basic, spellName, spellSlot, physicalDamage: damage, magicDamage: 0, trueDamage: 0 }] : [];
  });
}

/** Pings per minute: a few chatty players, most of them quiet. */
const PING_RATES: [string, number][] = [
  ["onMyWayPings", 0.12],
  ["enemyMissingPings", 0.06],
  ["assistMePings", 0.05],
  ["dangerPings", 0.03],
  ["getBackPings", 0.04],
  ["pushPings", 0.02],
  ["allInPings", 0.02],
  ["enemyVisionPings", 0.015],
  ["needVisionPings", 0.01],
  ["visionClearedPings", 0.005],
  ["holdPings", 0.01],
  ["baitPings", 0.003],
  ["commandPings", 0.08],
  ["basicPings", 0.05],
  ["retreatPings", 0.02],
];

/** The counters only the recap reads: pings, killing sprees and a few challenges. */
function extraStats(o: { minutes: number; role: string; kills: number; aram: boolean; level: number; surrender: boolean }) {
  const chatty = 0.3 + extraRand() * 2.4;
  const pings = Object.fromEntries(PING_RATES.map(([key, rate]) => [key, Math.round(o.minutes * rate * chatty * (0.5 + extraRand()))]));
  return {
    ...pings,
    killingSprees: Math.floor(o.kills / 4) + (o.kills >= 2 ? xint(0, 1) : 0),
    summonerLevel: o.level,
    gameEndedInSurrender: o.surrender,
    challenges: {
      skillshotsHit: Math.round(o.minutes * (1 + extraRand() * 4)),
      skillshotsDodged: Math.round(o.minutes * (0.5 + extraRand() * 2.5)),
      scuttleCrabKills: o.role === "JUNGLE" ? xint(0, 4) : 0,
      takedownsBeforeJungleMinionSpawn: extraRand() < 0.08 ? 1 : 0,
      ...(o.aram ? {} : wardStats(o.minutes, o.role)),
      ...(o.aram ? { snowballsHit: xint(0, 12), poroExplosions: extraRand() < 0.04 ? 1 : 0 } : {}),
    },
  };
}

/** Ward fights: supports and junglers clear and guard far more wards. */
function wardStats(minutes: number, role: string) {
  const busy = role === "UTILITY" ? 3 : role === "JUNGLE" ? 1.6 : 1;
  const takedowns = Math.round(minutes * 0.12 * busy * (0.4 + extraRand()));
  return {
    wardTakedowns: takedowns,
    wardTakedownsBefore20M: Math.round(takedowns * Math.min(1, 20 / minutes) * (0.4 + extraRand() * 0.5)),
    wardsGuarded: extraRand() < 0.3 * busy ? xint(1, 3) : 0,
    unseenRecalls: xint(0, Math.round(minutes / 8)),
  };
}

/** The end-of-game stats the match page lists, roughly in line with the headline numbers. */
function detailedStats(o: { minutes: number; role: string; kills: number; damage: number; taken: number; gold: number; cs: number }) {
  const split = (total: number) => {
    const magic = between(0.05, 0.85);
    const trueShare = between(0.02, 0.12);
    const physical = Math.round(total * (1 - magic - trueShare));
    const magical = Math.round(total * magic);
    return [physical, magical, total - physical - magical] as const;
  };
  const jungle = o.role === "JUNGLE";
  const support = o.role === "UTILITY";
  const [pc, mc, tc] = split(o.damage);
  const dealt = Math.round(o.damage * between(4, 9));
  const [pd, md, td] = split(dealt);
  const [pt, mt, tt] = split(o.taken);
  const turrets = Math.round(o.minutes * between(40, 350));
  const epic = Math.round(o.minutes * (jungle ? between(300, 700) : between(0, 80)));
  const neutral = jungle ? Math.round(o.cs * 0.8) : 0;
  return {
    physicalDamageDealtToChampions: pc,
    magicDamageDealtToChampions: mc,
    trueDamageDealtToChampions: tc,
    largestCriticalStrike: o.role === "BOTTOM" ? int(400, 1600) : int(0, 300),
    totalDamageDealt: dealt,
    physicalDamageDealt: pd,
    magicDamageDealt: md,
    trueDamageDealt: td,
    damageDealtToBuildings: Math.round(turrets * 1.1),
    damageDealtToTurrets: turrets,
    damageDealtToObjectives: Math.round(turrets * 1.1) + epic,
    damageDealtToEpicMonsters: epic,
    physicalDamageTaken: pt,
    magicDamageTaken: mt,
    trueDamageTaken: tt,
    damageSelfMitigated: Math.round(o.taken * between(0.4, 1.4)),
    totalHeal: Math.round(o.minutes * between(50, 400)),
    totalHealsOnTeammates: support ? Math.round(o.minutes * between(50, 250)) : int(0, 300),
    totalDamageShieldedOnTeammates: support ? Math.round(o.minutes * between(50, 300)) : int(0, 500),
    timeCCingOthers: int(5, 60),
    totalTimeCCDealt: int(20, 400),
    largestKillingSpree: Math.min(o.kills, int(0, o.kills >= 10 ? 11 : 6)),
    longestTimeSpentLiving: int(180, Math.round(o.minutes * 60 * 0.6)),
    visionWardsBoughtInGame: int(0, support ? 10 : 4),
    goldSpent: Math.round(o.gold * between(0.85, 0.98)),
    totalAllyJungleMinionsKilled: Math.round(neutral * 0.85),
    totalEnemyJungleMinionsKilled: neutral - Math.round(neutral * 0.85),
    turretTakedowns: int(0, 6),
    turretKills: int(0, 2),
    inhibitorKills: int(0, 1),
    dragonKills: jungle ? int(0, 3) : 0,
    baronKills: jungle ? int(0, 1) : 0,
    objectivesStolen: 0,
    spell1Casts: Math.round(o.minutes * between(4, 12)),
    spell2Casts: Math.round(o.minutes * between(2, 8)),
    spell3Casts: Math.round(o.minutes * between(2, 8)),
    spell4Casts: Math.round(o.minutes * between(0.3, 1)),
    summoner1Casts: int(2, 8),
    summoner2Casts: int(2, 10),
  };
}

/** A few common rune pages per role: [primary tree, its four runes, secondary tree, its two runes]. */
const RUNE_PAGES: Record<string, [number, number[], number, number[]][]> = {
  TOP: [
    [8000, [8010, 9111, 9104, 8299], 8400, [8444, 8242]],
    [8400, [8437, 8446, 8429, 8451], 8000, [9111, 9105]],
  ],
  JUNGLE: [
    [8000, [8010, 9111, 9105, 8014], 8100, [8143, 8135]],
    [8100, [8112, 8139, 8140, 8135], 8300, [8304, 8347]],
  ],
  MIDDLE: [
    [8200, [8229, 8226, 8210, 8237], 8100, [8139, 8135]],
    [8100, [8112, 8139, 8140, 8135], 8200, [8226, 8237]],
    [8000, [8010, 9111, 9104, 8014], 8100, [8126, 8135]],
  ],
  BOTTOM: [
    [8000, [8008, 9111, 9104, 8017], 8100, [8139, 8135]],
    [8000, [8021, 9111, 9104, 8014], 8300, [8304, 8345]],
  ],
  UTILITY: [
    [8200, [8214, 8226, 8210, 8237], 8400, [8444, 8453]],
    [8400, [8439, 8446, 8463, 8451], 8300, [8345, 8347]],
    [8300, [8360, 8306, 8345, 8347], 8400, [8463, 8453]],
  ],
};

// What each rune did draws from its own sequence too.
let runeSeed = 13;
function runeRand() {
  runeSeed = (runeSeed + 0x6d2b79f5) | 0;
  let t = runeSeed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const rint = (min: number, max: number) => Math.floor(min + runeRand() * (max - min + 1));

/** The numbers of the runes that count something else than damage or healing, in Riot's order. */
const RUNE_VARS: Record<number, () => number[]> = {
  8135: () => [450, 5],
  8140: () => [rint(4, 18)],
  8210: () => [rint(4, 40)],
  8226: () => [250, rint(200, 1500)],
  8242: () => [rint(40, 240)],
  8304: () => [rint(8, 11), rint(0, 5), 0],
  8306: () => [rint(0, 5)],
  8345: () => [3, 0, rint(80, 350)],
  8347: () => [0],
  8360: () => [rint(3, 12)],
  8429: () => [rint(40, 65), rint(9, 16), rint(9, 12)],
  9104: () => [rint(9, 14), rint(0, 5) * 10],
  9105: () => [rint(9, 14), rint(0, 5) * 10],
  9111: () => [rint(200, 2200), rint(2, 28) * 20],
};
function withVars(perk: number) {
  // Lethal Tempo has its damage twice, and the healing and shielding runes both of theirs.
  const [var1, var2 = 0, var3 = 0] = RUNE_VARS[perk]?.() ?? (perk === 8008 ? Array(2).fill(rint(200, 1800)) : [rint(300, 2400), [8214, 8437, 8439, 8453].includes(perk) ? rint(200, 1500) : 0]);
  return { perk, var1, var2, var3 };
}

function runePage(role: string) {
  const [primary, runes, sub, subRunes] = pick(RUNE_PAGES[role] ?? RUNE_PAGES.MIDDLE);
  return {
    styles: [
      { description: "primaryStyle", style: primary, selections: runes.map(withVars) },
      { description: "subStyle", style: sub, selections: subRunes.map(withVars) },
    ],
    statPerks: { offense: pick([5008, 5005, 5007]), flex: pick([5008, 5010, 5001]), defense: pick([5011, 5013, 5001]) },
  };
}

type Building = { type: "TOWER_BUILDING" | "INHIBITOR_BUILDING"; tower?: string; x: number; y: number };
const tower = (kind: string, x: number, y: number): Building => ({ type: "TOWER_BUILDING", tower: kind, x, y });
const inhibitor = (x: number, y: number): Building => ({ type: "INHIBITOR_BUILDING", x, y });
/** Summoner's Rift buildings by owning team and lane, in the order they fall, at their map positions. */
const BUILDINGS: Record<number, Record<string, Building[]>> = {
  100: {
    TOP_LANE: [tower("OUTER_TURRET", 981, 10441), tower("INNER_TURRET", 1512, 6699), tower("BASE_TURRET", 1169, 4287), inhibitor(1171, 3571)],
    MID_LANE: [tower("OUTER_TURRET", 5846, 6396), tower("INNER_TURRET", 5048, 4812), tower("BASE_TURRET", 3651, 3696), inhibitor(3203, 3208)],
    BOT_LANE: [tower("OUTER_TURRET", 10504, 1029), tower("INNER_TURRET", 6919, 1483), tower("BASE_TURRET", 4281, 1253), inhibitor(3452, 1236)],
  },
  200: {
    TOP_LANE: [tower("OUTER_TURRET", 4318, 13875), tower("INNER_TURRET", 7943, 13411), tower("BASE_TURRET", 10481, 13650), inhibitor(11261, 13676)],
    MID_LANE: [tower("OUTER_TURRET", 8955, 8510), tower("INNER_TURRET", 9767, 10113), tower("BASE_TURRET", 11134, 11207), inhibitor(11598, 11667)],
    BOT_LANE: [tower("OUTER_TURRET", 13866, 4505), tower("INNER_TURRET", 13327, 8226), tower("BASE_TURRET", 13624, 10572), inhibitor(13604, 11316)],
  },
};
const DRAGON_PIT = { x: 9866, y: 4414 };
const BARON_PIT = { x: 5007, y: 10471 };
const int = (min: number, max: number) => Math.floor(between(min, max + 1));
const pick = <T>(list: readonly T[]) => list[Math.floor(rand() * list.length)];
function weighted<T>(entries: [T, number][]): T {
  let r = rand() * entries.reduce((s, [, w]) => s + w, 0);
  for (const [value, w] of entries) if ((r -= w) <= 0) return value;
  return entries[entries.length - 1][0];
}

const ROLES = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"] as const;
type Role = (typeof ROLES)[number];

interface DemoAccount {
  puuid: string;
  gameName: string;
  /** Order of addition; also picks the palette color and the profile icon. */
  order: number;
  /** The admin's note, to show what notes look like. */
  note: string;
  roles: [Role, number][];
  pool: Partial<Record<Role, [string, number, number][]>>; // [champion key, weight, base win rate]
  ladder: number;
  wins: number;
  losses: number;
  perDay: number;
}

const DEMO: DemoAccount[] = [
  {
    puuid: "demo-puuid-mid",
    gameName: "Demo Mid",
    order: 1,
    note: "Main account.",
    roles: [["MIDDLE", 7], ["TOP", 2], ["UTILITY", 1]],
    pool: {
      MIDDLE: [["Ahri", 6, 0.56], ["Syndra", 4, 0.52], ["Viktor", 3, 0.49], ["Yasuo", 2, 0.44], ["Orianna", 2, 0.53]],
      TOP: [["Gnar", 3, 0.5], ["Jax", 2, 0.47]],
      UTILITY: [["Lux", 1, 0.51]],
    },
    ladder: 1260,
    wins: 0,
    losses: 0,
    perDay: 0.75,
  },
  {
    puuid: "demo-puuid-jungle",
    gameName: "Demo Jungle",
    order: 2,
    note: "Plays ranked only, mostly evenings.",
    roles: [["JUNGLE", 8], ["TOP", 1]],
    pool: {
      JUNGLE: [["LeeSin", 5, 0.51], ["Viego", 4, 0.54], ["Kayn", 3, 0.5], ["Nidalee", 1, 0.42], ["Vi", 3, 0.55]],
      TOP: [["Darius", 2, 0.52]],
    },
    ladder: 1720,
    wins: 0,
    losses: 0,
    perDay: 0.55,
  },
  {
    puuid: "demo-puuid-support",
    gameName: "Demo Support",
    order: 3,
    note: "",
    roles: [["UTILITY", 6], ["BOTTOM", 4]],
    pool: {
      UTILITY: [["Thresh", 5, 0.53], ["Nautilus", 4, 0.55], ["Lulu", 2, 0.5], ["Pyke", 2, 0.46]],
      BOTTOM: [["Jinx", 4, 0.52], ["Ezreal", 3, 0.48], ["Kaisa", 2, 0.5]],
    },
    ladder: 860,
    wins: 0,
    losses: 0,
    perDay: 0.5,
  },
];

const FRIENDS = [
  { puuid: "demo-friend-1", name: "Baguette Gank", tag: "EUW" },
  { puuid: "demo-friend-2", name: "Raclette Enjoyer", tag: "4242" },
  { puuid: "demo-friend-3", name: "Le Croissant", tag: "FR1" },
];
const NAMES = ["Shadow", "Nova", "Kiwi", "Orbit", "Pixel", "Tempo", "Vortex", "Maple", "Echo", "Frost", "Blaze", "Lumen", "Rogue", "Zephyr", "Cobalt", "Mochi", "Atlas", "Raven", "Sable", "Quartz"];

function fromLadder(value: number) {
  const v = Math.max(0, value);
  if (v >= 2800) return { tier: "MASTER", rank: "I", lp: v - 2800 };
  return { tier: TIERS[Math.floor(v / 400)], rank: ["IV", "III", "II", "I"][Math.floor((v % 400) / 100)], lp: v % 100 };
}

/** Rough lane coordinates on Summoner's Rift (map is ~0-14900 on both axes). */
function spot(role: Role, t: number): { x: number; y: number } {
  const n = () => between(-700, 700);
  const late = t > 15 * 60_000 && rand() < 0.5;
  if (late) return { x: Math.round(between(4000, 11000) + n()), y: Math.round(between(4000, 11000) + n()) };
  switch (role) {
    case "TOP":
      return rand() < 0.5 ? { x: Math.round(1500 + n()), y: Math.round(between(7000, 13000)) } : { x: Math.round(between(2000, 8000)), y: Math.round(13300 + n()) };
    case "MIDDLE": {
      const k = between(0.3, 0.7);
      return { x: Math.round(14800 * k + n()), y: Math.round(14800 * k + n()) };
    }
    case "BOTTOM":
    case "UTILITY":
      return rand() < 0.5 ? { x: Math.round(between(7000, 13000)), y: Math.round(1500 + n()) } : { x: Math.round(13300 + n()), y: Math.round(between(2000, 8000)) };
    case "JUNGLE":
      return { x: Math.round(between(2500, 12500)), y: Math.round(between(2500, 12500)) };
  }
}

async function main() {
  if (!env.demo) throw new Error("Run the generator with DEMO=1 so it writes data/demo.sqlite, never your real database.");
  for (const suffix of ["", "-wal", "-shm"]) rmSync(env.dbPath + suffix, { force: true });
  const db = openDb(env.dbPath);
  const statics = await new StaticData(env.dataDir).get();
  if (!statics) throw new Error("The demo needs Data Dragon once (champion and item ids): check your connection.");

  const championIdByKey = new Map(Object.entries(statics.champions).map(([id, c]) => [c.key, Number(id)]));
  const allChampions = [...championIdByKey.values()];
  const legendaries = Object.entries(statics.items)
    .filter(([id, i]) => i.gold >= 2600 && i.gold <= 3400 && Number(id) < 10000)
    .map(([id]) => Number(id));
  const bootsFound = Object.entries(statics.items)
    .filter(([id, i]) => /Boots|Greaves|Treads|Shoes/.test(i.name) && i.gold >= 900 && i.gold <= 1300 && Number(id) < 10000)
    .map(([id]) => Number(id));
  const boots = bootsFound.length ? bootsFound : [3006, 3009, 3020, 3047, 3111, 3158];
  const [major, minor] = statics.version.split(".").map(Number);

  const now = Date.now();
  const DAYS = 240;
  type Plan = { start: number; players: DemoAccount[]; sessionIndex: number };
  const plans: Plan[] = [];

  for (const account of DEMO) {
    for (let d = DAYS; d >= 0; d--) {
      const day = new Date(now - d * 86_400_000);
      const weekend = day.getDay() === 0 || day.getDay() === 6;
      if (rand() > account.perDay * (weekend ? 1.3 : 0.9)) continue;
      day.setHours(weekend ? int(14, 21) : int(18, 22), int(0, 59), 0, 0);
      let t = day.getTime();
      const games = weighted([[1, 2], [2, 4], [3, 4], [4, 3], [5, 2], [6, 1], [8, 0.5]] as [number, number][]);
      for (let i = 0; i < games && t < now - 3_600_000; i++) {
        plans.push({ start: t, players: [account], sessionIndex: i });
        t += int(24, 38) * 60_000 + int(3, 9) * 60_000;
      }
    }
  }
  // The mid and support mains sometimes duo: merge some of their games into one.
  plans.sort((a, b) => a.start - b.start);
  for (let i = 0; i < plans.length - 1; i++) {
    const [a, b] = [plans[i], plans[i + 1]];
    if (a.players[0] !== b.players[0] && Math.abs(a.start - b.start) < 20 * 60_000 && rand() < 0.6 && a.players.length === 1 && b.players.length === 1) {
      a.players.push(b.players[0]);
      plans.splice(i + 1, 1);
    }
  }

  let gameCounter = 7_100_000_000;
  /** Each tracked account's summoner level, in 40ths: one level every 40 games. */
  const levels = new Map<string, number>();
  for (const plan of plans) {
    gameCounter += int(3000, 90000);
    const matchId = `EUW1_${gameCounter}`;
    const queueId = weighted<number>([[420, plan.players.length > 1 ? 30 : 60], [440, 15], [450, 15], [490, 10]]);
    const isRanked = queueId === 420 || queueId === 440;
    const aram = queueId === 450;
    const durationS = aram ? int(15 * 60, 24 * 60) : rand() < 0.1 ? int(15 * 60, 17 * 60) : int(19 * 60, 38 * 60);
    const minutes = Math.floor(durationS / 60);
    const daysAgo = (now - plan.start) / 86_400_000;
    const gameVersion = `${major}.${Math.max(1, minor - Math.floor(daysAgo / 14))}.${int(100, 700)}.${int(1000, 9999)}`;

    // Assign roles: tracked players first, then fill.
    const roles = new Map<DemoAccount, Role>();
    for (const p of plan.players) {
      let role = weighted(p.roles);
      while ([...roles.values()].includes(role)) role = pick(ROLES);
      roles.set(p, role);
    }
    const lead = plan.players[0];
    const leadRole = roles.get(lead)!;
    const [leadChampionKey, , baseWr] = weighted((lead.pool[leadRole] ?? lead.pool[lead.roles[0][0]]!).map((c) => [c, c[1]] as [[string, number, number], number]));
    const tilt = plan.sessionIndex >= 3 ? 0.06 * (plan.sessionIndex - 2) : 0;
    const win = rand() < baseWr - tilt + (plan.players.length > 1 ? 0.04 : 0);
    const winningTeam = win ? 100 : 200;

    const used = new Set<number>();
    const champ = (key?: string) => {
      let id = key ? championIdByKey.get(key) : undefined;
      if (!id || used.has(id)) do id = pick(allChampions); while (used.has(id));
      used.add(id);
      return id;
    };

    const participantsDto: ParticipantDto[] = [];
    const roleOf = new Map<number, Role>();
    const friend = rand() < 0.35 ? pick(FRIENDS) : null;
    for (let pid = 1; pid <= 10; pid++) {
      const teamId = pid <= 5 ? 100 : 200;
      const role = ROLES[(pid - 1) % 5];
      const tracked = teamId === 100 ? [...roles.entries()].find(([, r]) => r === role)?.[0] : undefined;
      let championKey: string | undefined;
      if (tracked) {
        const pool = tracked.pool[role] ?? Object.values(tracked.pool)[0]!;
        championKey = tracked === lead ? leadChampionKey : weighted(pool.map((c) => [c[0], c[1]] as [string, number]));
      }
      const isFriend = !tracked && friend && teamId === 100 && pid === 1 + ROLES.findIndex((r) => ![...roles.values()].includes(r));
      const won = teamId === winningTeam;
      const skill = (won ? 1.25 : 0.8) * between(0.7, 1.3);
      const kills = Math.round(between(0, aram ? 14 : 10) * skill * (role === "UTILITY" ? 0.35 : 1));
      const deaths = Math.round(between(1, aram ? 12 : 9) / skill);
      const assists = Math.round(between(2, aram ? 30 : 16) * skill * (role === "UTILITY" ? 1.5 : 1));
      const csPerMin = aram ? between(2, 4) : role === "UTILITY" ? between(0.8, 1.6) : role === "JUNGLE" ? between(4.8, 6.5) : between(6, 8.8);
      const cs = Math.round(csPerMin * minutes * (won ? 1.05 : 0.95));
      const gold = Math.round((minutes * between(330, 430) + kills * 300) * (role === "UTILITY" ? 0.7 : 1));
      const damage = Math.round(minutes * between(450, 1000) * skill * (role === "UTILITY" ? 0.5 : 1));
      const taken = Math.round(minutes * between(500, 1100));
      const items = [pick(boots), ...Array.from({ length: Math.min(5, Math.floor(minutes / 7)) }, () => pick(legendaries))];
      while (items.length < 6) items.push(0);
      const championId = champ(championKey);
      roleOf.set(pid, role);
      const name = tracked
        ? { puuid: tracked.puuid, name: tracked.gameName, tag: "DEMO" }
        : isFriend && friend
          ? friend
          : { puuid: `demo-random-${gameCounter}-${pid}`, name: `${pick(NAMES)}${int(1, 999)}`, tag: pick(["EUW", "EUW1", "FR", "0001"]) };

      participantsDto.push({
        participantId: pid,
        puuid: name.puuid,
        riotIdGameName: name.name,
        riotIdTagline: name.tag,
        teamId,
        win: won,
        championId,
        championName: statics.champions[championId]?.key ?? "",
        champLevel: Math.min(18, Math.round(minutes / 2 + between(0, 4))),
        teamPosition: aram ? "" : role,
        individualPosition: aram ? "Invalid" : role,
        kills,
        deaths,
        assists,
        totalMinionsKilled: role === "JUNGLE" ? Math.round(cs * 0.2) : cs,
        neutralMinionsKilled: role === "JUNGLE" ? Math.round(cs * 0.8) : 0,
        goldEarned: gold,
        totalDamageDealtToChampions: damage,
        totalDamageTaken: taken,
        visionScore: Math.round(minutes * (role === "UTILITY" ? between(1.8, 3) : between(0.4, 1.2))),
        wardsPlaced: Math.round(minutes * (role === "UTILITY" ? between(0.8, 1.4) : between(0.2, 0.5))),
        wardsKilled: Math.round(minutes * between(0.05, 0.4)),
        detectorWardsPlaced: int(0, role === "UTILITY" ? 8 : 3),
        largestMultiKill: kills >= 3 ? weighted([[1, 3], [2, 4], [3, 1.5], [4, 0.4], [5, 0.12]]) : Math.min(kills, 1),
        pentaKills: 0,
        totalTimeSpentDead: deaths * int(15, 40),
        firstBloodKill: false,
        gameEndedInEarlySurrender: false,
        item0: items[0],
        item1: items[1],
        item2: items[2],
        item3: items[3],
        item4: items[4],
        item5: items[5],
        item6: 3340,
        summoner1Id: 4,
        summoner2Id: role === "JUNGLE" ? 11 : role === "TOP" ? 12 : role === "UTILITY" ? 3 : role === "BOTTOM" ? 7 : 14,
        perks: runePage(role),
        challenges: { soloKills: int(0, Math.max(0, kills - 2)), controlWardsPlaced: int(0, 6) },
        ...detailedStats({ minutes, role, kills, damage, taken, gold, cs }),
      });
    }
    const surrender = !aram && (durationS < 17 * 60 + 1 || extraRand() < 0.12);
    for (const p of participantsDto) {
      const own = p.puuid.startsWith("demo-puuid-");
      if (own) levels.set(p.puuid, (levels.get(p.puuid) ?? 150 * 40) + 1);
      const level = own ? Math.floor(levels.get(p.puuid)! / 40) : xint(30, 700);
      const minutesPlayed = Math.floor(durationS / 60);
      const extra = extraStats({ minutes: minutesPlayed, role: roleOf.get(p.participantId) ?? "", kills: p.kills, aram, level, surrender });
      Object.assign(p, { ...extra, challenges: { ...p.challenges, ...extra.challenges } });
      Object.assign(p.challenges!, featStats({ minutes: minutesPlayed, role: roleOf.get(p.participantId) ?? "", kills: p.kills, assists: p.assists, multi: p.largestMultiKill, aram, win: p.win, streak: Number(p.largestKillingSpree ?? 0) }));
      p.itemsPurchased = fint(12, 28);
      p.championTransform = p.championName === "Kayn" && minutesPlayed > 12 ? (featRand() < 0.6 ? 1 : 2) : 0;
      if (p.largestMultiKill === 5) p.pentaKills = 1;
      // The biggest one is also a double; any other needs two more kills.
      p.doubleKills = p.largestMultiKill >= 2 ? Math.min(int(1, 3), 1 + Math.floor((p.kills - p.largestMultiKill) / 2)) : 0;
      p.tripleKills = p.largestMultiKill >= 3 ? 1 : 0;
      p.quadraKills = p.largestMultiKill >= 4 ? 1 : 0;
    }
    const fb = pick(participantsDto.filter((p) => p.kills > 0));
    if (fb) fb.firstBloodKill = true;

    // Role quests: completed between 9 and 16 minutes when the game lasts that long (see ingest/quests.ts).
    const questAt = new Map<number, number>();
    if (!aram) {
      for (const p of participantsDto) {
        const at = int(540, 960) * 1000;
        const done = at < durationS * 1000 - 60_000;
        if (done) questAt.set(p.participantId, at);
        switch (roleOf.get(p.participantId)) {
          case "TOP":
            p.roleBoundItem = done ? pick([1220, 1221]) : 1200;
            break;
          case "JUNGLE":
            p.roleBoundItem = done ? 1209 : 1204;
            break;
          case "MIDDLE":
            p.roleBoundItem = done ? 1206 : 1201;
            break;
          case "BOTTOM":
            // The bot lane reward moves the boots into the quest slot.
            p.roleBoundItem = done ? p.item0 : 1202;
            if (done) p.item0 = 0;
            break;
          case "UTILITY":
            p.roleBoundItem = 2055;
            p.item1 = done ? 3869 : 3865;
            break;
        }
      }
    }

    const teamKills = (team: number) => participantsDto.filter((p) => p.teamId === team).reduce((s, p) => s + p.kills, 0);
    const start = plan.start;
    const match: MatchDto = {
      metadata: { matchId, participants: participantsDto.map((p) => p.puuid) },
      info: {
        gameCreation: start - 60_000,
        gameStartTimestamp: start,
        gameEndTimestamp: start + durationS * 1000,
        gameDuration: durationS,
        gameMode: aram ? "ARAM" : "CLASSIC",
        gameType: "MATCHED_GAME",
        gameVersion,
        mapId: aram ? 12 : 11,
        platformId: "EUW1",
        queueId,
        participants: participantsDto,
        teams: [100, 200].map((teamId) => {
          const won = teamId === winningTeam;
          return {
            teamId,
            win: won,
            bans: Array.from({ length: 5 }, (_, i) => ({ championId: pick(allChampions), pickTurn: i + 1 })),
            objectives: {
              baron: { first: won, kills: won ? int(0, 2) : int(0, 1) },
              dragon: { first: won, kills: won ? int(2, 4) : int(0, 2) },
              riftHerald: { first: won, kills: int(0, 1) },
              horde: { first: won, kills: int(0, 3) },
              atakhan: { first: false, kills: int(0, 1) },
              tower: { first: won, kills: won ? int(6, 11) : int(1, 5) },
              inhibitor: { first: won, kills: won ? int(1, 3) : 0 },
              champion: { first: won, kills: teamKills(teamId) },
            },
          };
        }),
      },
    };

    // Timeline: per-minute frames that land on the final numbers, plus kill / item / skill / objective events.
    const frames: TimelineDto["info"]["frames"] = [];
    const killEvents: TimelineEventDto[] = [];
    const buildingsLost = new Map<string, number>();
    for (const victim of participantsDto) {
      const enemies = participantsDto.filter((p) => p.teamId !== victim.teamId);
      for (let d = 0; d < victim.deaths; d++) {
        const killer = weighted(enemies.map((e) => [e, e.kills + 0.2] as [ParticipantDto, number]));
        const t = int(90_000, durationS * 1000 - 5_000);
        const allies = enemies.filter((e) => e !== killer && rand() < 0.3).map((e) => e.participantId);
        const health = 700 + (t / 60_000) * 65;
        const share = allies.length ? 0.6 : 1;
        const received = enemies.flatMap((e) => {
          const part = e === killer ? share : allies.includes(e.participantId) ? (1 - share) / allies.length : 0;
          return part ? [...damageOf(e, roleOf.get(e.participantId)!, health * part), ...itemHits(e, t / 60_000)] : [];
        });
        if (!aram && featRand() < 0.12) received.push({ type: "TOWER", participantId: 0, basic: true, spellName: "turretbasicattack", spellSlot: 46, physicalDamage: fint(150, 600), magicDamage: 0, trueDamage: 0 });
        killEvents.push({
          type: "CHAMPION_KILL",
          timestamp: t,
          killerId: killer.participantId,
          victimId: victim.participantId,
          assistingParticipantIds: allies,
          victimDamageReceived: received,
          position: spot(roleOf.get(victim.participantId)!, t),
        });
      }
    }
    for (let minute = 0; minute <= minutes; minute++) {
      const ratio = minute / minutes;
      const participantFrames: TimelineDto["info"]["frames"][number]["participantFrames"] = {};
      for (const p of participantsDto) {
        const curve = Math.pow(ratio, 1.08) * between(0.96, 1.04);
        participantFrames[String(p.participantId)] = {
          participantId: p.participantId,
          totalGold: Math.round(500 + (p.goldEarned - 500) * Math.min(1, curve)),
          currentGold: int(0, 1200),
          xp: Math.round(minute * minute * 12 + minute * 380 * (p.win ? 1.05 : 0.95)),
          level: Math.min(18, 1 + Math.floor(minute / 2)),
          minionsKilled: Math.round(p.totalMinionsKilled * Math.min(1, curve)),
          jungleMinionsKilled: Math.round(p.neutralMinionsKilled * Math.min(1, curve)),
          position: spot(roleOf.get(p.participantId)!, minute * 60_000),
        };
      }
      const windowStart = minute * 60_000;
      const events: TimelineEventDto[] = killEvents.filter((e) => e.timestamp >= windowStart && e.timestamp < windowStart + 60_000);
      if (minute === 0) {
        for (const p of participantsDto) {
          events.push({ type: "ITEM_PURCHASED", timestamp: int(1000, 20000), participantId: p.participantId, itemId: 1055 });
          events.push({ type: "ITEM_PURCHASED", timestamp: int(1000, 20000), participantId: p.participantId, itemId: 2003 });
        }
      }
      for (const p of participantsDto) {
        const level = Math.min(18, 1 + Math.floor(minute / 2) + (minute === 0 ? 0 : 0));
        if (minute % 2 === 0 && level <= 18 && minute > 0) {
          const slot = [6, 11, 16].includes(level) ? 4 : ((level - 1) % 3) + 1;
          events.push({ type: "SKILL_LEVEL_UP", timestamp: windowStart + int(0, 59_000), participantId: p.participantId, skillSlot: slot, levelUpType: "NORMAL" });
        }
        const qa = questAt.get(p.participantId);
        if (qa !== undefined && qa >= windowStart && qa < windowStart + 60_000) {
          const questItem = { TOP: 1200, JUNGLE: 1204, MIDDLE: 1201, BOTTOM: 1202, UTILITY: 3866 }[roleOf.get(p.participantId)!];
          events.push({ type: "ITEM_DESTROYED", timestamp: qa, participantId: p.participantId, itemId: questItem });
        }
        itemsOf(p).forEach((itemId, i) => {
          if (minute === Math.min(minutes, boughtAt(i))) events.push({ type: "ITEM_PURCHASED", timestamp: windowStart + int(0, 59_000), participantId: p.participantId, itemId });
        });
      }
      if (!aram && [7, 13, 19, 25, 31].includes(minute)) {
        const team = rand() < 0.6 ? winningTeam : 300 - winningTeam;
        events.push({ type: "ELITE_MONSTER_KILL", timestamp: windowStart + 20_000, monsterType: "DRAGON", monsterSubType: pick(["FIRE_DRAGON", "WATER_DRAGON", "EARTH_DRAGON", "AIR_DRAGON", "HEXTECH_DRAGON", "CHEMTECH_DRAGON"]), killerTeamId: team, killerId: team === 100 ? 2 : 7, position: DRAGON_PIT });
      }
      if (!aram && minute === 22) events.push({ type: "ELITE_MONSTER_KILL", timestamp: windowStart + 30_000, monsterType: "BARON_NASHOR", killerTeamId: winningTeam, killerId: winningTeam === 100 ? 2 : 7, position: BARON_PIT });
      if (!aram && minute > 12 && minute % 4 === 0) {
        // The losing side loses more buildings; each lane falls outer tower first.
        const owner = rand() < 0.7 ? 300 - winningTeam : winningTeam;
        const lane = pick(["TOP_LANE", "MID_LANE", "BOT_LANE"]);
        const fallen = buildingsLost.get(`${owner}:${lane}`) ?? 0;
        const building = BUILDINGS[owner][lane][fallen];
        if (building) {
          buildingsLost.set(`${owner}:${lane}`, fallen + 1);
          events.push({
            type: "BUILDING_KILL",
            timestamp: windowStart + 40_000,
            buildingType: building.type,
            laneType: lane,
            towerType: building.tower,
            teamId: owner,
            killerId: rand() < 0.2 ? 0 : owner === 100 ? int(6, 10) : int(1, 5),
            position: { x: building.x, y: building.y },
          });
        }
      }
      events.sort((a, b) => a.timestamp - b.timestamp);
      frames.push({ timestamp: windowStart, participantFrames, events });
    }
    const timeline: TimelineDto = {
      metadata: { matchId },
      info: { frameInterval: 60_000, frames, participants: participantsDto.map((p) => ({ participantId: p.participantId, puuid: p.puuid })) },
    };

    storeMatch(db, match, timeline);

    if (isRanked) {
      for (const player of plan.players) {
        if (queueId !== 420 && player !== lead) continue;
        const queueType = queueId === 420 ? "RANKED_SOLO_5x5" : "RANKED_FLEX_SR";
        if (queueType === "RANKED_SOLO_5x5") {
          player.ladder += win ? int(16, 24) : -int(16, 24);
          if (win) player.wins++;
          else player.losses++;
          const r = fromLadder(player.ladder);
          recordRank(db, player.puuid, [{ queueType, tier: r.tier, rank: r.rank, leaguePoints: r.lp, wins: player.wins, losses: player.losses, hotStreak: false }], {
            afterMatch: true,
            now: start + durationS * 1000 + 60_000,
          });
        }
      }
      // Only the last two months: older games show the button that asks for today's ranks.
      const end = start + durationS * 1000;
      if (end > now - 60 * 86_400_000) {
        for (const { puuid } of participantsDto) {
          const own = plan.players.find((p) => p.puuid === puuid);
          const h = Number(Bun.hash(`${matchId}:${puuid}`) % 1000n);
          const r = fromLadder(own?.ladder ?? lead.ladder - 180 + Math.floor(h * 0.36));
          const unranked = !own && h % 9 === 0;
          const entry = { queueType: queueId === 420 ? "RANKED_SOLO_5x5" : "RANKED_FLEX_SR", tier: r.tier, rank: r.rank, leaguePoints: r.lp, hotStreak: false };
          saveGameRank(db, matchId, puuid, unranked ? [] : [{ ...entry, wins: own?.wins ?? 20 + (h % 90), losses: own?.losses ?? 20 + (h % 83) }], end + 180_000);
        }
      }
    }
  }

  for (const a of DEMO) {
    db.insert(accounts)
      .values({
        puuid: a.puuid,
        gameName: a.gameName,
        tagLine: "DEMO",
        platform: "euw1",
        profileIconId: [588, 4568, 5370][a.order - 1],
        summonerLevel: int(180, 520),
        color: `s${a.order}`,
        note: a.note,
        addedAt: now - DAYS * 86_400_000 + a.order,
        lastSyncAt: now,
        backfillDone: true,
      })
      .run();
    const rows = db.$client
      .query("SELECT champion_id, COUNT(*) AS n, MAX(m.game_start) AS last FROM participants p JOIN matches m USING (match_id) WHERE puuid = ? GROUP BY champion_id")
      .all(a.puuid) as { champion_id: number; n: number; last: number }[];
    for (const r of rows) {
      const points = r.n * int(700, 1100) + int(0, 30000);
      db.insert(mastery).values({ puuid: a.puuid, championId: r.champion_id, level: Math.max(1, Math.floor(points / 12000)), points, lastPlayTime: r.last, ...demoSeason(r.n), updatedAt: now }).run();
    }
  }

  const total = (db.$client.query("SELECT COUNT(*) AS n FROM matches").get() as { n: number }).n;
  markExtracted(db);
  console.log(`[demo] ${total} games written to ${env.dbPath}`);
  db.$client.close();
}

await main();
