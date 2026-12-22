import type { ParticipantDetail, TimelineObjective } from "@los/shared";
import clsx from "clsx";
import { ChartCard } from "../../charts/kit.tsx";
import { GameIcon, objectiveIcon } from "../../components/gameIcons.tsx";
import { ChampionIcon } from "../../components/icons.tsx";
import { EmptyState } from "../../components/ui.tsx";
import { useT } from "../../i18n/index.tsx";
import { useStatic } from "../../lib/api.ts";
import { championName } from "../../lib/ddragon.ts";
import { clock } from "../../lib/format.ts";

/** Dragons by their element ("Infernal Drake"), buildings by lane and tier ("Bot outer tower"), the rest by type. */
export function objectiveLabel(t: ReturnType<typeof useT>, o: TimelineObjective) {
  if (o.type === "TOWER_BUILDING" || o.type === "INHIBITOR_BUILDING") return t.match.building(o.type, o.lane, o.tower);
  return (o.subType ? t.objectives[o.subType] : undefined) ?? t.objectives[o.type] ?? o.type.replace(/_/g, " ").toLowerCase();
}

/**
 * Pointing at an objective (or focusing it) shows where it was on the map; a click keeps it shown, for touch screens.
 */
export function Objectives({
  objectives,
  focusTeam,
  participants,
  mappable,
  active,
  pinned,
  onHover,
  onPin,
}: {
  objectives: TimelineObjective[];
  focusTeam: number;
  participants: ParticipantDetail[];
  mappable: boolean;
  active: number | null;
  pinned: number | null;
  onHover: (index: number | null) => void;
  onPin: (index: number | null) => void;
}) {
  const t = useT();
  const { data: statics } = useStatic();
  return (
    <ChartCard title={t.match.objectives} subtitle={mappable ? t.match.objectivesSubtitle : undefined}>
      {!objectives.length && <EmptyState title={t.match.noObjectives} />}
      <ul className="max-h-80 space-y-0.5 overflow-y-auto px-2 pb-2 text-sm">
        {objectives.map((o, i) => {
          const killer = o.killer ? participants.find((p) => p.participantId === o.killer) : undefined;
          const content = (
            <>
              <span className="tnum w-10 shrink-0 text-xs text-ink-3">{clock(o.t / 1000)}</span>
              <span className="inline-block size-2 shrink-0 rounded-full" style={{ background: o.teamId === focusTeam ? "var(--div-pos)" : "var(--div-neg)" }} />
              <GameIcon src={objectiveIcon(o.type, o.subType)} size={20} />
              <span className="min-w-0 truncate text-ink">{objectiveLabel(t, o)}</span>
              <span className="ml-auto flex shrink-0 items-center gap-2 text-xs text-ink-2">
                {killer ? (
                  <span title={t.match.lastHit(`${killer.gameName} · ${championName(statics, killer.championId)}`)} className="inline-flex">
                    <ChampionIcon id={killer.championId} size={18} />
                  </span>
                ) : (
                  o.type.endsWith("_BUILDING") && <span className="text-ink-3">{t.match.minions}</span>
                )}
                {o.teamId === focusTeam ? t.common.yourTeam : t.common.enemyTeam}
              </span>
            </>
          );
          const located = mappable && o.x !== null;
          return (
            <li key={i}>
              {located ? (
                <button
                  type="button"
                  aria-pressed={pinned === i}
                  onPointerEnter={() => onHover(i)}
                  onPointerLeave={() => onHover(null)}
                  onFocus={() => onHover(i)}
                  onBlur={() => onHover(null)}
                  onClick={() => onPin(pinned === i ? null : i)}
                  className={clsx("flex w-full items-center gap-3 rounded px-2 py-1 text-left", active === i ? "bg-surface-3" : "hover:bg-surface-2")}
                >
                  {content}
                </button>
              ) : (
                <div className="flex items-center gap-3 rounded px-2 py-1">{content}</div>
              )}
            </li>
          );
        })}
      </ul>
    </ChartCard>
  );
}
