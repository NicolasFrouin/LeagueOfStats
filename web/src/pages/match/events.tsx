import type { ParticipantDetail, TimelineDetail, TimelineObjective } from "@los/shared";
import { Skull, Swords } from "lucide-react";
import type { ReactNode } from "react";
import { GameIcon, objectiveIcon } from "../../components/gameIcons.tsx";
import { ChampionIcon } from "../../components/icons.tsx";
import { useT } from "../../i18n/index.tsx";
import { buildingIcon, minionIcon, type BuildingSpot } from "../../lib/gameMaps.ts";

/** Under the minute whose gold reading comes next, and done by the shown player's team or not. */
type Told<T> = T & { key: string; minute: number; ally: boolean };
export type GameKill = Told<TimelineDetail["kills"][number]>;
export type GameObjective = Told<TimelineObjective>;

export const isBuilding = (o: TimelineObjective) => o.type.endsWith("_BUILDING");
export const teamColor = (ally: boolean) => (ally ? "var(--div-pos)" : "var(--div-neg)");
/** What is drawn on the client's map, or with its icons: they are made for its dark background, in both themes. */
export const MAP_INK = "#010a13";

/** Dragons by their element ("Infernal Drake"), buildings by lane and tier ("Bot outer tower"), the rest by type. */
export function objectiveLabel(t: ReturnType<typeof useT>, o: Pick<TimelineObjective, "type" | "subType" | "lane" | "tower">) {
  if (o.type === "TOWER_BUILDING" || o.type === "INHIBITOR_BUILDING") return t.match.building(o.type, o.lane, o.tower);
  return (o.subType ? t.objectives[o.subType] : undefined) ?? t.objectives[o.type] ?? o.type.replace(/_/g, " ").toLowerCase();
}

const ring = (ally: boolean) => ({ boxShadow: `0 0 0 1.5px ${teamColor(ally)}` });

function Portrait({ player, ally, size }: { player: ParticipantDetail; ally: boolean; size: number }) {
  return (
    <span className="flex shrink-0 rounded-full" style={ring(ally)}>
      <ChampionIcon id={player.championId} size={size} className="rounded-full!" />
    </span>
  );
}

/** Who did it: a champion, the minions for a building nobody finished, or a skull for a tower or a monster. */
export function Killer({ player, ally, building, size = 24 }: { player?: ParticipantDetail; ally: boolean; building: boolean; size?: number }) {
  const t = useT();
  if (player) return <Portrait player={player} ally={ally} size={size} />;
  return (
    <span className="flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-surface-3 text-ink-2" style={{ ...ring(ally), width: size, height: size }} role="img" aria-label={building ? t.match.minions : t.match.towerOrMonster}>
      {building ? <img src={minionIcon(ally)} alt="" className="size-full" /> : <Skull size={size * 0.6} />}
    </span>
  );
}

/** A building in the color of the side that lost it, or a monster. */
export function Taken({ objective: o, size = 24 }: { objective: GameObjective; size?: number }) {
  const t = useT();
  return (
    <span className="flex shrink-0 items-center justify-center rounded-full" style={{ background: MAP_INK, width: size, height: size }} role="img" aria-label={objectiveLabel(t, o)}>
      {isBuilding(o) ? <img src={buildingIcon(o.type as BuildingSpot["type"], !o.ally)} alt="" style={{ width: size * 0.9 }} /> : <GameIcon src={objectiveIcon(o.type, o.subType)} size={Math.round(size * 0.8)} />}
    </span>
  );
}

/** "Killer, swords, what they took", as the client tells it. */
export function Fight({ killer, children }: { killer: ReactNode; children: ReactNode }) {
  return (
    <span className="flex items-center gap-2">
      {killer}
      <Swords aria-hidden size={13} className="shrink-0 text-ink-3" />
      {children}
    </span>
  );
}

/** What each team did in one minute: a line per killer, with the champions, buildings and monsters they took. */
export function MinuteEvents({ kills, objectives, players }: { kills: GameKill[]; objectives: GameObjective[]; players: Map<number, ParticipantDetail> }) {
  const teams = [true, false].flatMap((ally) => {
    const lines = new Map<string, { killer?: ParticipantDetail; building: boolean; took: { t: number; key: string; node: ReactNode }[] }>();
    const add = (id: number, building: boolean, t: number, key: string, node: ReactNode) => {
      const killer = players.get(id);
      const line = killer ? String(id) : building ? "minions" : "other";
      if (!lines.has(line)) lines.set(line, { killer, building, took: [] });
      lines.get(line)!.took.push({ t, key, node });
    };
    for (const k of kills) {
      const victim = players.get(k.victim);
      if (k.ally === ally && victim) add(k.killer, false, k.t, k.key, <Portrait player={victim} ally={!ally} size={24} />);
    }
    for (const o of objectives) if (o.ally === ally) add(o.killer, isBuilding(o), o.t, o.key, <Taken objective={o} />);
    return lines.size ? [{ ally, lines: [...lines].sort((a, b) => a[1].took[0].t - b[1].took[0].t) }] : [];
  });
  return teams.map(({ ally, lines }) => (
    <div key={String(ally)} className="mt-2 space-y-2 rounded-md p-2" style={{ background: `color-mix(in oklab, ${teamColor(ally)} 14%, transparent)` }}>
      {lines.map(([key, { killer, building, took }]) => (
        <Fight key={key} killer={<Killer player={killer} ally={ally} building={building} />}>
          {took
            .sort((a, b) => a.t - b.t)
            .map((x) => (
              <span key={x.key} className="flex">
                {x.node}
              </span>
            ))}
        </Fight>
      ))}
    </div>
  ));
}
