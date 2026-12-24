import type { GameRanksDto, ParticipantDetail, Position, RankedQueueType, TeamDetail } from "@los/shared";
import clsx from "clsx";
import { GAME_ICONS, GameIcon, type GameIconName } from "../../components/gameIcons.tsx";
import { ChampionIcon, ItemIcon, QuestSlot, RuneIcon, SpellIcon } from "../../components/icons.tsx";
import { MultikillBadge } from "../../components/Multikills.tsx";
import { AverageRank, RankCell } from "../../components/ranks.tsx";
import { AccountDot, Card, Result } from "../../components/ui.tsx";
import { useT } from "../../i18n/index.tsx";
import { useStatic } from "../../lib/api.ts";
import { championName } from "../../lib/ddragon.ts";
import { clock, compact, kdaRatio, one } from "../../lib/format.ts";
import { averageRank } from "../../lib/ranks.ts";

/** A team's objectives in the scoreboard header, with their icon; only those either team took are shown. */
export const TEAM_OBJECTIVES = [
  ["tower", "tower"],
  ["inhibitor", "inhibitor"],
  ["horde", "voidgrub"],
  ["riftHerald", "herald"],
  ["dragon", "dragon"],
  ["baron", "baron"],
  ["atakhan", "atakhan"],
] as const satisfies readonly (readonly [Exclude<keyof TeamDetail["objectives"], "champion">, GameIconName])[];
type TeamObjective = (typeof TEAM_OBJECTIVES)[number];

/** Champion, level, spells and runes (none in Arena), then who played it. */
export function PlayerCell({ player: p }: { player: ParticipantDetail }) {
  const t = useT();
  const { data: statics } = useStatic();
  return (
    <div className="flex items-center gap-2">
      <div className="relative shrink-0">
        <ChampionIcon id={p.championId} size={32} />
        <span className="absolute -right-1 -bottom-1 rounded bg-surface-3 px-0.5 text-[9px] font-semibold">{p.champLevel}</span>
      </div>
      <div className="flex shrink-0 flex-col gap-0.5">
        <SpellIcon id={p.spells[0]} size={15} />
        <SpellIcon id={p.spells[1]} size={15} />
      </div>
      {p.keystone > 0 && (
        <div className="flex shrink-0 flex-col gap-0.5">
          <RuneIcon id={p.keystone} size={15} />
          <RuneIcon id={p.subStyle} size={15} />
        </div>
      )}
      <div className="min-w-0">
        <div className="flex items-center gap-1.5 font-medium text-ink">
          <AccountDot color={p.color} />
          <span className="truncate" title={`${p.gameName}#${p.tagLine}`}>
            {p.gameName} <span className="font-normal text-ink-3">#{p.tagLine}</span>
          </span>
        </div>
        <div className="truncate text-xs text-ink-2">
          {championName(statics, p.championId)}
          {p.position ? ` · ${t.positions[p.position as Position] ?? p.position}` : ""}
        </div>
      </div>
    </div>
  );
}

export function DamageBar({ value, max, className = "w-28" }: { value: number; max: number; className?: string }) {
  return (
    <div className="flex items-center gap-2">
      <div className={clsx("h-2 overflow-hidden rounded-full bg-surface-3", className)}>
        <div className="h-full rounded-full" style={{ width: `${(value / max) * 100}%`, background: "var(--s1)" }} />
      </div>
      <span className="text-xs text-ink">{compact(value)}</span>
    </div>
  );
}

