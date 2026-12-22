import {
  CHAMPION_SOURCES,
  DAMAGE_SOURCES,
  FEATS,
  hexAt,
  MAP_HEX_RADIUS,
  MAP_POINTS,
  mapAxes,
  PARTICIPANT_STAT_KEYS,
  type HexBin,
  type ParticipantExtras,
  type ParticipantFeats,
  type ParticipantStatKey,
} from "@los/shared";
import type {
  ChampionFeatsDto,
  FeatTotal,
  GameRow,
  ItemGameDto,
  RuneGameDto,
  MapDto,
  MapEventDto,
  MasteryDto,
  MatchDetailDto,
  MatchListDto,
  MatchListItem,
  MatchPlayerRow,
  ParticipantDetail,
  QuestRole,
  RankedDto,
  RankHistoryPoint,
  RecapGameDto,
  TeammatesDto,
} from "@los/shared";
import type { Db } from "../db/client.ts";
import { timelineDetail } from "../ingest/extract.ts";
import { unpack } from "../ingest/store.ts";
import { lpDeltas } from "../ranked.ts";
import type { MatchDto, ParticipantDto, TimelineDto } from "../riot/types.ts";
import { whereSql, type Filters } from "./filters.ts";

type Row = Record<string, any>;

const GAME_COLUMNS = `
  p.match_id, p.puuid, m.game_start, m.game_duration, m.queue_id, m.game_mode, m.patch, p.win, m.is_remake, p.team_id,
  p.champion_id, p.position, p.kills, p.deaths, p.assists, p.cs, p.gold, p.damage, p.damage_taken, p.vision,
  p.wards_placed, p.control_wards, p.kp, p.damage_share, p.largest_multi_kill, p.penta_kills, p.solo_kills,
  p.time_dead, p.first_blood, o.champion_id AS opp_champion,
  p.gold10 - o.gold10 AS gd10, p.cs10 - o.cs10 AS csd10, p.xp10 - o.xp10 AS xpd10, p.gold15 - o.gold15 AS gd15,
  p.role_bound_item, p.quest_role, p.quest_done, p.quest_at, o.quest_at AS opp_quest_at,
  (SELECT SUM(value) FROM json_each(p.extras, '$.pings')) AS pings`;

const GAME_FROM = `
  FROM participants p
  JOIN matches m ON m.match_id = p.match_id
  LEFT JOIN participants o ON o.match_id = p.match_id AND o.participant_id = p.opponent_participant_id`;

function toGameRow(r: Row, deltas: Map<string, number>): GameRow {
  return {
    matchId: r.match_id,
    puuid: r.puuid,
    start: r.game_start,
    duration: r.game_duration,
    queueId: r.queue_id,
    patch: r.patch,
    win: !!r.win,
    remake: !!r.is_remake,
    teamId: r.team_id,
    championId: r.champion_id,
    position: r.position,
    kills: r.kills,
    deaths: r.deaths,
    assists: r.assists,
    cs: r.cs,
    gold: r.gold,
    damage: r.damage,
    damageTaken: r.damage_taken,
    vision: r.vision,
    wardsPlaced: r.wards_placed,
    controlWards: r.control_wards,
    kp: r.kp,
    damageShare: r.damage_share,
    largestMultiKill: r.largest_multi_kill,
    pentaKills: r.penta_kills,
    soloKills: r.solo_kills,
    timeDead: r.time_dead,
    firstBlood: !!r.first_blood,
    opponentChampionId: r.opp_champion ?? null,
    goldDiff10: r.gd10 ?? null,
    csDiff10: r.csd10 ?? null,
    xpDiff10: r.xpd10 ?? null,
    goldDiff15: r.gd15 ?? null,
    lpDelta: deltas.get(`${r.puuid}:${r.match_id}`) ?? null,
    roleBoundItem: r.role_bound_item ?? 0,
    questRole: (r.quest_role as QuestRole | null) ?? null,
    questDone: r.quest_done === null || r.quest_done === undefined ? null : !!r.quest_done,
    questAt: r.quest_at ?? null,
    opponentQuestAt: r.opp_quest_at ?? null,
    pings: r.pings ?? null,
  };
}

