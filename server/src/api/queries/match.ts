import { ARENA_MODE, PARTICIPANT_STAT_KEYS, type MatchDetailDto, type ParticipantDetail, type ParticipantExtras, type ParticipantFeats, type ParticipantStatKey, type QuestRole } from "@los/shared";
import type { Db } from "../../db/client.ts";
import { timelineDetail } from "../../ingest/extract.ts";
import { gameRanks } from "../../ingest/gameRanks.ts";
import { unpack } from "../../ingest/store.ts";
import { lpDeltas } from "../../ranked.ts";
import type { MatchDto, ParticipantDto, TimelineDto } from "../../riot/types.ts";
import type { Row } from "./rows.ts";

/** Everyone in the game but the bots, which have no account. */
export const playersOf = (db: Db, matchId: string) =>
  (db.$client.query("SELECT puuid FROM participants WHERE match_id = ? AND puuid NOT IN ('', 'BOT')").all(matchId) as Row[]).map((r) => r.puuid as string);

/** Whether one of these accounts was in the game: the others' games are nobody's business. */
export const playedBy = (db: Db, matchId: string, puuids: Set<string>) => playersOf(db, matchId).some((puuid) => puuids.has(puuid));

export function matchDetail(db: Db, matchId: string, colors: Map<string, string>): MatchDetailDto | null {
  const m = db.$client.query("SELECT * FROM matches WHERE match_id = ?").get(matchId) as Row | null;
  if (!m) return null;
  const ps = db.$client.query("SELECT * FROM participants WHERE match_id = ? ORDER BY participant_id").all(matchId) as Row[];
  const ts = db.$client.query("SELECT * FROM teams WHERE match_id = ? ORDER BY team_id").all(matchId) as Row[];
  const { info } = unpack<MatchDto>(m.raw);
  const raw = new Map(info.participants.map((p) => [p.participantId, p]));
  const placeOf = new Map(ps.map((p) => [p.team_id as number, (p.placement as number | null) ?? null]));

  const participants: ParticipantDetail[] = ps.map((p) => ({
    participantId: p.participant_id,
    puuid: p.puuid,
    gameName: p.game_name,
    tagLine: p.tag_line,
    teamId: p.team_id,
    placement: p.placement ?? null,
    win: !!p.win,
    championId: p.champion_id,
    champLevel: p.champ_level,
    position: p.position,
    kills: p.kills,
    deaths: p.deaths,
    assists: p.assists,
    cs: p.cs,
    gold: p.gold,
    damage: p.damage,
    damageTaken: p.damage_taken,
    vision: p.vision,
    wardsPlaced: p.wards_placed,
    wardsKilled: p.wards_killed,
    controlWards: p.control_wards,
    kp: p.kp,
    items: JSON.parse(p.items),
    spells: [p.spell1, p.spell2],
    keystone: p.keystone,
    primaryStyle: p.primary_style,
    subStyle: p.sub_style,
    runes: JSON.parse(p.runes),
    runeVars: JSON.parse(p.rune_vars),
    shards: JSON.parse(p.shards ?? "[]"),
    augments: JSON.parse(p.augments),
    roleBoundItem: p.role_bound_item ?? 0,
    questRole: (p.quest_role as QuestRole | null) ?? null,
    questDone: p.quest_done === null || p.quest_done === undefined ? null : !!p.quest_done,
    questAt: p.quest_at ?? null,
    color: colors.get(p.puuid) ?? null,
    stats: statsOf(raw.get(p.participant_id)),
    multikills: (JSON.parse(p.extras) as ParticipantExtras).multikills ?? null,
    feats: JSON.parse(p.feats) as ParticipantFeats,
    gold10: p.gold10 ?? null,
    cs10: p.cs10 ?? null,
    xp10: p.xp10 ?? null,
    gold15: p.gold15 ?? null,
  }));

  const teamOf = new Map(participants.map((p) => [p.participantId, p.teamId]));
  const tracked = participants.filter((p) => p.color !== null).map((p) => p.puuid);
  const deltas = lpDeltas(db, tracked);

  return {
    matchId,
    queueId: m.queue_id,
    gameMode: m.game_mode,
    mapId: m.map_id,
    start: m.game_start,
    duration: m.game_duration,
    patch: m.patch,
    gameVersion: m.game_version,
    remake: !!m.is_remake,
    sharedBans: m.game_mode === ARENA_MODE ? info.teams.flatMap((t) => t.bans.map((b) => b.championId)).filter((id) => id > 0) : [],
    teams: ts.sort((a, b) => (placeOf.get(a.team_id) ?? 0) - (placeOf.get(b.team_id) ?? 0)).map((t) => ({
      teamId: t.team_id,
      win: !!t.win,
      placement: placeOf.get(t.team_id) ?? null,
      bans: JSON.parse(t.bans),
      objectives: {
        baron: t.baron,
        dragon: t.dragon,
        riftHerald: t.rift_herald,
        horde: t.horde,
        atakhan: t.atakhan,
        tower: t.tower,
        inhibitor: t.inhibitor,
        champion: t.champion,
      },
    })),
    participants,
    timeline: m.timeline_raw ? timelineDetail(unpack<TimelineDto>(m.timeline_raw), teamOf) : null,
    lpDeltas: Object.fromEntries(tracked.flatMap((puuid) => {
      const delta = deltas.get(`${puuid}:${matchId}`);
      return delta === undefined ? [] : [[puuid, delta]];
    })),
    ranks: gameRanks(db, matchId),
  };
}

/** The listed end-of-game stats of one player; older games may lack some. */
function statsOf(p: ParticipantDto | undefined): Partial<Record<ParticipantStatKey, number>> {
  const stats: Partial<Record<ParticipantStatKey, number>> = {};
  if (!p) return stats;
  for (const key of PARTICIPANT_STAT_KEYS) {
    const value = p[key];
    if (typeof value === "number" && Number.isFinite(value)) stats[key] = value;
  }
  return stats;
}
