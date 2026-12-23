import type { ParticipantDetail, TimelineDetail, TimelineObjective } from "@los/shared";
import clsx from "clsx";
import { X } from "lucide-react";
import { useState, type PointerEvent, type ReactNode } from "react";
import { GoldDiffChart, useGameMinute, type GameEvent, type GameMinute } from "../../charts/gold.tsx";
import { ChartCard, LegendItem, TooltipBox, useHoverTip } from "../../charts/kit.tsx";
import { GameIcon, objectiveIcon } from "../../components/gameIcons.tsx";
import { ChampionIcon } from "../../components/icons.tsx";
import { Segmented } from "../../components/ui.tsx";
import { useT } from "../../i18n/index.tsx";
import { useStatic } from "../../lib/api.ts";
import { championName } from "../../lib/ddragon.ts";
import { clock } from "../../lib/format.ts";
import { buildingAt, buildingIcon, onMap, type BuildingSpot, type GameMap } from "../../lib/gameMaps.ts";
import { objectiveLabel } from "./Objectives.tsx";

type Kill = TimelineDetail["kills"][number];
type At<T> = T & { key: string; minute: number; ally: boolean };

const isBuilding = (o: TimelineObjective) => o.type.endsWith("_BUILDING");

/**
 * The client's overview of a game: the gold lead over each team's kills and objectives, beside the map. The map follows
 * the pointer on the chart: it shows what had happened by that minute, with that minute's own events standing out.
 */
export function GameOverview({ timeline, duration, players, focusTeam, map, teams }: { timeline: TimelineDetail; duration: number; players: ParticipantDetail[]; focusTeam: number; map: GameMap | null; /** Two teams face each other: not in Arena. */ teams: boolean }) {
  const t = useT();
  const { data: statics } = useStatic();
  const minute = useGameMinute();
  const [hint, setHint] = useState<number | null>(null);
  const last = timeline.goldDiff.at(-1)?.minute ?? 0;
  // Gold is read at each full minute, so an event counts in the first reading after it.
  const minuteOf = (ms: number) => Math.min(last, Math.ceil(ms / 60_000));
  const byId = new Map(players.map((p) => [p.participantId, p]));

  // A tower or a monster can land the kill: it still goes to the other team.
  const kills: At<Kill>[] = timeline.kills.map((k, i) => ({ ...k, key: `k${i}`, minute: minuteOf(k.t), ally: byId.get(k.victim)?.teamId !== focusTeam }));
  const objectives: At<TimelineObjective>[] = timeline.objectives
    .map((o, i) => ({ ...o, key: `o${i}`, minute: minuteOf(o.t), ally: o.teamId === focusTeam }))
    .filter((o) => o.teamId === 100 || o.teamId === 200);

  const nameOf = (id: number) => (byId.has(id) ? championName(statics, byId.get(id)!.championId) : t.match.towerOrMonster);
  const icon = (id: number) => byId.has(id) && <ChampionIcon id={byId.get(id)!.championId} size={16} />;
  const events: GameEvent[] = [
    ...kills.map((k) => ({
      ...k,
      line: (
        <span className="inline-flex items-center gap-1 whitespace-nowrap">
          {icon(k.killer)}
          {t.overview.killed(nameOf(k.killer), nameOf(k.victim))}
          {icon(k.victim)}
        </span>
      ),
    })),
    ...objectives.map((o) => ({
      ...o,
      line: (
        <span className="inline-flex items-center gap-1 whitespace-nowrap">
          <GameIcon src={objectiveIcon(o.type, o.subType)} size={16} />
          {objectiveLabel(t, o)}
        </span>
      ),
    })),
  ].sort((a, b) => a.t - b.t);

  const chart = <GoldDiffChart points={timeline.goldDiff} team={focusTeam} duration={duration} events={teams ? events : undefined} minute={minute} hint={hint} />;
  if (!map) return chart;
  const time = minute.at === null ? null : clock(minute.at === last ? duration : minute.at * 60);
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_24rem] [&>*]:min-w-0">
      {chart}
      <EventMap map={map} kills={kills} objectives={objectives} players={players} focusTeam={focusTeam} minute={minute} time={time} nameOf={nameOf} onHint={setHint} />
    </div>
  );
}

