import type { LiveGameDto, LiveParticipantDto, Platform } from "@los/shared";
import type { Db } from "../db/client.ts";
import type { ScoutLookup } from "../live/scout.ts";

/** Each demo game lasts this long, then the next one starts. */
const GAME_MS = 35 * 60 * 1000;
const TIERS = ["IRON", "BRONZE", "SILVER", "GOLD", "PLATINUM", "EMERALD", "DIAMOND", "MASTER"];
const DIVISIONS = ["IV", "III", "II", "I"];

/** Small, stable hash: the same player gets the same made-up rank on every look. */
function hash(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

type Template = { championId: number; spell1: number; spell2: number; primaryStyle: number; subStyle: number; runes: string; shards: string };
type Player = { puuid: string; gameName: string; tagLine: string };

/**
 * A made-up game for the demo's first account, built from stored games so the scout has something to say: its most
 * played champion, two allies and two enemies it often met, and five players from elsewhere.
 */
export function demoLiveGame(db: Db, now = Date.now()): LiveGameDto | null {
  const sql = db.$client;
  const account = sql.query("SELECT puuid FROM accounts ORDER BY added_at LIMIT 1").get() as { puuid: string } | null;
  if (!account) return null;
  const me = account.puuid;
  const round = Math.floor(now / GAME_MS);

  const main = sql
    .query("SELECT champion_id AS id FROM participants WHERE puuid = ? GROUP BY champion_id ORDER BY COUNT(*) DESC LIMIT 1")
    .get(me) as { id: number } | null;
  const met = sql
    .query(
      `SELECT o.puuid, o.game_name AS gameName, o.tag_line AS tagLine FROM participants p
       JOIN participants o ON o.match_id = p.match_id AND o.puuid != p.puuid
       WHERE p.puuid = ? AND o.puuid NOT IN (SELECT puuid FROM accounts)
       GROUP BY o.puuid ORDER BY COUNT(*) DESC, o.puuid LIMIT 4`,
    )
    .all(me) as Player[];
  const strangers = sql
    .query(
      `SELECT puuid, game_name AS gameName, tag_line AS tagLine FROM participants
       WHERE puuid NOT IN (SELECT puuid FROM accounts) GROUP BY puuid ORDER BY substr(puuid, 3, 6) LIMIT 5 OFFSET ?`,
    )
    .all((round * 5) % 200) as Player[];
  const self = sql.query("SELECT game_name AS gameName, tag_line AS tagLine FROM accounts WHERE puuid = ?").get(me) as Omit<Player, "puuid">;

  // Rune pages, spells and champions come from stored games, one per role, so each line looks like a real pick.
  const templateQuery = sql.query(
    `SELECT champion_id AS championId, spell1, spell2, primary_style AS primaryStyle, sub_style AS subStyle, runes, shards
     FROM participants WHERE keystone > 0 AND position = ? ORDER BY substr(match_id, -4) LIMIT 40`,
  );
  const templates = (position: string) => templateQuery.all(position) as Template[];
  const used = new Set<number>(main ? [main.id] : []);
  const pick = (position: string, offset: number, championId?: number): Template | null => {
    const options = templates(position);
    if (championId) return options.find((o) => o.championId === championId) ?? options[0] ?? null;
    for (let i = 0; i < options.length; i++) {
      const t = options[(offset + i) % options.length];
      if (!used.has(t.championId)) {
        used.add(t.championId);
        return t;
      }
    }
    return null;
  };
  const myRole = (sql.query("SELECT position FROM participants WHERE puuid = ? AND position != '' GROUP BY position ORDER BY COUNT(*) DESC LIMIT 1").get(me) as { position: string } | null)?.position ?? "MIDDLE";
  const roles = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"];
  const others = roles.filter((r) => r !== myRole);

  const line = (player: Player, teamId: number, t: Template | null): LiveParticipantDto => ({
    puuid: player.puuid,
    riotId: `${player.gameName}#${player.tagLine}`,
    championId: t?.championId ?? 0,
    teamId,
    spell1Id: t?.spell1 ?? 4,
    spell2Id: t?.spell2 ?? 14,
    runes: t ? [...(JSON.parse(t.runes) as number[]), ...(JSON.parse(t.shards) as number[])] : [],
    primaryStyle: t?.primaryStyle ?? 0,
    subStyle: t?.subStyle ?? 0,
  });

  const allies = [met[0], met[2], strangers[0], strangers[1]].filter(Boolean);
  const enemies = [met[1], met[3], strangers[2], strangers[3], strangers[4]].filter(Boolean);
  const participants = [
    line({ puuid: me, ...self }, 100, pick(myRole, round, main?.id)),
    ...allies.map((p, i) => line(p, 100, pick(others[i % others.length], round + i))),
    ...enemies.map((p, i) => line(p, 200, pick(roles[i % roles.length], round + 7 + i))),
  ];
  const bannable = [...used];
  return {
    puuid: me,
    gameId: round,
    queueId: 420,
    gameMode: "CLASSIC",
    // Started a few minutes into the round, so the clock never reads more than the round lasts.
    gameStartTime: round * GAME_MS + 3 * 60 * 1000 > now ? 0 : round * GAME_MS + 3 * 60 * 1000,
    championId: participants[0].championId,
    participants,
    bans: [266, 103, 84, 12, 32, 1, 22, 136, 268, 432]
      .filter((id) => !bannable.includes(id))
      .slice(0, 10)
      .map((championId, i) => ({ championId, teamId: i < 5 ? 100 : 200 })),
  };
}

/** Made-up but stable ranks and mastery for the demo, which never asks Riot. */
export const demoLookup: ScoutLookup = {
  async leagueEntries(_platform: Platform, puuid: string) {
    const h = hash(puuid);
    if (h % 9 === 0) return [];
    const tier = TIERS[h % TIERS.length];
    const apex = tier === "MASTER";
    const wins = 20 + (h % 180);
    const losses = 20 + ((h >>> 8) % 170);
    return [
      { queueType: "RANKED_SOLO_5x5", tier, rank: apex ? "I" : DIVISIONS[(h >>> 4) % 4], leaguePoints: apex ? 40 + (h % 300) : (h >>> 6) % 100, wins, losses, hotStreak: false },
    ];
  },
  async championMastery(_platform: Platform, puuid: string, championId: number) {
    const h = hash(`${puuid}:${championId}`);
    if (h % 7 === 0) return null;
    const points = (h % 400) * 1000 + (h % 997);
    return { championId, championLevel: Math.min(40, 1 + Math.floor(points / 12_000)), championPoints: points, lastPlayTime: Date.now() - (h % 60) * 86_400_000 };
  },
};
