import type { AccountDto, MatchListItem, MatchPlayerRow, Position } from "@los/shared";
import clsx from "clsx";
import { Users } from "lucide-react";
import { Link } from "react-router";
import { useT } from "../i18n/index.tsx";
import { useStatic } from "../lib/api.ts";
import { championName, queueName } from "../lib/ddragon.ts";
import { matchLink } from "../lib/filters.ts";
import { clock, dateTime, kdaRatio, one, pct, timeAgo } from "../lib/format.ts";
import { ChampionIcon, ItemIcon, QuestSlot, RuneIcon, SpellIcon } from "./icons.tsx";
import { MultikillBadge } from "./Multikills.tsx";
import { AccountDot, Delta, Result } from "./ui.tsx";

/** One game, once: when tracked accounts played it together, each gets its own line in the same row. */
export function MatchRow({ match: m, accounts, search }: { match: MatchListItem; accounts: Map<string, AccountDto>; search: string }) {
  const t = useT();
  const { data: statics } = useStatic();
  const first = m.players[0];
  const together = m.players.length > 1;
  const mixed = m.players.some((p) => p.win !== first.win);
  const tracked = new Set(m.players.map((p) => p.puuid));
  const teams = [100, 200].map((team) => m.participants.filter((p) => p.teamId === team));

  return (
    <Link
      to={matchLink(m.matchId, first.puuid, search)}
      className="group relative flex items-center gap-3 overflow-hidden rounded-xl border border-line bg-surface py-2.5 pr-3 pl-4 hover:bg-surface-2"
    >
      <span aria-hidden className="absolute inset-y-0 left-0 w-1" style={{ background: m.remake || mixed ? "var(--axis)" : first.win ? "var(--good)" : "var(--bad)" }} />

      <div className="w-28 shrink-0">
        {!mixed && <Result win={first.win} remake={m.remake} />}
        <div className="mt-0.5 truncate text-xs text-ink" title={queueName(t, statics, m.queueId, m.gameMode)}>
          {queueName(t, statics, m.queueId, m.gameMode)}
        </div>
        <div className="text-xs text-ink-3" title={dateTime(m.start)}>
          {timeAgo(m.start)} · {clock(m.duration)}
        </div>
        {together && (
          <div className="mt-1 inline-flex items-center gap-1 text-[11px] text-ink-2">
            <Users size={12} />
            {t.matches.together}
          </div>
        )}
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-2">
        {m.players.map((p) => (
          <PlayerLine key={p.puuid} player={p} patch={m.patch} duration={m.duration} account={accounts.get(p.puuid)} showAccount={accounts.size > 1} showResult={mixed} />
        ))}
      </div>

      <div className="hidden min-w-0 shrink-0 gap-3 xl:flex">
        {teams.map((team, i) => (
          <div key={i} className="w-32 min-w-0 space-y-px">
            {team.map((p) => (
              <div key={p.puuid} className={clsx("flex items-center gap-1 text-[11px]", tracked.has(p.puuid) ? "font-semibold text-ink" : "text-ink-2")}>
                <ChampionIcon id={p.championId} size={14} className="rounded-sm" />
                <span className="truncate" title={`${p.gameName}#${p.tagLine} · ${championName(statics, p.championId)}`}>
                  {p.gameName}
                </span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </Link>
  );
}

function PlayerLine({
  player: p,
  patch,
  duration,
  account,
  showAccount,
  showResult,
}: {
  player: MatchPlayerRow;
  patch: string;
  duration: number;
  account?: AccountDto;
  showAccount: boolean;
  showResult: boolean;
}) {
  const t = useT();
  const minutes = duration / 60;
  return (
    <div className="flex min-w-0 items-center gap-3">
      <div className="flex shrink-0 items-center gap-1.5">
        <div className="relative">
          <ChampionIcon id={p.championId} size={44} className="rounded-lg" />
          <span className="tnum absolute -right-1 -bottom-1 rounded bg-surface-3 px-1 text-[10px] font-semibold text-ink">{p.champLevel}</span>
        </div>
        <div className="grid grid-cols-2 gap-0.5">
          <SpellIcon id={p.spells[0]} />
          <RuneIcon id={p.keystone} />
          <SpellIcon id={p.spells[1]} />
          <RuneIcon id={p.subStyle} />
        </div>
      </div>

      <div className="w-36 shrink-0">
        {(showAccount || showResult) && (
          <div className="flex items-center gap-1.5 text-[11px] text-ink-2">
            {showAccount && account && (
              <>
                <AccountDot color={account.color} />
                <span className="truncate">{account.gameName}</span>
              </>
            )}
            {showResult && <Result win={p.win} short />}
          </div>
        )}
        <div className="tnum text-sm font-semibold text-ink">
          {p.kills} / <span className="text-bad-text">{p.deaths}</span> / {p.assists}
        </div>
        <div className="truncate text-xs text-ink-2">{t.matches.kdaShort(kdaRatio(p.kills, p.deaths, p.assists), pct(p.kp))}</div>
        <MultikillBadge counts={p.multikills} className="mt-1" />
      </div>

      <div className="hidden w-24 shrink-0 text-xs text-ink-2 sm:block">
        <div>{t.matches.csLine(String(p.cs), one(p.cs / minutes))}</div>
        <div>{t.matches.visionLine(String(p.vision))}</div>
        {p.position && <div>{t.positions[p.position as Position] ?? p.position}</div>}
      </div>

      <div className="hidden shrink-0 items-center gap-0.5 md:flex">
        {p.items.map((id, i) => (
          <ItemIcon key={i} id={id} patch={patch} size={24} />
        ))}
        <QuestSlot item={p.roleBoundItem} done={p.questDone} at={p.questAt} patch={patch} size={24} />
      </div>

      <div className="ml-auto w-16 shrink-0 text-right text-sm">{p.lpDelta !== null ? <Delta value={p.lpDelta} suffix={t.common.lpSuffix} /> : null}</div>
    </div>
  );
}
