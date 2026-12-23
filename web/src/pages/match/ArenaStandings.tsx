import type { MatchDetailDto, ParticipantDetail } from "@los/shared";
import clsx from "clsx";
import { AugmentIcon, AugmentText, ChampionIcon, ItemIcon } from "../../components/icons.tsx";
import { MultikillBadge } from "../../components/Multikills.tsx";
import { Card, CardHeader, Result } from "../../components/ui.tsx";
import { useT } from "../../i18n/index.tsx";
import { teamsByPlace } from "../../lib/arena.ts";
import { compact, kdaRatio } from "../../lib/format.ts";
import { DamageBar, PlayerCell } from "./Scoreboard.tsx";

/** Arena's scoreboard: every small team in the order they finished, in one table, with augments where runes would be. */
export function ArenaStandings({ match: m, focus, onFocus }: { match: MatchDetailDto; focus: ParticipantDetail; onFocus: (id: number) => void }) {
  const t = useT();
  const teams = teamsByPlace(m.participants);
  // The whole game shares one table, so its bars share one scale.
  const maxDamage = Math.max(1, ...m.participants.map((p) => p.damage));
  return (
    <Card className="overflow-hidden">
      <CardHeader
        title={t.arena.standings}
        subtitle={t.arena.standingsSubtitle(teams.length, Math.max(...teams.map((team) => team.players.length)), teams.filter((team) => team.players[0].win).length)}
      />
      {m.sharedBans.length > 0 && (
        <div className="flex flex-wrap items-center gap-1 px-4 pb-3 text-xs text-ink-3">
          {t.match.bans}
          {m.sharedBans.map((id, i) => (
            <ChampionIcon key={`${id}-${i}`} id={id} size={18} className="grayscale" />
          ))}
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[1120px] table-fixed text-sm">
          <colgroup>
            <col className="w-28" />
            <col />
            <col className="w-20" />
            <col className="w-24" />
            <col className="w-36" />
            <col className="w-16" />
            <col className="w-16" />
            <col className="w-[166px]" />
            <col className="w-[182px]" />
          </colgroup>
          <thead className="text-xs text-ink-2">
            <tr className="border-t border-line">
              <th className="py-2 pl-4 text-left font-medium">{t.arena.placeColumn}</th>
              <th className="text-left font-medium">{t.common.player}</th>
              <th className="text-right font-medium">{t.common.kda}</th>
              <th className="pl-4 text-left font-medium">{t.multikills.column}</th>
              <th className="pl-4 text-left font-medium">{t.common.damage}</th>
              <th className="text-right font-medium">{t.damage.taken}</th>
              <th className="text-right font-medium">{t.common.gold}</th>
              <th className="pl-5 text-left font-medium">{t.arena.augments}</th>
              <th className="pr-4 pl-3 text-left font-medium">{t.common.items}</th>
            </tr>
          </thead>
          {teams.map((team) => {
            const mine = team.teamId === focus.teamId;
            return (
              <tbody key={team.teamId} className="tnum border-t-2 border-line">
                {team.players.map((p, i) => (
                  <tr key={p.participantId} onClick={() => onFocus(p.participantId)} className={clsx("cursor-pointer", p === focus ? "bg-accent-soft" : "hover:bg-surface-2")}>
                    {i === 0 && (
                      <th scope="rowgroup" rowSpan={team.players.length} className={clsx("cursor-default border-l-2 bg-surface pl-3.5 text-left align-middle font-normal", mine ? "border-accent" : "border-transparent")}>
                        <Result win={team.players[0].win} remake={m.remake} place={team.placement} />
                        <div className="mt-0.5 text-xs text-ink-2">{t.match.kills(team.players.reduce((s, x) => s + x.kills, 0))}</div>
                        {mine && <div className="mt-0.5 text-xs text-ink">{t.common.yourTeam}</div>}
                      </th>
                    )}
                    <td className="py-1.5">
                      <PlayerCell player={p} />
                    </td>
                    <td className="text-right">
                      <div className="text-ink">
                        {p.kills}/{p.deaths}/{p.assists}
                      </div>
                      <div className="text-xs text-ink-2">{kdaRatio(p.kills, p.deaths, p.assists)}</div>
                    </td>
                    <td className="pl-4">
                      <MultikillBadge counts={p.multikills} short />
                    </td>
                    <td className="pl-4">
                      <DamageBar value={p.damage} max={maxDamage} className="w-18" />
                    </td>
                    <td className="text-right text-ink">{compact(p.damageTaken)}</td>
                    <td className="text-right text-ink">{compact(p.gold)}</td>
                    <td className="pl-5">
                      <div className="flex gap-0.5">
                        {p.augments.map((id, slot) => (
                          <AugmentIcon key={slot} id={id} size={22} />
                        ))}
                      </div>
                    </td>
                    <td className="pr-4 pl-3">
                      <div className="flex gap-0.5">
                        {/* The seventh slot holds the same trinket for everyone. */}
                        {p.items.slice(0, 6).map((id, slot) => (
                          <ItemIcon key={slot} id={id} patch={m.patch} size={24} />
                        ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            );
          })}
        </table>
      </div>
    </Card>
  );
}

/** What the focused player's augments do. */
export function GameAugments({ name, augments }: { name: string; augments: number[] }) {
  const t = useT();
  if (!augments.length) return null;
  return (
    <Card>
      <CardHeader title={t.arena.augmentsOf(name)} subtitle={t.arena.augmentsSubtitle} />
      <ol className="divide-y divide-line px-4 pb-2">
        {augments.map((id, i) => (
          <li key={i} className="py-3">
            <AugmentText id={id} />
          </li>
        ))}
      </ol>
    </Card>
  );
}