/** Marks are drawn over the client's map, which is dark in both themes. */
const MAP_INK = "#010a13";

function EventMap({
  map,
  kills,
  objectives,
  players,
  focusTeam,
  minute,
  time,
  nameOf,
  onHint,
}: {
  map: GameMap;
  kills: At<Kill>[];
  objectives: At<TimelineObjective>[];
  players: ParticipantDetail[];
  focusTeam: number;
  minute: GameMinute;
  /** The game clock at the minute shown, or null for the whole game. */
  time: string | null;
  nameOf: (participant: number) => string;
  onHint: (minute: number | null) => void;
}) {
  const t = useT();
  const [mode, setMode] = useState<"kills" | "buildings">("kills");
  const [picked, setPicked] = useState<ReadonlySet<number>>(new Set());
  const tip = useHoverTip();
  const { at } = minute;
  const past = (e: { minute: number }) => at === null || e.minute <= at;
  const now = (e: { minute: number }) => e.minute === at;

  const about = kills.filter((k) => !picked.size || picked.has(k.killer) || picked.has(k.victim));
  const shownKills = about.filter(past);
  const buildings = objectives.filter((o) => isBuilding(o) && o.x !== null && o.y !== null);
  // Inhibitors and Nexus towers stand again after a few minutes, and can be destroyed again.
  const spots = map.buildings.map((spot) => ({ spot, ally: spot.team === focusTeam, destroyed: buildings.filter((b) => buildingAt(map, b.ally ? otherTeam(focusTeam) : focusTeam, b.type, b.x!, b.y!) === spot) }));
  const monsters = objectives.filter((o) => !isBuilding(o) && o.x !== null && o.y !== null && now(o));

  const only = picked.size === 1 ? players.find((p) => picked.has(p.participantId)) : undefined;
  const mine = shownKills.filter((k) => k.ally).length;
  const theirs = shownKills.length - mine;
  const allyLabel = only ? (only.teamId === focusTeam ? t.overview.killsOf : t.overview.deathsOf)(nameOf(only.participantId), mine) : t.overview.teamKills(t.common.yourTeam, mine);
  const enemyLabel = only ? (only.teamId === focusTeam ? t.overview.deathsOf : t.overview.killsOf)(nameOf(only.participantId), theirs) : t.overview.teamKills(t.common.enemyTeam, theirs);

  /** Pointing at a mark tells what it is, and marks its minute on the chart. */
  const pointable = (e: { minute: number }, content: ReactNode) => ({
    onPointerMove: (p: PointerEvent) => {
      onHint(e.minute);
      tip.show(p, content);
    },
    onPointerLeave: () => {
      onHint(null);
      tip.hide();
    },
  });
  const place = (x: number, y: number) => {
    const p = onMap(map, x, y);
    return { left: `${p.left * 100}%`, top: `${p.top * 100}%` };
  };
  const mark = "absolute flex -translate-1/2 items-center justify-center rounded-full transition-opacity duration-150";

  return (
    <ChartCard
      title={t.overview.mapTitle[mode]}
      actions={
        <Segmented
          label={t.overview.show}
          value={mode}
          onChange={setMode}
          options={[
            { value: "kills", label: t.common.kills },
            { value: "buildings", label: t.overview.buildings },
          ]}
        />
      }
      legend={
        mode === "kills" ? (
          <>
            <LegendItem color="var(--div-pos)" shape="circle" label={allyLabel} />
            <LegendItem color="var(--div-neg)" shape="circle" label={enemyLabel} />
          </>
        ) : (
          <>
            {[true, false].map((ally) => (
              <span key={String(ally)} className="inline-flex items-center gap-1.5">
                <span className="flex size-4 items-center justify-center rounded-full" style={{ background: MAP_INK }}>
                  <img src={buildingIcon("TOWER_BUILDING", ally)} alt="" className="size-3.5" />
                </span>
                {ally ? t.overview.yours : t.overview.theirs}
              </span>
            ))}
            <span className="text-ink-3">{t.overview.faded}</span>
          </>
        )
      }
      table={
        mode === "kills"
          ? {
              columns: [t.overview.time, t.overview.killer, t.overview.victim],
              rows: shownKills.map((k) => [clock(k.t / 1000), nameOf(k.killer), nameOf(k.victim)]),
            }
          : {
              columns: [t.overview.time, t.overview.building, t.overview.lostBy],
              rows: buildings.filter(past).map((b) => [clock(b.t / 1000), objectiveLabel(t, b), b.ally ? t.common.enemyTeam : t.common.yourTeam]),
            }
      }
    >
      <div className="mx-auto w-full max-w-md px-2">
        <div role="img" aria-label={`${t.overview.mapTitle[mode]}${time ? ` · ${time}` : ""}`} className="relative aspect-square w-full overflow-hidden rounded-lg" style={{ background: MAP_INK }}>
          <img src={map.image} alt="" draggable={false} className="absolute inset-0 size-full select-none" />

          {mode === "buildings" &&
            spots.map(({ spot, ally, destroyed }) => {
              const gone = destroyed.filter(past);
              const fresh = destroyed.some(now);
              const name = objectiveLabel(t, { ...spot, t: 0, subType: null, teamId: 0, killer: 0 });
              return (
                <span
                  key={`${spot.x},${spot.y}`}
                  className={clsx(mark, "size-[9%]", fresh && "z-10 ring-2 ring-white", !gone.length && "opacity-30 grayscale")}
                  style={place(spot.x, spot.y)}
                  {...pointable(
                    { minute: gone.at(-1)?.minute ?? -1 },
                    <TooltipBox
                      title={`${name} · ${ally ? t.common.yourTeam : t.common.enemyTeam}`}
                      rows={gone.map((b) => ({ key: b.key, label: b.killer ? t.match.lastHit(nameOf(b.killer)) : t.match.lastHit(t.match.minions), value: clock(b.t / 1000) }))}
                      footer={gone.length ? undefined : t.overview.standing}
                    />,
                  )}
                >
                  <img src={buildingIcon(spot.type, ally)} alt="" draggable={false} className="size-full" />
                </span>
              );
            })}

          {(mode === "kills" ? shownKills : kills.filter(now)).map((k) => (
            <span
              key={k.key}
              className={clsx(mark, "size-6", now(k) ? "z-10" : at !== null && "opacity-55")}
              style={place(k.x, k.y)}
              {...pointable(
                k,
                <TooltipBox
                  title={clock(k.t / 1000)}
                  rows={[{ key: "k", color: k.ally ? "var(--div-pos)" : "var(--div-neg)", shape: "square", label: t.match.killed(nameOf(k.victim)), value: nameOf(k.killer) }]}
                  footer={k.assists.length ? t.overview.assisted(k.assists.map(nameOf).join(", ")) : undefined}
                />,
              )}
            >
              <span
                className="rounded-full"
                style={{
                  width: now(k) ? 13 : 10,
                  height: now(k) ? 13 : 10,
                  background: k.ally ? "var(--div-pos)" : "var(--div-neg)",
                  boxShadow: `0 0 0 2px ${now(k) ? "#fff" : MAP_INK}`,
                }}
              />
            </span>
          ))}

          {/* Monsters all die in the same few places, so only the minute shown has them. */}
          {monsters.map((o) => (
            <span
              key={o.key}
              className={clsx(mark, "z-10 size-[9%] ring-2")}
              style={{ ...place(o.x!, o.y!), background: MAP_INK, ["--tw-ring-color" as string]: o.ally ? "var(--div-pos)" : "var(--div-neg)" }}
              {...pointable(o, <TooltipBox title={clock(o.t / 1000)} rows={[{ key: "o", color: o.ally ? "var(--div-pos)" : "var(--div-neg)", shape: "square", label: o.ally ? t.common.yourTeam : t.common.enemyTeam, value: objectiveLabel(t, o) }]} />)}
            >
              <GameIcon src={objectiveIcon(o.type, o.subType)} size={24} className="size-[85%]!" />
            </span>
          ))}

          {time !== null && (
            <span className="tnum absolute top-2 left-2 z-20 flex items-center gap-1 rounded-md bg-black/75 px-2 py-1 text-sm font-semibold text-white">
              {time}
              {minute.kept !== null && (
                <button type="button" onClick={() => minute.keep(null)} aria-label={t.overview.wholeGame} title={t.overview.wholeGame} className="-mr-1 rounded p-0.5 hover:bg-white/20">
                  <X size={14} />
                </button>
              )}
            </span>
          )}
        </div>

        <div className="mt-3 space-y-2">
          {[true, false].map((ally) =>
            mode === "kills" ? (
              <TeamPicker
                key={String(ally)}
                ally={ally}
                players={players.filter((p) => (p.teamId === focusTeam) === ally)}
                picked={picked}
                onToggle={(id) => setPicked((before) => new Set(before.has(id) ? [...before].filter((x) => x !== id) : [...before, id]))}
                nameOf={nameOf}
              />
            ) : (
              <Destroyed key={String(ally)} ally={ally} buildings={buildings.filter((b) => b.ally === ally && past(b))} />
            ),
          )}
        </div>
        {/* Two lines kept, so that the cards do not change height under the pointer. */}
        <p className="mt-2 min-h-8 text-xs text-ink-3">{mode === "kills" && !picked.size && at === null ? t.overview.pickHint : t.overview.followHint}</p>
      </div>
      {tip.node}
    </ChartCard>
  );
}

