import { POSITION_LABELS, type AccountDto, type MatchListItem, type Position } from "@los/shared";
import clsx from "clsx";
import { Link } from "react-router";
import { useStatic } from "../lib/api.ts";
import { championName, queueName } from "../lib/ddragon.ts";
import { clock, dateTime, kdaRatio, one, pct, timeAgo } from "../lib/format.ts";
import { ChampionIcon, ItemIcon, RuneIcon, SpellIcon } from "./icons.tsx";
import { AccountDot, Delta, Result } from "./ui.tsx";

export function MatchRow({ match: m, account, search }: { match: MatchListItem; account?: AccountDto; search: string }) {
  const { data: statics } = useStatic();
  const minutes = m.duration / 60;
  const teams = [100, 200].map((t) => m.participants.filter((p) => p.teamId === t));

  return (
    <Link
      to={{ pathname: `/matches/${m.matchId}`, search }}
      className="group relative flex items-center gap-3 overflow-hidden rounded-xl border border-line bg-surface py-2.5 pr-3 pl-4 hover:bg-surface-2"
    >
      <span aria-hidden className="absolute inset-y-0 left-0 w-1" style={{ background: m.remake ? "var(--axis)" : m.win ? "var(--good)" : "var(--bad)" }} />

      <div className="w-24 shrink-0">
        <Result win={m.win} remake={m.remake} />
        <div className="mt-0.5 truncate text-xs text-ink">{queueName(statics, m.queueId)}</div>
        <div className="text-xs text-ink-3" title={dateTime(m.start)}>
          {timeAgo(m.start)} · {clock(m.duration)}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <div className="relative">
          <ChampionIcon id={m.championId} size={44} className="rounded-lg" />
          <span className="tnum absolute -right-1 -bottom-1 rounded bg-surface-3 px-1 text-[10px] font-semibold text-ink">{m.champLevel}</span>
        </div>
        <div className="grid grid-cols-2 gap-0.5">
          <SpellIcon id={m.spells[0]} />
          <RuneIcon id={m.keystone} />
          <SpellIcon id={m.spells[1]} />
          <RuneIcon id={m.subStyle} />
        </div>
      </div>

      <div className="w-28 shrink-0">
        <div className="tnum text-sm font-semibold text-ink">
          {m.kills} / <span className="text-bad-text">{m.deaths}</span> / {m.assists}
        </div>
        <div className="text-xs text-ink-2">
          {kdaRatio(m.kills, m.deaths, m.assists)} KDA · {pct(m.kp)} KP
        </div>
      </div>

      <div className="hidden w-24 shrink-0 text-xs text-ink-2 sm:block">
        <div>
          <span className="tnum text-ink">{m.cs}</span> CS ({one(m.cs / minutes)})
        </div>
        <div>
          <span className="tnum text-ink">{m.vision}</span> vision
        </div>
        {m.position && <div>{POSITION_LABELS[m.position as Position] ?? m.position}</div>}
      </div>

      <div className="hidden shrink-0 gap-0.5 md:flex">
        {m.items.map((id, i) => (
          <ItemIcon key={i} id={id} patch={m.patch} size={24} />
        ))}
      </div>

      <div className="w-16 shrink-0 text-right text-sm">{m.lpDelta !== null ? <Delta value={m.lpDelta} suffix=" LP" /> : null}</div>

      <div className="ml-auto hidden min-w-0 gap-3 xl:flex">
        {teams.map((team, i) => (
          <div key={i} className="w-32 min-w-0 space-y-px">
            {team.map((p) => (
              <div key={p.puuid} className={clsx("flex items-center gap-1 text-[11px]", p.puuid === m.puuid ? "font-semibold text-ink" : "text-ink-2")}>
                <ChampionIcon id={p.championId} size={14} className="rounded-sm" />
                <span className="truncate" title={`${p.gameName}#${p.tagLine} · ${championName(statics, p.championId)}`}>
                  {p.gameName}
                </span>
              </div>
            ))}
          </div>
        ))}
      </div>

      {account && (
        <div className="absolute top-2 right-3 xl:hidden">
          <AccountDot slot={account.colorSlot} />
        </div>
      )}
    </Link>
  );
}
