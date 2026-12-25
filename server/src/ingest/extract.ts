import { ARENA_MODE, PINGS, type ParticipantExtras, type Ping, type TimelineDetail } from "@los/shared";
import type { itemBuys, killEvents, matches, participants, teams } from "../db/schema.ts";
import type { MatchDto, ParticipantDto, TimelineDto, TimelineEventDto } from "../riot/types.ts";
import { damageAroundKills, featsOf, teamOf } from "./feats.ts";
import { itemDamage } from "./itemDamage.ts";
import { questOf } from "./quests.ts";

type MatchRow = Omit<typeof matches.$inferInsert, "raw" | "timelineRaw" | "fetchedAt">;
type ParticipantRow = typeof participants.$inferInsert;
type TeamRow = typeof teams.$inferInsert;
type KillRow = Omit<typeof killEvents.$inferInsert, "id">;
type ItemBuyRow = typeof itemBuys.$inferInsert;

export interface Extracted {
  match: MatchRow;
  participants: ParticipantRow[];
  teams: TeamRow[];
  kills: KillRow[];
  itemBuys: ItemBuyRow[];
}

export interface Purchase {
  t: number;
  itemId: number;
  sold: boolean;
}

/** Each participant's purchases in order: an undone purchase is removed, a sold item is flagged (and unflagged if the sale is undone). */
export function purchasesOf(events: TimelineEventDto[]): Map<number, Purchase[]> {
  const byPlayer = new Map<number, Purchase[]>();
  const list = (pid: number) => byPlayer.get(pid) ?? byPlayer.set(pid, []).get(pid)!;
  for (const e of events) {
    const pid = e.participantId ?? 0;
    if (!pid) continue;
    switch (e.type) {
      case "ITEM_PURCHASED":
        if (e.itemId) list(pid).push({ t: e.timestamp, itemId: e.itemId, sold: false });
        break;
      case "ITEM_SOLD": {
        const bought = list(pid).findLast((b) => b.itemId === e.itemId && !b.sold);
        if (bought) bought.sold = true;
        break;
      }
      case "ITEM_UNDO": {
        const buys = list(pid);
        if (e.beforeId && !e.afterId) {
          // Undoing a purchase: beforeId is the item that was bought.
          const index = buys.findLastIndex((b) => b.itemId === e.beforeId);
          if (index >= 0) buys.splice(index, 1);
        } else if (!e.beforeId && e.afterId) {
          // Undoing a sale: the item is back in the inventory.
          const sold = buys.findLast((b) => b.itemId === e.afterId && b.sold);
          if (sold) sold.sold = false;
        }
        break;
      }
    }
  }
  return byPlayer;
}

/** A game that ended in a remake vote, or too short to count. */
const REMAKE_MAX_SECONDS = 300;

/** Before patch 11.20 gameDuration was in milliseconds; gameEndTimestamp appeared with the switch to seconds. */
export function durationSeconds(info: MatchDto["info"]): number {
  return info.gameEndTimestamp ? info.gameDuration : Math.round(info.gameDuration / 1000);
}

export function patchOf(gameVersion: string): string {
  return gameVersion.split(".").slice(0, 2).join(".");
}

function positionOf(p: ParticipantDto): string {
  const position = p.teamPosition || p.individualPosition || "";
  return position === "Invalid" ? "" : position;
}

function frameAt(timeline: TimelineDto | undefined, minute: number) {
  const frames = timeline?.info.frames;
  if (!frames) return undefined;
  const interval = timeline.info.frameInterval || 60_000;
  return frames[Math.round((minute * 60_000) / interval)];
}

const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
/** A rune's numbers, without the zeros it ends with; empty when Riot sent none. */
const varsOf = (s: { var1?: number; var2?: number; var3?: number }) => (s.var1 === undefined ? [] : s.var3 ? [s.var1, s.var2 ?? 0, s.var3] : s.var2 ? [s.var1, s.var2] : [s.var1]);
/** Null when Riot sent neither. */
const sum = (a: unknown, b: unknown) => (num(a) === undefined && num(b) === undefined ? null : (num(a) ?? 0) + (num(b) ?? 0));
const diff = (a: unknown, b: unknown) => {
  const x = num(a), y = num(b);
  return x !== undefined && y !== undefined ? x - y : undefined;
};

