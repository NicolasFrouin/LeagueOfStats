import type { ParticipantDetail } from "@los/shared";
import clsx from "clsx";
import { useEffect, useRef } from "react";
import { ChartCard } from "../../charts/kit.tsx";
import { EmptyState } from "../../components/ui.tsx";
import { useT } from "../../i18n/index.tsx";
import { useStatic } from "../../lib/api.ts";
import { championName } from "../../lib/ddragon.ts";
import { clock } from "../../lib/format.ts";
import { isBuilding, Killer, objectiveLabel, Taken, teamColor, type GameObjective } from "./events.tsx";

/**
 * The objectives in order, following the minute shown: it is kept in sight, and what comes after it fades. Pointing at one
 * (or focusing it) shows its minute and its place on the map; a click keeps it, for touch screens.
 * Beside a chart, the list is as tall as the chart and scrolls inside its card; on a phone, it is short enough to fit on
 * the screen with the map.
 */
export function Objectives({
  objectives,
  players,
  at,
  active,
  pointed,
  picked,
  onPoint,
  onPick,
  className,
}: {
  objectives: GameObjective[];
  players: Map<number, ParticipantDetail>;
  /** The minute shown, or null for the whole game. */
  at: number | null;
  active: string | null;
  /** The minute comes from this list rather than from the chart. */
  pointed: boolean;
  picked: string | null;
  onPoint: (objective: GameObjective | null) => void;
  onPick: (objective: GameObjective | null) => void;
  className?: string;
}) {
  const t = useT();
  const { data: statics } = useStatic();
  const list = useRef<HTMLUListElement>(null);
  // Not while the list itself is pointed at: its rows would move away from under the pointer.
  const reached = pointed || at === null ? null : Math.max(0, objectives.findLastIndex((o) => (active === null ? o.minute <= at : o.key === active)));
  useEffect(() => {
    const row = (reached === null ? undefined : list.current?.children[reached]) as HTMLElement | undefined;
    if (row && list.current) list.current.scrollTop = row.offsetTop - list.current.clientHeight / 2 + row.offsetHeight / 2;
  }, [reached]);

  return (
    // Out of the flow, so that a long list does not make the row taller than the chart.
    <div className={clsx("relative min-w-0 lg:min-h-80", className)}>
      <ChartCard title={t.match.objectives} subtitle={t.match.objectivesSubtitle} className="lg:absolute lg:inset-0">
        {!objectives.length && <EmptyState title={t.match.noObjectives} />}
        <ul ref={list} className="relative max-h-56 space-y-0.5 overflow-y-auto px-2 text-sm lg:h-full lg:max-h-none">
          {objectives.map((o) => {
            const killer = players.get(o.killer);
            const team = o.ally ? t.common.yourTeam : t.common.enemyTeam;
            const by = killer ? `${killer.gameName} · ${championName(statics, killer.championId)}` : isBuilding(o) ? t.match.minions : null;
            return (
              <li key={o.key}>
                <button
                  type="button"
                  aria-pressed={picked === o.key}
                  title={by ? t.match.lastHit(by) : undefined}
                  onPointerEnter={() => onPoint(o)}
                  onPointerLeave={() => onPoint(null)}
                  onFocus={() => onPoint(o)}
                  onBlur={() => onPoint(null)}
                  onClick={() => onPick(picked === o.key ? null : o)}
                  className={clsx(
                    "flex w-full items-center gap-2.5 rounded px-2 py-1 text-left transition-opacity",
                    active === o.key || o.minute === at ? "bg-surface-3" : "hover:bg-surface-2",
                    at !== null && o.minute > at && "opacity-40",
                  )}
                >
                  <span className="tnum w-9 shrink-0 text-xs text-ink-3">{clock(o.t / 1000)}</span>
                  <span className="inline-block size-2 shrink-0 rounded-full" style={{ background: teamColor(o.ally) }} role="img" aria-label={team} />
                  <Taken objective={o} size={22} />
                  <span className="min-w-0 flex-1 truncate text-ink">{objectiveLabel(t, o)}</span>
                  {by && <Killer player={killer} ally={o.ally} building={isBuilding(o)} size={20} />}
                </button>
              </li>
            );
          })}
        </ul>
      </ChartCard>
    </div>
  );
}