const otherTeam = (team: number) => (team === 100 ? 200 : 100);

/** A team's champions on a line, as in the client: picking some keeps only the kills they are in, as killer or victim. */
function TeamPicker({ ally, players, picked, onToggle, nameOf }: { ally: boolean; players: ParticipantDetail[]; picked: ReadonlySet<number>; onToggle: (id: number) => void; nameOf: (id: number) => string }) {
  const t = useT();
  const color = ally ? "var(--div-pos)" : "var(--div-neg)";
  return (
    <div role="group" aria-label={ally ? t.common.yourTeam : t.common.enemyTeam} className="relative flex h-9 items-center justify-between">
      <span aria-hidden className="absolute inset-x-4 h-px opacity-60" style={{ background: color }} />
      {players.map((p) => {
        const on = picked.has(p.participantId);
        const name = `${p.gameName ? `${p.gameName} · ` : ""}${nameOf(p.participantId)}`;
        return (
          <button
            key={p.participantId}
            type="button"
            aria-pressed={on}
            aria-label={t.overview.only(name)}
            title={name}
            onClick={() => onToggle(p.participantId)}
            className="relative flex rounded-full bg-surface"
            style={{ boxShadow: `0 0 0 2px ${color}${on ? ", 0 0 0 4px var(--ink)" : ""}` }}
          >
            <ChampionIcon id={p.championId} size={32} className={clsx("rounded-full! transition", picked.size > 0 && !on && "opacity-40 grayscale")} />
          </button>
        );
      })}
    </div>
  );
}

/** What a team has destroyed so far, in the other side's color as on the map. */
function Destroyed({ ally, buildings }: { ally: boolean; buildings: TimelineObjective[] }) {
  const t = useT();
  return (
    <div className="flex h-9 items-center gap-3 text-sm">
      <span className="min-w-0 flex-1 truncate text-ink-2">{t.overview.destroyedBy(ally ? t.common.yourTeam : t.common.enemyTeam)}</span>
      {(["TOWER_BUILDING", "INHIBITOR_BUILDING"] as const).map((type) => {
        const n = buildings.filter((b) => b.type === type).length;
        return (
          <span key={type} title={(type === "TOWER_BUILDING" ? t.match.teamObjectives.tower : t.match.teamObjectives.inhibitor)(n)} className="tnum flex w-14 items-center gap-1 font-semibold text-ink">
            <span className="flex size-6 items-center justify-center rounded-full" style={{ background: MAP_INK }}>
              <img src={buildingIcon(type, !ally)} alt="" className="size-5" />
            </span>
            {n}
          </span>
        );
      })}
    </div>
  );
}
