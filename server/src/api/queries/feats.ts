import { beats, CHAMPION_SOURCES, deathDamage, FEATS, type FeatsDto, type FeatSums, type FeatTotal, type ParticipantExtras, type ParticipantFeats } from "@los/shared";
import type { Db } from "../../db/client.ts";
import { whereSql, type Filters } from "../filters.ts";

interface FeatRow {
  match_id: string;
  puuid: string;
  win: number;
  extras: string;
  feats: string;
  game_start: number;
}

const none = (): FeatTotal => ({ total: 0, games: 0, best: null });
const noSums = (): FeatSums => ({ games: 0, multikills: [none(), none(), none(), none()], feats: {} });

/** One more game for an account, or for all of them. */
function addGame(sums: FeatSums, row: FeatRow, extras: ParticipantExtras, game: ParticipantFeats) {
  const add = (sum: FeatTotal, value: number, better: boolean) => {
    sum.total += value;
    sum.games++;
    if (better) sum.best = { matchId: row.match_id, puuid: row.puuid, start: row.game_start, value };
  };
  sums.games++;
  // Newest first, so a tie keeps the newest game.
  extras.multikills?.forEach((n, i) => add(sums.multikills[i], n, n > (sums.multikills[i].best?.value ?? 0)));
  for (const feat of FEATS) {
    const value = game.counts?.[feat];
    if (value === undefined) continue;
    const sum = (sums.feats[feat] ??= none());
    add(sum, value, beats(feat, value, sum.best?.value ?? 0));
  }
}

/**
 * The feats of the filtered games, added up here so the pages get totals, averages and best games without every game:
 * multikills, the challenges Riot counts, ability casts, and the damage by ability around kills and deaths.
 */
export function featTotals(db: Db, f: Filters): FeatsDto {
  const where = whereSql(f);
  const rows = db.$client
    .query(
      `SELECT p.match_id, p.puuid, p.win, p.extras, p.feats, m.game_start FROM participants p JOIN matches m ON m.match_id = p.match_id
       WHERE ${where.sql} ORDER BY m.game_start DESC`,
    )
    .all(...where.params) as FeatRow[];

  const zeros = () => CHAMPION_SOURCES.map(() => 0);
  const all = noSums();
  const accounts = new Map(f.puuids.map((puuid) => [puuid, noSums()]));
  const casts = { games: 0, total: [0, 0, 0, 0] };
  const kills = { n: 0, damage: zeros() };
  const assists = { n: 0, damage: zeros() };
  const deaths = { n: 0, damage: [] as [number, number, number][] };
  const forms = new Map<1 | 2, { games: number; wins: number }>();

  for (const row of rows) {
    const extras = JSON.parse(row.extras) as ParticipantExtras;
    const game = JSON.parse(row.feats) as ParticipantFeats;
    addGame(all, row, extras, game);
    addGame(accounts.get(row.puuid)!, row, extras, game);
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
      deaths.damage.push(...game.deaths.damage);
    }
    if (game.form) {
      const form = forms.get(game.form) ?? { games: 0, wins: 0 };
      forms.set(game.form, { games: form.games + 1, wins: form.wins + row.win });
    }
  }

  return {
    ...all,
    accounts: [...accounts].filter(([, sums]) => sums.games).map(([puuid, sums]) => ({ puuid, ...sums })),
    casts,
    kills,
    assists,
    deaths: { n: deaths.n, ...deathDamage(deaths.damage) },
    nemeses: nemeses(db, f),
    forms: [...forms].map(([form, r]) => ({ form, ...r })).sort((a, b) => b.games - a.games),
  };
}

/** Who kills you: only games with a timeline, which has the kills. Arena is left out: many short rounds, against 15 others. */
function nemeses(db: Db, f: Filters): FeatsDto["nemeses"] {
  const where = whereSql(f);
  const rows = db.$client
    .query(
      `SELECT o.champion_id AS championId, COUNT(DISTINCT p.match_id || ':' || p.participant_id) AS games, COUNT(k.id) AS deaths
       FROM participants p JOIN matches m ON m.match_id = p.match_id
       JOIN participants o ON o.match_id = p.match_id AND o.team_id != p.team_id
       LEFT JOIN kill_events k ON k.match_id = p.match_id AND k.victim = p.participant_id AND k.killer = o.participant_id
       WHERE ${where.sql} AND m.timeline_raw IS NOT NULL AND m.game_mode != 'CHERRY'
       GROUP BY o.champion_id ORDER BY deaths DESC, games`,
    )
    .all(...where.params) as FeatsDto["nemeses"];
  return rows;
}
