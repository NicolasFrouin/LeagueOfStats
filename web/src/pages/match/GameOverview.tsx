import type { ParticipantDetail, TimelineDetail } from "@los/shared";
import { useState, type ReactNode } from "react";
import { GoldDiffChart, useGameMinute } from "../../charts/gold.tsx";
import { useT } from "../../i18n/index.tsx";
import { useStatic } from "../../lib/api.ts";
import { championName } from "../../lib/ddragon.ts";
import { clock } from "../../lib/format.ts";
import type { GameMap } from "../../lib/gameMaps.ts";
import { EventMap } from "./EventMap.tsx";
import { MinuteEvents, type GameKill, type GameObjective } from "./events.tsx";
import { Objectives } from "./Objectives.tsx";

/**
 * The client's overview of a game: the gold lead over each team's kills and objectives, beside the map and the list of
 * objectives. They all follow the same minute: the one pointed at on the chart, or the one of the objective pointed at in
 * the list.
 */
export function GameOverview({
  timeline,
  duration,
  players,
  focusTeam,
  map,
  teams,
  children,
}: {
  timeline: TimelineDetail;
  duration: number;
  players: ParticipantDetail[];
  focusTeam: number;
  map: GameMap | null;
  /** Two teams face each other: not in Arena. */
  teams: boolean;
  /** The chart shown under the gold lead, beside the objectives. */
  children: ReactNode;
}) {
  const t = useT();
  const { data: statics } = useStatic();
  const minute = useGameMinute();
  const [hint, setHint] = useState<number | null>(null);
  const [pointed, setPointed] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const last = timeline.goldDiff.at(-1)?.minute ?? 0;
  // Gold is read at each full minute, so an event counts in the first reading after it.
  const minuteOf = (ms: number) => Math.min(last, Math.ceil(ms / 60_000));
  const byId = new Map(players.map((p) => [p.participantId, p]));

  // A tower or a monster can land the kill: it still goes to the other team.
  const kills: GameKill[] = timeline.kills.map((k, i) => ({ ...k, key: `k${i}`, minute: minuteOf(k.t), ally: byId.get(k.victim)?.teamId !== focusTeam }));
  const objectives: GameObjective[] = timeline.objectives
    .map((o, i) => ({ ...o, key: `o${i}`, minute: minuteOf(o.t), ally: o.teamId === focusTeam }))
    .filter((o) => o.teamId === 100 || o.teamId === 200);
  const nameOf = (id: number) => (byId.has(id) ? championName(statics, byId.get(id)!.championId) : t.match.towerOrMonster);

  const chart = (
    <GoldDiffChart
      points={timeline.goldDiff}
      team={focusTeam}
      duration={duration}
      events={teams ? [...kills, ...objectives] : undefined}
      story={(m) => <MinuteEvents kills={kills.filter((k) => k.minute === m)} objectives={objectives.filter((o) => o.minute === m)} players={byId} />}
      minute={minute}
      hint={hint}
    />
  );
  const time = minute.at === null ? null : clock(minute.at === last ? duration : minute.at * 60);
  // A picked objective holds until another minute is kept, and steps back while another one is pointed at.
  const kept = objectives.find((o) => o.key === picked && o.minute === minute.kept);
  const active = objectives.find((o) => o.key === pointed) ?? (kept?.minute === minute.at ? kept : undefined);
  const list = (
    <Objectives
      className={map ? "lg:col-start-2 lg:row-start-2" : undefined}
      objectives={objectives}
      players={byId}
      at={minute.at}
      active={active?.key ?? null}
      pointed={pointed !== null}
      picked={kept?.key ?? null}
      onPoint={(o) => {
        setPointed(o?.key ?? null);
        minute.point(o?.minute ?? null);
      }}
      onPick={(o) => {
        setPicked(o?.key ?? null);
        minute.keep(o?.minute ?? null);
      }}
    />
  );
  if (!map) {
    return (
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2 [&>*]:min-w-0">
        {chart}
        {children}
        {objectives.length > 0 && list}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_24rem] [&>*]:min-w-0">
      {chart}
      <EventMap map={map} kills={kills} objectives={objectives} players={players} focusTeam={focusTeam} minute={minute} time={time} active={active ?? null} nameOf={nameOf} onHint={setHint} />
      {/* Right after the map on narrow screens, under it on wide ones. */}
      {list}
      <div className="lg:col-start-1 lg:row-start-2 [&>*]:h-full">{children}</div>
    </div>
  );
}