export function games(db: Db, f: Filters): GameRow[] {
  const where = whereSql(f);
  const rows = db.$client.query(`SELECT ${GAME_COLUMNS} ${GAME_FROM} WHERE ${where.sql} ORDER BY m.game_start DESC`).all(...where.params) as Row[];
  const deltas = lpDeltas(db, f.puuids);
  return rows.map((r) => toGameRow(r, deltas));
}

/** One item per game: tracked accounts that played it together share the item instead of showing it twice. */
export function matchList(db: Db, f: Filters, limit: number, offset: number): MatchListDto {
  const where = whereSql(f);
  const total = (db.$client.query(`SELECT COUNT(DISTINCT p.match_id) AS n ${GAME_FROM} WHERE ${where.sql}`).get(...where.params) as Row).n as number;
  const ids = (
    db.$client
      .query(`SELECT p.match_id, MAX(m.game_start) AS start ${GAME_FROM} WHERE ${where.sql} GROUP BY p.match_id ORDER BY start DESC LIMIT ? OFFSET ?`)
      .all(...where.params, limit, offset) as Row[]
  ).map((r) => r.match_id as string);
  const inIds = ids.map(() => "?").join(",");
  const rows = ids.length
    ? (db.$client
        .query(
          `SELECT ${GAME_COLUMNS}, p.items, p.spell1, p.spell2, p.keystone, p.sub_style, p.champ_level
           ${GAME_FROM} WHERE ${where.sql} AND p.match_id IN (${inIds}) ORDER BY m.game_start DESC, p.participant_id`,
        )
        .all(...where.params, ...ids) as Row[])
    : [];

  const others = ids.length
    ? (db.$client
        .query(
          `SELECT match_id, puuid, game_name, tag_line, champion_id, team_id FROM participants
           WHERE match_id IN (${ids.map(() => "?").join(",")}) ORDER BY participant_id`,
        )
        .all(...ids) as Row[])
    : [];
  const byMatch = Map.groupBy(others, (o) => o.match_id as string);
  const playersByMatch = Map.groupBy(rows, (r) => r.match_id as string);
  const deltas = lpDeltas(db, f.puuids);

  const items: MatchListItem[] = ids.map((matchId) => {
    const players: MatchPlayerRow[] = (playersByMatch.get(matchId) ?? []).map((r) => ({
      ...toGameRow(r, deltas),
      champLevel: r.champ_level,
      items: JSON.parse(r.items),
      spells: [r.spell1, r.spell2],
      keystone: r.keystone,
      subStyle: r.sub_style,
    }));
    const first = players[0];
    return {
      matchId,
      start: first.start,
      duration: first.duration,
      queueId: first.queueId,
      gameMode: (playersByMatch.get(matchId) ?? [])[0]?.game_mode ?? "",
      patch: first.patch,
      remake: first.remake,
      players,
      participants: (byMatch.get(matchId) ?? []).map((o) => ({
        puuid: o.puuid,
        gameName: o.game_name,
        tagLine: o.tag_line,
        championId: o.champion_id,
        teamId: o.team_id,
      })),
    };
  });
  return { items, total };
}

