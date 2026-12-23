import type { ParticipantDetail } from "@los/shared";
import clsx from "clsx";
import { X } from "lucide-react";
import { useEffect, useState, type PointerEvent, type ReactNode } from "react";
import type { GameMinute } from "../../charts/gold.tsx";
import { ChartCard, LegendItem, TooltipBox, useHoverTip } from "../../charts/kit.tsx";
import { MapFrame, MapLayer, useMapZoom } from "../../charts/mapZoom.tsx";
import { GameIcon, objectiveIcon } from "../../components/gameIcons.tsx";
import { ChampionIcon } from "../../components/icons.tsx";
import { Segmented } from "../../components/ui.tsx";
import { useT } from "../../i18n/index.tsx";
import { clock } from "../../lib/format.ts";
import { buildingAt, buildingIcon, MAP_INK, onMap, type BuildingSpot, type GameMap } from "../../lib/gameMaps.ts";
import { markScale, reveal } from "../../lib/mapView.ts";
import { Fight, isBuilding, Killer, objectiveLabel, teamColor, type GameKill, type GameObjective } from "./events.tsx";

/**
 * The game's kills or fallen buildings on the client's map: all of them, or what had happened by the minute shown, with
 * that minute's own events standing out.
 */
export function EventMap({
  map,
  kills,
  objectives,
  players,
  focusTeam,
  minute,
  time,
  active,
  nameOf,
  onHint,
}: {
  map: GameMap;
  kills: GameKill[];
  objectives: GameObjective[];
  players: ParticipantDetail[];
  focusTeam: number;
  minute: GameMinute;
  /** The game clock at the minute shown, or null for the whole game. */
  time: string | null;
  /** The objective pointed at in the list: named on the map, whatever it shows. */
  active: GameObjective | null;
  nameOf: (participant: number) => string;
  onHint: (minute: number | null) => void;
}) {
  const t = useT();
  const [mode, setMode] = useState<"kills" | "buildings">("kills");
  const [picked, setPicked] = useState<ReadonlySet<number>>(new Set());
  const tip = useHoverTip();
  const zoom = useMapZoom();
  const { change } = zoom;
  // An objective pointed at in the list may be out of the part in sight.
  const target = active && active.x !== null && active.y !== null ? onMap(map, active.x, active.y) : null;
  const [left, top] = [target?.left, target?.top];
  useEffect(() => {
    if (left !== undefined && top !== undefined) change((v) => reveal(v, left, top), true);
  }, [left, top, change]);
  const { at } = minute;
  const byId = new Map(players.map((p) => [p.participantId, p]));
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
  // Marks are sized against the window, whatever the zoom, and grow a little with it.
  const grow = markScale(zoom.view.z);
  const sized = (percent: number) => ({ width: `${(percent * grow) / zoom.view.z}%`, height: `${(percent * grow) / zoom.view.z}%` });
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
        <MapFrame zoom={zoom} label={`${t.overview.mapTitle[mode]}${time ? ` · ${time}` : ""}`} className="aspect-square w-full" style={{ background: MAP_INK }}>
          <MapLayer zoom={zoom}>
            <img src={map.image} alt="" draggable={false} className="absolute inset-0 size-full select-none" />

            {mode === "buildings" &&
              spots.map(({ spot, ally, destroyed }) => {
                const gone = destroyed.filter(past);
                const fresh = destroyed.some(now);
                const name = objectiveLabel(t, { ...spot, subType: null });
                return (
                  <span
                    key={`${spot.x},${spot.y}`}
                    className={clsx(mark, fresh && "z-10 ring-2 ring-white", !gone.length && "opacity-30 grayscale")}
                    style={{ ...place(spot.x, spot.y), ...sized(9) }}
                    {...pointable(
                      { minute: gone.at(-1)?.minute ?? -1 },
                      <TooltipBox
                        title={`${name} · ${ally ? t.common.yourTeam : t.common.enemyTeam}`}
                        rows={gone.map((b) => ({ key: b.key, label: <Killer player={byId.get(b.killer)} ally={b.ally} building size={20} />, value: clock(b.t / 1000) }))}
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
                className={clsx(mark, now(k) ? "z-10" : at !== null && "opacity-55")}
                style={{ ...place(k.x, k.y), width: 24 * grow, height: 24 * grow }}
                {...pointable(
                  k,
                  <TooltipBox
                    title={clock(k.t / 1000)}
                    rows={[]}
                    footer={
                      <span className="flex items-center gap-3">
                        <Fight killer={<Killer player={byId.get(k.killer)} ally={k.ally} building={false} />}>
                          <Killer player={byId.get(k.victim)} ally={!k.ally} building={false} />
                        </Fight>
                        {k.assists.length > 0 && (
                          <span className="flex items-center gap-1.5 border-l border-line pl-3">
                            {t.overview.assists}
                            {k.assists.map((id) => (
                              <Killer key={id} player={byId.get(id)} ally={k.ally} building={false} size={18} />
                            ))}
                          </span>
                        )}
                      </span>
                    }
                  />,
                )}
              >
                <span
                  className="rounded-full"
                  style={{
                    width: (now(k) ? 13 : 10) * grow,
                    height: (now(k) ? 13 : 10) * grow,
                    background: teamColor(k.ally),
                    boxShadow: `0 0 0 2px ${now(k) ? "#fff" : MAP_INK}`,
                  }}
                />
              </span>
            ))}

            {/* Monsters all die in the same few places, so only the minute shown has them. */}
            {monsters.map((o) => (
              <span
                key={o.key}
                className={clsx(mark, "z-10 ring-2")}
                style={{ ...place(o.x!, o.y!), ...sized(9), background: MAP_INK, ["--tw-ring-color" as string]: teamColor(o.ally) }}
                {...pointable(o, <TooltipBox title={clock(o.t / 1000)} rows={[{ key: "o", color: teamColor(o.ally), shape: "square", label: o.ally ? t.common.yourTeam : t.common.enemyTeam, value: objectiveLabel(t, o) }]} />)}
              >
                <GameIcon src={objectiveIcon(o.type, o.subType)} size={24} className="size-[85%]!" />
              </span>
            ))}

            {active && active.x !== null && active.y !== null && (
              <span className={clsx(mark, "pointer-events-none z-20 ring-3 ring-white")} style={{ ...place(active.x, active.y), ...sized(11), background: MAP_INK }}>
                {isBuilding(active) ? <img src={buildingIcon(active.type as BuildingSpot["type"], !active.ally)} alt="" className="size-full" /> : <GameIcon src={objectiveIcon(active.type, active.subType)} size={28} className="size-[85%]!" />}
              </span>
            )}
          </MapLayer>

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
        </MapFrame>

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
        <p className="mt-2 min-h-8 text-xs text-ink-3">{minute.kept !== null && time ? t.overview.keptHint(time) : mode === "kills" && !picked.size && at === null ? t.overview.pickHint : t.overview.followHint}</p>
      </div>
      {tip.node}
    </ChartCard>
  );
}

const otherTeam = (team: number) => (team === 100 ? 200 : 100);

/** A team's champions on a line, as in the client: picking some keeps only the kills they are in, as killer or victim. */
function TeamPicker({ ally, players, picked, onToggle, nameOf }: { ally: boolean; players: ParticipantDetail[]; picked: ReadonlySet<number>; onToggle: (id: number) => void; nameOf: (id: number) => string }) {
  const t = useT();
  const color = teamColor(ally);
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
function Destroyed({ ally, buildings }: { ally: boolean; buildings: GameObjective[] }) {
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
