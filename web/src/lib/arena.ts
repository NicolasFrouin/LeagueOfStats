import { ARENA_MODE, type TimelineDetail } from "@los/shared";

export const isArena = (game: { gameMode: string }) => game.gameMode === ARENA_MODE;

interface TeamMember {
  teamId: number;
  placement: number | null;
}

const LAST = 99;

/** The game's teams in the order they finished, Riot's order between two without a place; `ahead` comes before them all. */
export function teamsByPlace<T extends TeamMember>(players: T[], ahead?: number): { teamId: number; placement: number | null; players: T[] }[] {
  return [...Map.groupBy(players, (p) => p.teamId)]
    .map(([teamId, members]) => ({ teamId, placement: members[0].placement, players: members }))
    .sort((a, b) => Number(b.teamId === ahead) - Number(a.teamId === ahead) || (a.placement ?? LAST) - (b.placement ?? LAST));
}

type Frames = TimelineDetail["frames"][number];

/** What the other players had on average at each minute, next to one player's. */
export function averageOfOthers(frames: TimelineDetail["frames"], participantId: number): Frames {
  const others = Object.entries(frames)
    .filter(([id]) => Number(id) !== participantId)
    .map(([, list]) => list);
  return (frames[participantId] ?? []).map((mine, i) => {
    const there = others.flatMap((list) => list[i] ?? []);
    const mean = (key: "gold" | "cs" | "xp" | "level") => (there.length ? Math.round(there.reduce((s, f) => s + f[key], 0) / there.length) : 0);
    return { minute: mine.minute, gold: mean("gold"), cs: mean("cs"), xp: mean("xp"), level: mean("level") };
  });
}
