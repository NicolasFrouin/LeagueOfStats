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
 * Beside the map, the list is as tall as the map and scrolls inside its card; under it on a phone, it is short enough for
 * both to fit on the screen.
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
  const card = (
    <ChartCard title={t.match.objectives} subtitle={mappable ? t.match.objectivesSubtitle : undefined} className={clsx(mappable && "md:absolute md:inset-0")}>
      {!objectives.length && <EmptyState title={t.match.noObjectives} />}
      <ul className={clsx("@container space-y-0.5 overflow-y-auto px-2 pb-2 text-sm", mappable ? "max-h-56 md:h-full md:max-h-none" : "max-h-80")}>
        {objectives.map((o, i) => {
          const team = o.teamId === focusTeam ? t.common.yourTeam : t.common.enemyTeam;
          const killer = o.killer ? participants.find((p) => p.participantId === o.killer) : undefined;
          const content = (
            <>
              <span className="tnum w-10 shrink-0 text-xs text-ink-3">{clock(o.t / 1000)}</span>
              <span className="inline-block size-2 shrink-0 rounded-full" style={{ background: o.teamId === focusTeam ? "var(--div-pos)" : "var(--div-neg)" }} />
              <GameIcon src={objectiveIcon(o.type, o.subType)} size={20} />
              <span className="min-w-0">
                <span className="block truncate text-ink">{objectiveLabel(t, o)}</span>
                {/* In a narrow list, under the name rather than beside it, which would cut the name short. */}
                <span className="block text-xs text-ink-2 @sm:hidden">{team}</span>
              </span>
              <span className="ml-auto flex shrink-0 items-center gap-2 text-xs text-ink-2">
                {killer ? (
                  <span title={t.match.lastHit(`${killer.gameName} · ${championName(statics, killer.championId)}`)} className="inline-flex">
                    <ChampionIcon id={killer.championId} size={18} />
                  </span>
                ) : (
                  o.type.endsWith("_BUILDING") && <span className="text-ink-3">{t.match.minions}</span>
                )}
                <span className="hidden @sm:inline">{team}</span>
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
                  className={clsx("flex w-full items-center gap-2 rounded px-2 py-1 text-left @sm:gap-3", active === i ? "bg-surface-3" : "hover:bg-surface-2")}
                >
                  {content}
                </button>
              ) : (
                <div className="flex items-center gap-2 rounded px-2 py-1 @sm:gap-3">{content}</div>
              )}
            </li>
          );
        })}
      </ul>
    </ChartCard>
  );
  // Out of the flow, so that a long list does not make the row taller than the map.
  return mappable ? <div className="relative min-w-0 md:min-h-80">{card}</div> : card;
}