export function Scoreboard({
  team,
  players,
  objectives,
  focus,
  onFocus,
  patch,
  duration,
  remake,
  ranks,
  queue,
}: {
  team: TeamDetail;
  players: ParticipantDetail[];
  objectives: TeamObjective[];
  focus: ParticipantDetail;
  onFocus: (id: number) => void;
  patch: string;
  duration: number;
  remake: boolean;
  ranks: GameRanksDto | null;
  /** The queue those ranks are about. */
  queue: RankedQueueType;
}) {
  const t = useT();
  const maxDamage = Math.max(1, ...players.map((p) => p.damage));
  const average = ranks && averageRank(players.map((p) => ranks.players[p.puuid]), queue);
  const o = team.objectives;
  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-b border-line px-4 py-2.5 text-sm">
        <Result win={team.win} remake={remake} />
        <span className="text-ink-2">{team.teamId === focus.teamId ? t.common.yourTeam : t.common.enemyTeam}</span>
        <span className="tnum text-ink-2">{t.match.kills(o.champion)}</span>
        {objectives.length > 0 && (
          <ul className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {objectives.map(([key, icon]) => (
              <li key={key} title={t.match.teamObjectives[key](o[key])} className={clsx("tnum inline-flex items-center gap-1 text-ink", !o[key] && "opacity-50")}>
                <GameIcon src={GAME_ICONS[icon]} size={24} className="-my-1" />
                <span aria-hidden>{o[key]}</span>
                <span className="sr-only">{t.match.teamObjectives[key](o[key])}</span>
              </li>
            ))}
          </ul>
        )}
        {average && (
          <span className="flex flex-wrap items-center gap-x-2 text-ink">
            <AverageRank value={average.value}>{t.ranks.average}</AverageRank>
            {average.ranked < players.length && <span className="text-xs text-ink-3">{t.ranks.rankedOf(average.ranked, players.length)}</span>}
          </span>
        )}
        {team.bans.length > 0 && (
          <span className="ml-auto flex items-center gap-1 text-xs text-ink-3">
            {t.match.bans}
            {team.bans.map((id, i) => (
              <ChampionIcon key={`${id}-${i}`} id={id} size={18} className="grayscale" />
            ))}
          </span>
        )}
      </div>
      <div className="overflow-x-auto">
        {/* Fixed column widths, the same in both teams' tables, so their columns line up. The ranks take theirs from the others. */}
        <table className={clsx("w-full table-fixed text-sm", ranks ? "min-w-[1140px]" : "min-w-[1120px]")}>
          <colgroup>
            <col />
            {ranks && <col className="w-34" />}
            <col className="w-20" />
            <col className="w-24" />
            <col className={ranks ? "w-14" : "w-16"} />
            <col className={ranks ? "w-36" : "w-48"} />
            <col className={ranks ? "w-14" : "w-16"} />
            <col className={ranks ? "w-14" : "w-16"} />
            <col className={ranks ? "w-17" : "w-20"} />
            <col className="w-[248px]" />
          </colgroup>
          <thead className="text-xs text-ink-2">
            <tr>
              <th className="py-2 pl-4 text-left font-medium">{t.common.player}</th>
              {ranks && <th className="pl-3 text-left font-medium">{t.common.rank}</th>}
              <th className="text-right font-medium">{t.common.kda}</th>
              <th className="pl-4 text-left font-medium">{t.multikills.column}</th>
              <th className="text-right font-medium">{t.common.cs}</th>
              <th className="pl-6 text-left font-medium whitespace-nowrap">{t.match.damageToChampions}</th>
              <th className="text-right font-medium">{t.common.gold}</th>
              <th className="text-right font-medium">{t.common.vision}</th>
              <th className="pl-4 text-right font-medium">{t.quest.column}</th>
              <th className="pr-4 pl-4 text-left font-medium">{t.common.items}</th>
            </tr>
          </thead>
          <tbody className="tnum">
            {players.map((p) => (
              <tr key={p.participantId} onClick={() => onFocus(p.participantId)} className={clsx("cursor-pointer border-t border-line", p.participantId === focus.participantId ? "bg-accent-soft" : "hover:bg-surface-2")}>
                <td className="py-1.5 pl-4">
                  <PlayerCell player={p} />
                </td>
                {ranks && (
                  <td className="pl-3">
                    <RankCell ranks={ranks.players[p.puuid] ?? null} queue={queue} />
                  </td>
                )}
                <td className="text-right">
                  <div className="text-ink">
                    {p.kills}/{p.deaths}/{p.assists}
                  </div>
                  <div className="text-xs text-ink-2">{kdaRatio(p.kills, p.deaths, p.assists)}</div>
                </td>
                <td className="pl-4">
                  <MultikillBadge counts={p.multikills} short />
                </td>
                <td className="text-right">
                  <div className="text-ink">{p.cs}</div>
                  <div className="text-xs text-ink-2">
                    {one(p.cs / (duration / 60))}
                    {t.match.perMinShort}
                  </div>
                </td>
                <td className="pl-6">
                  <DamageBar value={p.damage} max={maxDamage} className={ranks ? "w-14" : undefined} />
                </td>
                <td className="text-right text-ink">{compact(p.gold)}</td>
                <td className="text-right text-ink">{p.vision}</td>
                <td className="pl-4 text-right" title={p.questDone === null ? undefined : p.questDone ? t.quest.done : t.quest.notDone}>
                  {p.questDone === null ? <span className="text-ink-3">–</span> : p.questDone ? (
                    <span className="text-ink">{p.questAt !== null ? clock(p.questAt / 1000) : "✓"}</span>
                  ) : (
                    <span className="text-ink-3">✗</span>
                  )}
                </td>
                <td className="pr-4 pl-4">
                  <div className="flex items-center gap-0.5">
                    {p.items.map((id, i) => (
                      <ItemIcon key={i} id={id} patch={patch} size={24} />
                    ))}
                    <QuestSlot item={p.roleBoundItem} done={p.questDone} at={p.questAt} patch={patch} size={24} />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
