import { PARTICIPANT_STAT_GROUPS, TIME_STATS, type ParticipantDetail, type ParticipantStatGroup } from "@los/shared";
import clsx from "clsx";
import { ChevronDown, Eye } from "lucide-react";
import { useState } from "react";
import { GameIcon, statIcon } from "../../components/gameIcons.tsx";
import { ChampionIcon } from "../../components/icons.tsx";
import { AccountDot, Button, Card, CardHeader } from "../../components/ui.tsx";
import { useT } from "../../i18n/index.tsx";
import { useStatic } from "../../lib/api.ts";
import { championName } from "../../lib/ddragon.ts";
import { clock, int } from "../../lib/format.ts";

/** Every listed end-of-game stat for the ten players, folded away until asked for. */
export function AllStats({ players, focus, onFocus }: { players: ParticipantDetail[]; focus: ParticipantDetail; onFocus: (id: number) => void }) {
  const t = useT();
  const { data: statics } = useStatic();
  const [open, setOpen] = useState(false);
  if (!players.some((p) => Object.keys(p.stats).length)) return null;
  const firstEnemy = players.findIndex((p) => p.teamId !== players[0].teamId);
  const cell = (i: number) => clsx(i === firstEnemy && "border-l border-line", players[i].participantId === focus.participantId && "bg-accent-soft");
  return (
    <Card>
      <CardHeader
        title={t.stats.title}
        subtitle={t.stats.subtitle}
        actions={
          <Button variant="ghost" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? t.stats.hide : t.stats.show}
            <ChevronDown size={15} className={clsx("transition", open && "rotate-180")} />
          </Button>
        }
      />
      {open && (
        <div className="overflow-x-auto pb-3">
          <table className="tnum w-full min-w-[820px] text-xs">
            <thead>
              <tr>
                <th scope="col" className="sticky left-0 z-10 bg-surface pl-4">
                  <span className="sr-only">{t.common.player}</span>
                </th>
                {players.map((p, i) => (
                  <th key={p.participantId} scope="col" className={clsx("px-1 py-2 font-normal", cell(i))}>
                    <button type="button" onClick={() => onFocus(p.participantId)} title={`${p.gameName} · ${championName(statics, p.championId)}`} className="mx-auto flex flex-col items-center gap-1">
                      <ChampionIcon id={p.championId} size={26} />
                      <span className="flex max-w-[4.5rem] items-center gap-1 text-[11px] text-ink-2">
                        <AccountDot color={p.color} size={6} />
                        <span className="truncate">{p.gameName || championName(statics, p.championId)}</span>
                      </span>
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            {(Object.entries(PARTICIPANT_STAT_GROUPS) as [ParticipantStatGroup, readonly (keyof ParticipantDetail["stats"])[]][]).map(([group, keys]) => {
              const rows = keys.filter((key) => players.some((p) => p.stats[key] !== undefined));
              if (!rows.length) return null;
              // A group with icons gives every row the room for one, so the labels line up.
              const iconed = rows.some((key) => statIcon(key));
              return (
                <tbody key={group}>
                  <tr>
                    <th scope="colgroup" colSpan={players.length + 1} className="px-4 pt-4 pb-1 text-left text-[11px] font-semibold tracking-wide text-ink-3 uppercase">
                      {t.stats.groups[group]}
                    </th>
                  </tr>
                  {rows.map((key) => {
                    const values = players.map((p) => p.stats[key]);
                    const max = Math.max(...values.map((v) => v ?? 0));
                    return (
                      <tr key={key} className="border-t border-line">
                        <th scope="row" className="sticky left-0 z-10 bg-surface py-1.5 pr-3 pl-4 text-left font-normal whitespace-nowrap text-ink-2">
                          <span className="flex items-center gap-1.5">
                            {iconed && (key === "visionScore" ? <Eye aria-hidden size={16} className="shrink-0 text-ink-3" /> : <GameIcon src={statIcon(key)} size={16} />)}
                            {t.stats.labels[key]}
                          </span>
                        </th>
                        {values.map((v, i) => {
                          const top = v !== undefined && max > 0 && v === max;
                          return (
                            <td key={i} className={clsx("px-1 text-center", cell(i), top ? "font-semibold text-ink" : "text-ink-2")} title={top ? t.stats.highest : undefined}>
                              {v === undefined ? "–" : TIME_STATS.includes(key) ? clock(v) : int(v)}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              );
            })}
          </table>
        </div>
      )}
    </Card>
  );
}