/** Several counters at once, or nothing when Riot left one out. */
function counters<T extends number[]>(p: ParticipantDto, ...keys: string[]): T | undefined {
  const values = keys.map((k) => num(p[k]));
  return values.every((v) => v !== undefined) ? (values as T) : undefined;
}

/** The recap's facts for one player, keeping only what Riot sent for this game. */
export function extrasOf(p: ParticipantDto, opponent?: ParticipantDto): ParticipantExtras {
  const c = p.challenges ?? {};
  const pings: Partial<Record<Ping, number>> = {};
  for (const ping of PINGS) {
    const v = num(p[`${ping}Pings`]);
    if (v !== undefined) pings[ping] = v;
  }
  const summoners = counters<[number, number]>(p, "summoner1Casts", "summoner2Casts");
  const extras: ParticipantExtras = {
    pings: Object.keys(pings).length ? pings : undefined,
    multikills: counters(p, "doubleKills", "tripleKills", "quadraKills", "pentaKills"),
    killingSprees: num(p.killingSprees),
    damageByType: counters(p, "physicalDamageDealtToChampions", "magicDamageDealtToChampions", "trueDamageDealtToChampions"),
    goldSpent: num(p.goldSpent),
    casts: counters(p, "spell1Casts", "spell2Casts", "spell3Casts", "spell4Casts"),
    summonerCasts: summoners && summoners[0] + summoners[1],
    skillshotsHit: num(c.skillshotsHit),
    skillshotsDodged: num(c.skillshotsDodged),
    scuttles: num(c.scuttleCrabKills),
    earlyTakedowns: num(c.takedownsBeforeJungleMinionSpawn),
    snowballsHit: num(c.snowballsHit),
    poros: num(c.poroExplosions),
    summonerLevel: num(p.summonerLevel),
    surrender: typeof p.gameEndedInSurrender === "boolean" ? p.gameEndedInSurrender : undefined,
    controlWardsBought: num(p.visionWardsBoughtInGame),
    wardTakedowns: num(c.wardTakedowns),
    wardTakedownsEarly: num(c.wardTakedownsBefore20M),
    wardsGuarded: num(c.wardsGuarded),
    unseenRecalls: num(c.unseenRecalls),
    visionDiff: opponent ? diff(p.visionScore, opponent.visionScore) : undefined,
  };
  return Object.fromEntries(Object.entries(extras).filter(([, v]) => v !== undefined)) as ParticipantExtras;
}

const AUGMENT_SLOTS = [1, 2, 3, 4, 5, 6].map((n) => `playerAugment${n}`);

/**
 * Arena's teams, one row each. Riot's own two only tell the winners from the others, under numbers (100 and 0) that miss
 * the losing players' (200), and hold everyone's bans, which are left to the raw game.
 */
function arenaTeams(matchId: string, participants: ParticipantDto[]): TeamRow[] {
  return [...Map.groupBy(participants, teamOf)].map(([teamId, players]) => ({
    matchId,
    teamId,
    win: players[0].win,
    bans: [],
    baron: 0,
    dragon: 0,
    riftHerald: 0,
    horde: 0,
    atakhan: 0,
    tower: 0,
    inhibitor: 0,
    champion: players.reduce((s, p) => s + p.kills, 0),
  }));
}