export function matchDetail(db: Db, matchId: string, colors: Map<string, string>): MatchDetailDto | null {
  const m = db.$client.query("SELECT * FROM matches WHERE match_id = ?").get(matchId) as Row | null;
  if (!m) return null;
  const ps = db.$client.query("SELECT * FROM participants WHERE match_id = ? ORDER BY participant_id").all(matchId) as Row[];
  const ts = db.$client.query("SELECT * FROM teams WHERE match_id = ? ORDER BY team_id").all(matchId) as Row[];
  const raw = new Map(unpack<MatchDto>(m.raw).info.participants.map((p) => [p.participantId, p]));

  const participants: ParticipantDetail[] = ps.map((p) => ({
    participantId: p.participant_id,
    puuid: p.puuid,
    gameName: p.game_name,
    tagLine: p.tag_line,
    teamId: p.team_id,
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
    shards: JSON.parse(p.shards ?? "[]"),
    roleBoundItem: p.role_bound_item ?? 0,
    questRole: (p.quest_role as QuestRole | null) ?? null,
    questDone: p.quest_done === null || p.quest_done === undefined ? null : !!p.quest_done,
    questAt: p.quest_at ?? null,
    color: colors.get(p.puuid) ?? null,
    stats: statsOf(raw.get(p.participant_id)),
  }));

  const teamOf = new Map(participants.map((p) => [p.participantId, p.teamId]));
  const tracked = participants.filter((p) => p.color !== null).map((p) => p.puuid);
  const deltas = lpDeltas(db, tracked);

  return {
    matchId,
    queueId: m.queue_id,
    gameMode: m.game_mode,
    start: m.game_start,
    duration: m.game_duration,
    patch: m.patch,
    gameVersion: m.game_version,
    remake: !!m.is_remake,
    teams: ts.map((t) => ({
      teamId: t.team_id,
      win: !!t.win,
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

export function ranked(db: Db, puuids: string[]): RankedDto {
  return {
    accounts: puuids.map((puuid) => {
      const rows = db.$client
        .query("SELECT * FROM rank_snapshots WHERE puuid = ? ORDER BY taken_at, id")
        .all(puuid) as Row[];
      const history: Record<string, RankHistoryPoint[]> = {};
      const latest = new Map<string, Row>();
      for (const r of rows) {
        (history[r.queue_type] ??= []).push({
          t: r.taken_at,
          value: r.value,
          tier: r.tier,
          division: r.division,
          lp: r.lp,
          wins: r.wins,
          losses: r.losses,
        });
        latest.set(r.queue_type, r);
      }
      return {
        puuid,
        current: [...latest.values()].map((r) => ({
          queueType: r.queue_type,
          tier: r.tier,
          division: r.division,
          lp: r.lp,
          wins: r.wins,
          losses: r.losses,
          hotStreak: !!r.hot_streak,
          takenAt: r.taken_at,
        })),
        history,
      };
    }),
  };
}

export function masteries(db: Db, puuids: string[]): MasteryDto[] {
  if (!puuids.length) return [];
  const rows = db.$client
    .query(`SELECT * FROM mastery WHERE puuid IN (${puuids.map(() => "?").join(",")}) ORDER BY points DESC`)
    .all(...puuids) as Row[];
  return rows.map((r) => ({
    puuid: r.puuid,
    championId: r.champion_id,
    level: r.level,
    points: r.points,
    lastPlayTime: r.last_play_time,
    milestone: r.milestone,
    grades: r.grades === null ? null : JSON.parse(r.grades),
    tokens: r.tokens,
  }));
}

export function teammates(db: Db, f: Filters, tracked: Set<string>): TeammatesDto {
  const where = whereSql(f);
  // One row per (game, other player): when two tracked accounts played together, the same teammate or opponent
  // is seen twice through them, but it is still one game.
  const met = (sameTeam: boolean) => `
    SELECT p.match_id, o.participant_id, MAX(o.puuid) AS puuid, MAX(o.game_name) AS game_name, MAX(o.tag_line) AS tag_line,
           MAX(o.champion_id) AS champion_id, MAX(p.win) AS win, MAX(m.game_start) AS start
    FROM participants p JOIN matches m ON m.match_id = p.match_id
    JOIN participants o ON o.match_id = p.match_id AND o.participant_id != p.participant_id
    WHERE ${where.sql} AND o.team_id ${sameTeam ? "=" : "!="} p.team_id
    GROUP BY p.match_id, o.participant_id`;
  const duos = db.$client
    .query(
      `SELECT puuid, MAX(game_name) AS game_name, MAX(tag_line) AS tag_line, COUNT(*) AS games, SUM(win) AS wins, MAX(start) AS last
       FROM (${met(true)}) GROUP BY puuid HAVING games >= 2 ORDER BY games DESC LIMIT 50`,
    )
    .all(...where.params) as Row[];
  const champions = (sameTeam: boolean) =>
    (
      db.$client
        .query(`SELECT champion_id, COUNT(*) AS games, SUM(win) AS wins FROM (${met(sameTeam)}) GROUP BY champion_id ORDER BY games DESC`)
        .all(...where.params) as Row[]
    ).map((r) => ({ championId: r.champion_id as number, games: r.games as number, wins: r.wins as number }));

  // Bots have no real puuid; other tracked accounts are you, not people you met.
  const people = (sameTeam: boolean) =>
    new Set(
      (db.$client.query(`SELECT DISTINCT puuid FROM (${met(sameTeam)})`).all(...where.params) as Row[])
        .map((r) => r.puuid as string)
        .filter((puuid) => puuid && puuid !== "BOT" && !tracked.has(puuid)),
    );
  const allies = people(true);
  const enemies = people(false);
  const both = [...allies].filter((puuid) => enemies.has(puuid)).length;

  return {
    people: { met: allies.size + enemies.size - both, allies: allies.size, enemies: enemies.size, both },
    duos: duos.map((r) => ({
      puuid: r.puuid,
      gameName: r.game_name,
      tagLine: r.tag_line,
      games: r.games,
      wins: r.wins,
      lastPlayed: r.last,
      tracked: tracked.has(r.puuid),
    })),
    enemyChampions: champions(false),
    allyChampions: champions(true),
  };
}

/**
 * The item stats' games, newest first. Arena is left out: its items and shop work differently. `keep` picks the
 * purchases worth sending (the caller knows which items are finished).
 */
export function itemGames(db: Db, f: Filters, keep: (itemId: number, t: number) => boolean): ItemGameDto[] {
  const where = whereSql(f);
  const scope = `FROM participants p JOIN matches m ON m.match_id = p.match_id WHERE ${where.sql} AND m.game_mode != 'CHERRY'`;
  const rows = db.$client
    .query(
      `SELECT p.match_id, p.participant_id, p.puuid, p.champion_id, p.win, p.items, m.game_start, m.game_duration,
              m.timeline_raw IS NOT NULL AS has_timeline
       ${scope} ORDER BY m.game_start DESC`,
    )
    .all(...where.params) as Row[];
  const buys = new Map<string, [number, number][]>();
  const events = db.$client
    .query(
      `SELECT b.match_id, b.participant_id, b.item_id, b.t
       FROM item_buys b JOIN participants p ON p.match_id = b.match_id AND p.participant_id = b.participant_id
       JOIN matches m ON m.match_id = p.match_id
       WHERE ${where.sql} AND m.game_mode != 'CHERRY' ORDER BY b.t`,
    )
    .all(...where.params) as Row[];
  for (const e of events) {
    if (!keep(e.item_id, e.t)) continue;
    const key = `${e.match_id}:${e.participant_id}`;
    buys.set(key, [...(buys.get(key) ?? []), [e.item_id, Math.round(e.t / 1000)]]);
  }
  return rows.map((r) => ({
    matchId: r.match_id,
    puuid: r.puuid,
    championId: r.champion_id,
    win: !!r.win,
    start: r.game_start,
    duration: r.game_duration,
    items: JSON.parse(r.items),
    buys: r.has_timeline ? (buys.get(`${r.match_id}:${r.participant_id}`) ?? []) : null,
  }));
}

/** The recap's facts for each of the tracked players' games, newest first, with what their team took. */
export function recapGames(db: Db, f: Filters): RecapGameDto[] {
  const where = whereSql(f);
  const rows = db.$client
    .query(
      `SELECT p.match_id, p.puuid, p.champion_id, p.win, p.team_id, p.position, p.gold, p.vision, p.wards_placed, p.wards_killed, p.control_wards, p.extras,
              m.queue_id, m.map_id, m.game_start, m.game_duration,
              t.dragon, t.baron, t.rift_herald, t.horde, t.atakhan, t.tower
       FROM participants p JOIN matches m ON m.match_id = p.match_id
       LEFT JOIN teams t ON t.match_id = p.match_id AND t.team_id = p.team_id
       WHERE ${where.sql} ORDER BY m.game_start DESC`,
    )
    .all(...where.params) as Row[];
  return rows.map((r) => ({
    matchId: r.match_id,
    puuid: r.puuid,
    championId: r.champion_id,
    queueId: r.queue_id,
    mapId: r.map_id,
    start: r.game_start,
    duration: r.game_duration,
    win: !!r.win,
    teamId: r.team_id,
    position: r.position ?? "",
    gold: r.gold,
    vision: r.vision ?? 0,
    wardsPlaced: r.wards_placed ?? 0,
    wardsKilled: r.wards_killed ?? 0,
    controlWards: r.control_wards ?? 0,
    extras: JSON.parse(r.extras ?? "{}"),
    team: {
      dragon: r.dragon ?? 0,
      baron: r.baron ?? 0,
      riftHerald: r.rift_herald ?? 0,
      horde: r.horde ?? 0,
      atakhan: r.atakhan ?? 0,
      tower: r.tower ?? 0,
    },
  }));
}

/** How many of the things that hurt the most are listed. */
const DEATH_SOURCES = 10;

/**
 * The feats of the filtered games, added up here so the page gets totals, averages and best games without every game:
 * multikills, the challenges Riot counts, ability casts, and the damage by ability around kills and deaths.
 */
export function championFeats(db: Db, f: Filters): ChampionFeatsDto {
  const where = whereSql(f);
  const rows = db.$client
    .query(
      `SELECT p.match_id, p.puuid, p.win, p.extras, p.feats, m.game_start FROM participants p JOIN matches m ON m.match_id = p.match_id
       WHERE ${where.sql} ORDER BY m.game_start DESC`,
    )
    .all(...where.params) as { match_id: string; puuid: string; win: number; extras: string; feats: string; game_start: number }[];

  const none = (): FeatTotal => ({ total: 0, games: 0, best: null });
  const zeros = () => CHAMPION_SOURCES.map(() => 0);
  const multikills = [none(), none(), none(), none()];
  const feats: ChampionFeatsDto["feats"] = {};
  const casts = { games: 0, total: [0, 0, 0, 0] };
  const kills = { n: 0, damage: zeros() };
  const assists = { n: 0, damage: zeros() };
  const deaths = { n: 0, total: 0, sources: new Map<string, number>() };
  const forms = new Map<1 | 2, { games: number; wins: number }>();

  for (const row of rows) {
    const extras = JSON.parse(row.extras) as ParticipantExtras;
    const game = JSON.parse(row.feats) as ParticipantFeats;
    const add = (sum: FeatTotal, value: number) => {
      sum.total += value;
      sum.games++;
      // Newest first, so a tie keeps the newest game.
      if (value > (sum.best?.value ?? 0)) sum.best = { matchId: row.match_id, puuid: row.puuid, start: row.game_start, value };
    };
    extras.multikills?.forEach((n, i) => add(multikills[i], n));
    for (const feat of FEATS) {
      const value = game.counts?.[feat];
      if (value !== undefined) add((feats[feat] ??= none()), value);
    }
    if (extras.casts) {
      casts.games++;
      extras.casts.forEach((n, i) => (casts.total[i] += n));
    }
    for (const [sum, own] of [[kills, game.kills], [assists, game.assists]] as const) {
      if (!own) continue;
      sum.n += own.n;
      own.damage.forEach((amount, i) => (sum.damage[i] += amount));
    }
    if (game.deaths) {
      deaths.n += game.deaths.n;
      for (const [championId, source, amount] of game.deaths.damage) {
        deaths.total += amount;
        const key = `${championId}:${source}`;
        deaths.sources.set(key, (deaths.sources.get(key) ?? 0) + amount);
      }
    }
    if (game.form) {
      const form = forms.get(game.form) ?? { games: 0, wins: 0 };
      forms.set(game.form, { games: form.games + 1, wins: form.wins + row.win });
    }
  }

  const other = DAMAGE_SOURCES.indexOf("other");
  return {
    games: rows.length,
    multikills,
    feats,
    casts,
    kills,
    assists,
    deaths: {
      n: deaths.n,
      total: deaths.total,
      // "Items and runes of Ahri" says little: the list is about abilities and attacks.
      sources: [...deaths.sources]
        .map(([key, damage]) => ({ key: key.split(":").map(Number), damage }))
        .filter((s) => s.key[1] !== other)
        .sort((a, b) => b.damage - a.damage)
        .slice(0, DEATH_SOURCES)
        .map((s) => ({ championId: s.key[0], source: DAMAGE_SOURCES[s.key[1]], damage: s.damage })),
    },
    forms: [...forms].map(([form, r]) => ({ form, ...r })).sort((a, b) => b.games - a.games),
  };
}

/** Runes of the tracked players' games, newest first; Arena has augments instead and is left out. */
export function runeGames(db: Db, f: Filters): RuneGameDto[] {
  const where = whereSql(f);
  const rows = db.$client
    .query(
      `SELECT p.match_id, p.puuid, p.champion_id, p.win, p.keystone, p.primary_style, p.sub_style, p.runes, p.shards
       FROM participants p JOIN matches m ON m.match_id = p.match_id
       WHERE ${where.sql} AND m.game_mode != 'CHERRY' AND p.keystone > 0 ORDER BY m.game_start DESC`,
    )
    .all(...where.params) as Row[];
  return rows.map((r) => ({
    matchId: r.match_id,
    puuid: r.puuid,
    championId: r.champion_id,
    win: !!r.win,
    keystone: r.keystone,
    primaryStyle: r.primary_style,
    subStyle: r.sub_style,
    runes: JSON.parse(r.runes),
    shards: JSON.parse(r.shards ?? "[]"),
  }));
}

/** The tracked accounts' kills and deaths on Summoner's Rift, one row each. */
const MAP_FROM = `FROM participants p JOIN matches m ON m.match_id = p.match_id
  JOIN kill_events k ON k.match_id = p.match_id AND (k.killer = p.participant_id OR k.victim = p.participant_id)`;
const MAP_KIND = `CASE WHEN k.killer = p.participant_id THEN 'kill' ELSE 'death' END`;
const EARLY_MS = 14 * 60_000;
/** Math.round in SQL: the nearest integer, halves upwards (SQLite's round() takes them away from zero). */
const jsRound = (v: string) => `(CAST(${v} + 0.5 AS INTEGER) - (${v} + 0.5 < CAST(${v} + 0.5 AS INTEGER)))`;

/**
 * The map over every kill and death in the filters, counted by the database: the totals, and each event placed in its
 * zone with hexbin()'s arithmetic (axial coordinates, then cube rounding), so the zones are those the browser would
 * draw from the points, without sending them all.
 */
export function mapSummary(db: Db, f: Filters): MapDto {
  const where = whereSql(f);
  const { q, r } = mapAxes();
  const rows = db.$client
    .query(
      `WITH e AS (
         SELECT ${MAP_KIND} AS kind, k.t < ${EARLY_MS} AS early,
                ${q.x} * k.x + ${q.y} * k.y + ${q.c} AS fq, ${r.x} * k.x + ${r.y} * k.y + ${r.c} AS fr
         ${MAP_FROM}
         WHERE ${where.sql} AND m.map_id = 11
       ), rounded AS (
         SELECT kind, early, fq, fr, ${jsRound("fq")} AS q, ${jsRound("fr")} AS r, ${jsRound("(-fq - fr)")} AS s FROM e
       ), cube AS (
         SELECT kind, early, q, r, s, abs(q - fq) AS dq, abs(r - fr) AS dr, abs(s + fq + fr) AS ds FROM rounded
       )
       SELECT kind, CASE WHEN dq > dr AND dq > ds THEN -r - s ELSE q END AS q,
              CASE WHEN dq > dr AND dq > ds THEN r WHEN dr > ds THEN -q - s ELSE r END AS r,
              COUNT(*) AS n, SUM(early) AS early
       FROM cube GROUP BY 1, 2, 3`,
    )
    .all(...where.params) as { kind: "kill" | "death"; q: number; r: number; n: number; early: number }[];
  let kills = 0;
  let deaths = 0;
  let earlyDeaths = 0;
  const zones = new Map<string, HexBin>();
  for (const row of rows) {
    const zone = zones.get(`${row.q},${row.r}`) ?? hexAt(row.q, row.r, MAP_HEX_RADIUS);
    zones.set(zone.key, zone);
    if (row.kind === "kill") {
      kills += row.n;
      zone.kills += row.n;
    } else {
      deaths += row.n;
      zone.deaths += row.n;
      earlyDeaths += row.early;
    }
  }
  return { kills, deaths, earlyDeaths, zones: [...zones.values()], points: mapEvents(db, f, MAP_POINTS) };
}

/** Kills and deaths of the tracked accounts on Summoner's Rift, newest first. */
export function mapEvents(db: Db, f: Filters, limit = MAP_POINTS): MapEventDto[] {
  const where = whereSql(f);
  const rows = db.$client
    .query(
      `SELECT k.match_id, p.puuid, k.t, k.x, k.y, p.champion_id, p.win, ${MAP_KIND} AS kind
       ${MAP_FROM}
       WHERE ${where.sql} AND m.map_id = 11
       ORDER BY m.game_start DESC, k.t LIMIT ?`,
    )
    .all(...where.params, limit) as Row[];
  return rows.map((r) => ({
    matchId: r.match_id,
    puuid: r.puuid,
    t: r.t,
    x: r.x,
    y: r.y,
    kind: r.kind,
    championId: r.champion_id,
    win: !!r.win,
  }));
}
