import type { TeammatesDto } from "@los/shared";
import type { Db } from "../../db/client.ts";
import { whereSql, type Filters } from "../filters.ts";
import type { Row } from "./rows.ts";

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