export function extract(match: MatchDto, timeline?: TimelineDto): Extracted {
  const { info } = match;
  const matchId = match.metadata.matchId;
  const duration = durationSeconds(info);
  const remake = info.participants.some((p) => p.gameEndedInEarlySurrender) || duration < REMAKE_MAX_SECONDS;

  const teamKills = new Map<number, number>();
  const teamDamage = new Map<number, number>();
  for (const p of info.participants) {
    const team = teamOf(p);
    teamKills.set(team, (teamKills.get(team) ?? 0) + p.kills);
    teamDamage.set(team, (teamDamage.get(team) ?? 0) + p.totalDamageDealtToChampions);
  }

  const at10 = frameAt(timeline, 10);
  const at15 = frameAt(timeline, 15);
  const events = timeline ? timeline.info.frames.flatMap((f) => f.events) : null;
  const damage = events ? damageAroundKills(info.participants, events) : null;
  const byItem = events && info.gameMode !== ARENA_MODE ? itemDamage(info.participants, events, patchOf(info.gameVersion)) : null;

  const rows: ParticipantRow[] = info.participants.map((p) => {
    const position = positionOf(p);
    const teamId = teamOf(p);
    // Riot counts Arena's shares over the half of the players that won or lost, not over the player's own team.
    const shares = p.playerSubteamId ? undefined : p.challenges;
    const opponents = position
      ? info.participants.filter((o) => teamOf(o) !== teamId && positionOf(o) === position)
      : [];
    const f10 = at10?.participantFrames[String(p.participantId)];
    const f15 = at15?.participantFrames[String(p.participantId)];
    const primary = p.perks?.styles?.find((s) => s.description === "primaryStyle") ?? p.perks?.styles?.[0];
    const sub = p.perks?.styles?.find((s) => s.description === "subStyle") ?? p.perks?.styles?.[1];
    const selections = [...(primary?.selections ?? []), ...(sub?.selections ?? [])];
    const kills = teamKills.get(teamId) ?? 0;
    const teamTotal = teamDamage.get(teamId) ?? 0;

    return {
      matchId,
      participantId: p.participantId,
      puuid: p.puuid,
      gameName: p.riotIdGameName || p.summonerName || "",
      tagLine: p.riotIdTagline ?? "",
      teamId,
      placement: (p.playerSubteamId && p.subteamPlacement) || null,
      win: p.win,
      championId: p.championId,
      champLevel: p.champLevel,
      position,
      kills: p.kills,
      deaths: p.deaths,
      assists: p.assists,
      cs: p.totalMinionsKilled + p.neutralMinionsKilled,
      gold: p.goldEarned,
      damage: p.totalDamageDealtToChampions,
      damageTaken: p.totalDamageTaken,
      vision: p.visionScore,
      wardsPlaced: p.wardsPlaced,
      wardsKilled: p.wardsKilled,
      controlWards: p.challenges?.controlWardsPlaced ?? p.detectorWardsPlaced ?? 0,
      // Riot can credit more assists than the team has kills, in Arena.
      kp: shares?.killParticipation ?? (kills ? Math.min(1, (p.kills + p.assists) / kills) : 0),
      damageShare: shares?.teamDamagePercentage ?? (teamTotal ? p.totalDamageDealtToChampions / teamTotal : 0),
      largestMultiKill: p.largestMultiKill,
      pentaKills: p.pentaKills,
      soloKills: p.challenges?.soloKills ?? 0,
      timeDead: p.totalTimeSpentDead,
      firstBlood: p.firstBloodKill,
      items: [p.item0, p.item1, p.item2, p.item3, p.item4, p.item5, p.item6],
      spell1: p.summoner1Id,
      spell2: p.summoner2Id,
      keystone: primary?.selections?.[0]?.perk ?? 0,
      primaryStyle: primary?.style ?? 0,
      subStyle: sub?.style ?? 0,
      runes: selections.map((s) => s.perk),
      runeVars: selections.map(varsOf),
      shards: p.perks?.statPerks ? [p.perks.statPerks.offense, p.perks.statPerks.flex, p.perks.statPerks.defense] : [],
      augments: AUGMENT_SLOTS.map((slot) => num(p[slot]) ?? 0).filter((id) => id > 0),
      opponentParticipantId: opponents.length === 1 ? opponents[0].participantId : null,
      gold10: f10?.totalGold ?? null,
      cs10: f10 ? f10.minionsKilled + f10.jungleMinionsKilled : null,
      xp10: f10?.xp ?? null,
      gold15: f15?.totalGold ?? null,
      ...questOf(p, events),
      objectiveDamage: num(p.damageDealtToObjectives) ?? null,
      ccTime: num(p.timeCCingOthers) ?? null,
      healShield: sum(p.totalHealsOnTeammates, p.totalDamageShieldedOnTeammates),
      extras: extrasOf(p, opponents.length === 1 ? opponents[0] : undefined),
      feats: featsOf(p, { ...damage?.get(p.participantId), items: byItem?.get(p.participantId) }),
    };
  });

  const teamRows: TeamRow[] = info.participants.some((p) => p.playerSubteamId) ? arenaTeams(matchId, info.participants) : info.teams.map((t) => ({
    matchId,
    teamId: t.teamId,
    win: t.win,
    bans: t.bans.map((b) => b.championId).filter((id) => id > 0),
    baron: t.objectives.baron?.kills ?? 0,
    dragon: t.objectives.dragon?.kills ?? 0,
    riftHerald: t.objectives.riftHerald?.kills ?? 0,
    horde: t.objectives.horde?.kills ?? 0,
    atakhan: t.objectives.atakhan?.kills ?? 0,
    tower: t.objectives.tower?.kills ?? 0,
    inhibitor: t.objectives.inhibitor?.kills ?? 0,
    champion: t.objectives.champion?.kills ?? 0,
  }));

  const kills: KillRow[] = [];
  for (const frame of timeline?.info.frames ?? []) {
    for (const e of frame.events) {
      if (e.type !== "CHAMPION_KILL" || !e.position || !e.victimId) continue;
      kills.push({
        matchId,
        t: e.timestamp,
        killer: e.killerId ?? 0,
        victim: e.victimId,
        assists: e.assistingParticipantIds ?? [],
        x: e.position.x,
        y: e.position.y,
      });
    }
  }

  const buys: ItemBuyRow[] = [];
  for (const [participantId, list] of events ? purchasesOf(events) : []) {
    for (const b of list) buys.push({ matchId, participantId, itemId: b.itemId, t: b.t, sold: b.sold });
  }

  return {
    match: {
      matchId,
      platformId: info.platformId,
      queueId: info.queueId,
      gameMode: info.gameMode,
      mapId: info.mapId,
      gameVersion: info.gameVersion,
      patch: patchOf(info.gameVersion),
      gameStart: info.gameStartTimestamp || info.gameCreation,
      gameDuration: duration,
      isRemake: remake,
    },
    participants: rows,
    teams: teamRows,
    kills,
    itemBuys: buys,
  };
}

