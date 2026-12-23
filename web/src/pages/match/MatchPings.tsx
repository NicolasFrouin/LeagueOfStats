import { PINGS, type ParticipantDetail, type Ping } from "@los/shared";
import clsx from "clsx";
import { PingTiles } from "../../charts/game.tsx";
import { ChartCard, LegendItem } from "../../charts/kit.tsx";
import { ChampionIcon } from "../../components/icons.tsx";
import { AccountDot } from "../../components/ui.tsx";
import { useT } from "../../i18n/index.tsx";
import { useStatic } from "../../lib/api.ts";
import { championName } from "../../lib/ddragon.ts";
import { int } from "../../lib/format.ts";

const pingCount = (p: ParticipantDetail, ping: Ping) => p.stats[`${ping}Pings`];

/** The focused player's pings in this game by type, and how much each player pinged; a player's row focuses them. */
export function MatchPings({ players, focus, onFocus, othersLabel }: { players: ParticipantDetail[]; focus: ParticipantDetail; onFocus: (id: number) => void; othersLabel: string }) {
  const t = useT();
  const { data: statics } = useStatic();
  // Riot sends ping counts since 2023.
  if (!players.some((p) => PINGS.some((ping) => pingCount(p, ping) !== undefined))) return null;
  const label = (p: ParticipantDetail) => p.gameName || championName(statics, p.championId);
  const totals = players
    .map((p) => ({ p, total: PINGS.reduce((s, ping) => s + (pingCount(p, ping) ?? 0), 0) }))
    .sort((a, b) => b.total - a.total);
  const mine = PINGS.map((ping) => ({ ping, count: pingCount(focus, ping) ?? 0 }))
    .filter((x) => x.count > 0)
    .sort((a, b) => b.count - a.count);
  const total = mine.reduce((s, x) => s + x.count, 0);
  const rank = 1 + totals.filter((x) => x.total > total).length;
  const max = Math.max(1, totals[0].total);
  return (
    <ChartCard
      title={t.match.pings(label(focus))}
      subtitle={total ? t.match.pingsSubtitle(total, rank, players.length) : undefined}
      legend={
        <>
          <LegendItem color="var(--div-pos)" label={t.common.yourTeam} />
          <LegendItem color="var(--div-neg)" label={othersLabel} />
        </>
      }
      table={{
        columns: [t.common.player, t.recap.pingCount, ...PINGS.map((ping) => t.pings[ping])],
        rows: totals.map(({ p, total }) => [label(p), total, ...PINGS.map((ping) => pingCount(p, ping) ?? "–")]),
      }}
    >
      <div className="grid gap-x-6 gap-y-3 xl:grid-cols-[3fr_2fr]">
        <div className="self-start">{mine.length ? <PingTiles pings={mine} /> : <p className="px-4 pb-3 text-sm text-ink-3">{t.match.noPings(label(focus))}</p>}</div>
        <div className="px-2">
          <h3 className="px-2 pb-1 text-xs font-medium text-ink-2">{t.match.pingsByPlayer}</h3>
          <ul>
            {totals.map(({ p, total }) => {
              const focused = p.participantId === focus.participantId;
              return (
                <li key={p.participantId}>
                  <button
                    type="button"
                    aria-pressed={focused}
                    onClick={() => onFocus(p.participantId)}
                    className={clsx("flex w-full items-center gap-2.5 rounded-md px-2 py-1 text-left text-sm", focused ? "bg-accent-soft" : "hover:bg-surface-2")}
                  >
                    <ChampionIcon id={p.championId} size={20} />
                    <span className="flex w-32 min-w-0 shrink-0 items-center gap-1.5 text-ink">
                      <AccountDot color={p.color} size={6} />
                      <span className="truncate">{label(p)}</span>
                    </span>
                    <span className="flex min-w-0 flex-1 items-center gap-2">
                      {/* The number keeps its own room, so the longest bars are not squeezed. */}
                      <span className="h-2 min-w-0.5 shrink-0 rounded-r-[4px]" style={{ width: `calc((100% - 2.25rem) * ${total / max})`, background: p.teamId === focus.teamId ? "var(--div-pos)" : "var(--div-neg)" }} />
                      <span className="tnum shrink-0 text-xs font-medium text-ink">{int(total)}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </ChartCard>
  );
}
