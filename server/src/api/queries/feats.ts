import { CHAMPION_SOURCES, DAMAGE_SOURCES, FEATS, type ChampionFeatsDto, type FeatTotal, type ParticipantExtras, type ParticipantFeats } from "@los/shared";
import type { Db } from "../../db/client.ts";
import { whereSql, type Filters } from "../filters.ts";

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