/** The parts of a timeline the match page draws. Computed on request from the stored raw timeline. */
export function timelineDetail(timeline: TimelineDto, teams: Map<number, number>): TimelineDetail {
  const interval = timeline.info.frameInterval || 60_000;
  const detail: TimelineDetail = { goldDiff: [], frames: {}, kills: [], objectives: [], builds: {}, skills: {} };
  const twoSides = [...teams.values()].every((team) => team === 100 || team === 200);

  timeline.info.frames.forEach((frame, index) => {
    const minute = Math.round((index * interval) / 60_000);
    let diff = 0;
    for (const pf of Object.values(frame.participantFrames)) {
      const team = teams.get(pf.participantId);
      diff += team === 100 ? pf.totalGold : -pf.totalGold;
      (detail.frames[pf.participantId] ??= []).push({
        minute,
        gold: pf.totalGold,
        cs: pf.minionsKilled + pf.jungleMinionsKilled,
        xp: pf.xp,
        level: pf.level,
      });
    }
    if (twoSides) detail.goldDiff.push({ minute, diff });

    for (const e of frame.events) {
      const pid = e.participantId ?? 0;
      switch (e.type) {
        case "CHAMPION_KILL":
          if (e.position && e.victimId) {
            detail.kills.push({
              t: e.timestamp,
              killer: e.killerId ?? 0,
              victim: e.victimId,
              assists: e.assistingParticipantIds ?? [],
              x: e.position.x,
              y: e.position.y,
            });
          }
          break;
        case "ELITE_MONSTER_KILL":
          detail.objectives.push({
            t: e.timestamp,
            type: e.monsterType ?? "MONSTER",
            subType: e.monsterSubType ?? null,
            teamId: e.killerTeamId ?? teams.get(e.killerId ?? 0) ?? 0,
            lane: null,
            tower: null,
            killer: e.killerId ?? 0,
            x: e.position?.x ?? null,
            y: e.position?.y ?? null,
          });
          break;
        case "BUILDING_KILL":
          // teamId is the team that lost the building.
          detail.objectives.push({
            t: e.timestamp,
            type: e.buildingType ?? "BUILDING",
            subType: null,
            teamId: e.teamId === 100 ? 200 : 100,
            lane: e.laneType ?? null,
            tower: e.towerType && e.towerType !== "UNDEFINED_TURRET" ? e.towerType : null,
            killer: e.killerId ?? 0,
            x: e.position?.x ?? null,
            y: e.position?.y ?? null,
          });
          break;
        case "SKILL_LEVEL_UP":
          if (pid && e.skillSlot && e.levelUpType !== "EVOLVE") (detail.skills[pid] ??= []).push(e.skillSlot);
          break;
      }
    }
  });
  for (const [pid, list] of purchasesOf(timeline.info.frames.flatMap((f) => f.events))) detail.builds[pid] = list;
  return detail;
}
