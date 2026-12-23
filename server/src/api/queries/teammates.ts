import type { TeammatesDto } from "@los/shared";
import type { Db } from "../../db/client.ts";
import { whereSql, type Filters } from "../filters.ts";

interface MetRow {
  ally: 0 | 1;
  puuid: string;
  game_name: string;
  tag_line: string;
  champion_id: number;
  win: number;
  start: number;
}

/** Everyone met in the filtered games, read once and counted here: who comes back, and the champions on each side. */
export function teammates(db: Db, f: Filters, tracked: Set<string>): TeammatesDto {
  const where = whereSql(f);
  // One row per (game, other player): when two tracked accounts played together, the same teammate or opponent
  // is seen twice through them, but it is still one game. Newest first, so a player goes by their latest name.
  const met = db.$client
    .query(
      `SELECT o.team_id = p.team_id AS ally, o.puuid, o.game_name, o.tag_line, o.champion_id, p.win, m.game_start AS start
       FROM participants p JOIN matches m ON m.match_id = p.match_id
       JOIN participants o ON o.match_id = p.match_id AND o.participant_id != p.participant_id
       WHERE ${where.sql}
       GROUP BY p.match_id, o.participant_id, ally ORDER BY start DESC`,
    )
    .all(...where.params) as MetRow[];

  const allies = new Set<string>();
  const enemies = new Set<string>();
  const allyChampions = new Map<number, { championId: number; games: number; wins: number }>();
  const enemyChampions: typeof allyChampions = new Map();
  const duos = new Map<string, TeammatesDto["duos"][number]>();
  for (const r of met) {
    const champions = r.ally ? allyChampions : enemyChampions;
    const champion = champions.get(r.champion_id) ?? { championId: r.champion_id, games: 0, wins: 0 };
    champions.set(r.champion_id, champion);
    champion.games++;
    champion.wins += r.win;
    // Bots have no real puuid; other tracked accounts are you, not people you met.
    if (r.puuid && r.puuid !== "BOT" && !tracked.has(r.puuid)) (r.ally ? allies : enemies).add(r.puuid);
    if (!r.ally) continue;
    const duo = duos.get(r.puuid) ?? { puuid: r.puuid, gameName: r.game_name, tagLine: r.tag_line, games: 0, wins: 0, lastPlayed: r.start, tracked: tracked.has(r.puuid) };
    duos.set(r.puuid, duo);
    duo.games++;
    duo.wins += r.win;
  }
  const both = [...allies].filter((puuid) => enemies.has(puuid)).length;
  const mostGames = (a: { games: number }, b: { games: number }) => b.games - a.games;

  return {
    people: { met: allies.size + enemies.size - both, allies: allies.size, enemies: enemies.size, both },
    // On as many games, the one played with last comes first.
    duos: [...duos.values()].filter((d) => d.games >= 2).sort(mostGames).slice(0, 50),
    enemyChampions: [...enemyChampions.values()].sort(mostGames),
    allyChampions: [...allyChampions.values()].sort(mostGames),
  };
}
