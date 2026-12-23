import { FEATS, PARTICIPANT_STAT_GROUPS, TIME_FEATS, TIME_STATS, type Feat, type ParticipantDetail, type ParticipantStatGroup, type ParticipantStatKey } from "@los/shared";
import clsx from "clsx";
import { ChevronDown, Eye } from "lucide-react";
import { useState, type ReactNode } from "react";
import { FeatName } from "../../components/FeatName.tsx";
import { GameIcon, statIcon } from "../../components/gameIcons.tsx";
import { ChampionIcon } from "../../components/icons.tsx";
import { AccountDot, Button, Card, CardHeader } from "../../components/ui.tsx";
import { useT } from "../../i18n/index.tsx";
import { useStatic } from "../../lib/api.ts";
import { teamsByPlace } from "../../lib/arena.ts";
import { championName } from "../../lib/ddragon.ts";
import { clock, int } from "../../lib/format.ts";

interface StatGroup {
  title: string;
  rows: {
    key: string;
    label: ReactNode;
    value: (p: ParticipantDetail) => number | null | undefined;
    time?: boolean;
    icon?: ReactNode;
    /** A moment of the game, where the earliest is the best. */
    lowest?: boolean;
  }[];
}

/** Feats that are already among the end-of-game stats. */
const LISTED: readonly Feat[] = ["killingSpree", "criticalStrike"];
const AT_MINUTES = ["cs10", "gold10", "xp10", "gold15"] as const;

function rowIcon(key: ParticipantStatKey): ReactNode {
  if (key === "visionScore") return <Eye aria-hidden size={16} className="shrink-0 text-ink-3" />;
  const src = statIcon(key);
  return src ? <GameIcon src={src} size={16} /> : undefined;
}

/** Every listed end-of-game stat, and the feats, for every player, folded away until asked for. */
export function AllStats({ players, focus, onFocus }: { players: ParticipantDetail[]; focus: ParticipantDetail; onFocus: (id: number) => void }) {
  const t = useT();
  const { data: statics } = useStatic();
  const [open, setOpen] = useState(false);
  const arena = players.some((p) => p.placement !== null);
  if (!players.some((p) => Object.keys(p.stats).length)) return null;
  const cell = (i: number) => clsx(i > 0 && players[i].teamId !== players[i - 1].teamId && "border-l border-line", players[i].participantId === focus.participantId && "bg-accent-soft");
  const groups: StatGroup[] = (Object.entries(PARTICIPANT_STAT_GROUPS) as [ParticipantStatGroup, readonly ParticipantStatKey[]][]).map(([group, keys]) => ({
    title: t.stats.groups[group],
    rows: keys.map((key) => ({ key, label: t.stats.labels[key], value: (p) => p.stats[key], time: TIME_STATS.includes(key), icon: rowIcon(key) })),
  }));
  // After the fighting itself.
  groups.splice(
    2,
    0,
    {
      title: t.feats.title,
      // Most feats are rare: only those someone managed.
      rows: FEATS.filter((feat) => !LISTED.includes(feat) && players.some((p) => p.feats.counts?.[feat])).map((feat) => ({
        key: feat,
        label: <FeatName feat={feat} />,
        value: (p) => p.feats.counts?.[feat],
        time: TIME_FEATS.includes(feat),
        lowest: TIME_FEATS.includes(feat),
      })),
    },
    { title: t.stats.atMinutes, rows: AT_MINUTES.map((key) => ({ key, label: t.lane[key], value: (p) => p[key] })) },
  );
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
          <table className="tnum w-full text-xs" style={{ minWidth: 220 + players.length * 60 }}>
            <thead>
              {arena && (
                <tr>
                  <td className="sticky left-0 z-10 bg-surface" />
                  {teamsByPlace(players, focus.teamId).map((team, i) => (
                    <th key={team.teamId} scope="colgroup" colSpan={team.players.length} className={clsx("pt-1 text-center font-medium text-ink-2", i > 0 && "border-l border-line")}>
                      {team.placement && t.arena.place(team.placement)}
                    </th>
                  ))}
                </tr>
              )}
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
            {groups.map((group) => {
              // Arena has no minions, towers nor wards: a row of zeros there is not a number anyone got.
              const rows = group.rows.filter((row) => players.some((p) => (arena ? row.value(p) : (row.value(p) ?? undefined) !== undefined)));
              if (!rows.length) return null;
              // A group with icons gives every row the room for one, so the labels line up.
              const iconed = rows.some((row) => row.icon);
              return (
                <tbody key={group.title}>
                  <tr>
                    <th scope="colgroup" colSpan={players.length + 1} className="px-4 pt-4 pb-1 text-left text-[11px] font-semibold tracking-wide text-ink-3 uppercase">
                      {group.title}
                    </th>
                  </tr>
                  {rows.map((row) => {
                    const values = players.map(row.value);
                    const best = values.reduce<number>((best, v) => (v && (!best || (row.lowest ? v < best : v > best)) ? v : best), 0);
                    return (
                      <tr key={row.key} className="border-t border-line">
                        <th scope="row" className="sticky left-0 z-10 bg-surface py-1.5 pr-3 pl-4 text-left font-normal whitespace-nowrap text-ink-2">
                          <span className="flex items-center gap-1.5">
                            {iconed && (row.icon ?? <GameIcon src={null} size={16} />)}
                            {row.label}
                          </span>
                        </th>
                        {values.map((v, i) => {
                          const top = best > 0 && v === best;
                          return (
                            <td key={i} className={clsx("px-1 text-center", cell(i), top ? "font-semibold text-ink" : "text-ink-2")} title={top ? (row.lowest ? t.stats.earliest : t.stats.highest) : undefined}>
                              {v === undefined || v === null ? "–" : row.time ? clock(v) : int(v)}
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
