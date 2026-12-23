import type { AccountDto, MatchListItem, MatchPlayerRow, Position } from "@los/shared";
import clsx from "clsx";
import { Users } from "lucide-react";
import { Link } from "react-router";
import { useT } from "../i18n/index.tsx";
import { useStatic } from "../lib/api.ts";
import { championName, queueName } from "../lib/ddragon.ts";
import { isArena, teamsByPlace } from "../lib/arena.ts";
import { matchLink } from "../lib/filters.ts";
import { clock, compact, dateTime, kdaRatio, one, pct, timeAgo } from "../lib/format.ts";
import { AugmentIcon, ChampionIcon, ItemIcon, QuestSlot, RuneIcon, SpellIcon } from "./icons.tsx";
import { MultikillBadge } from "./Multikills.tsx";
import { AccountDot, Delta, Result } from "./ui.tsx";

/** One game, once: when tracked accounts played it together, each gets its own line in the same row. */
export function MatchRow({ match: m, accounts, search }: { match: MatchListItem; accounts: Map<string, AccountDto>; search: string }) {
  const t = useT();
  const { data: statics } = useStatic();
  const first = m.players[0];
  const together = m.players.length > 1;
  const arena = isArena(m);
  const mixed = m.players.some((p) => p.win !== first.win || p.placement !== first.placement);
  const tracked = new Set(m.players.map((p) => p.puuid));

  return (
    <Link
      to={matchLink(m.matchId, first.puuid, search)}
      className="group relative flex items-center gap-3 overflow-hidden rounded-xl border border-line bg-surface py-2.5 pr-3 pl-4 hover:bg-surface-2"
    >
      <span aria-hidden className="absolute inset-y-0 left-0 w-1" style={{ background: m.remake || mixed ? "var(--axis)" : first.win ? "var(--good)" : "var(--bad)" }} />

      <div className="w-28 shrink-0">
        {!mixed && <Result win={first.win} remake={m.remake} place={first.placement} />}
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
          <PlayerLine key={p.puuid} player={p} patch={m.patch} duration={m.duration} account={accounts.get(p.puuid)} showAccount={accounts.size > 1} showResult={mixed} arena={arena} />
        ))}
      </div>

      {arena ? (
        <ArenaTeams participants={m.participants} tracked={tracked} />
      ) : (
        <div className="hidden min-w-0 shrink-0 gap-3 xl:flex">
          {[100, 200].map((team) => (
            <div key={team} className="w-32 min-w-0 space-y-px">
              {m.participants
                .filter((p) => p.teamId === team)
                .map((p) => (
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
      )}
    </Link>
  );
}

/** Arena's small teams by place, down two columns, as their champions: the names would take a line per player. */
function ArenaTeams({ participants, tracked }: { participants: MatchListItem["participants"]; tracked: Set<string> }) {
  const t = useT();
  const { data: statics } = useStatic();
  const teams = teamsByPlace(participants);
  return (
    <div className="hidden w-67 shrink-0 grid-flow-col gap-x-3 gap-y-1.5 xl:grid" style={{ gridTemplateRows: `repeat(${Math.ceil(teams.length / 2)}, auto)` }}>
      {teams.map((team) => {
        const mine = team.players.some((p) => tracked.has(p.puuid));
        return (
          <div key={team.teamId} className="flex items-center gap-1">
            <span className={clsx("tnum w-7 text-[11px]", mine ? "font-semibold text-ink" : "text-ink-2")}>{team.placement && t.arena.placeShort(team.placement)}</span>
            {team.players.map((p) => (
              <ChampionIcon
                key={p.puuid}
                id={p.championId}
                size={22}
                title={`${p.gameName}#${p.tagLine} · ${championName(statics, p.championId)}`}
                className={clsx(tracked.has(p.puuid) && "ring-2 ring-accent")}
              />
            ))}
          </div>
        );
      })}
    </div>
  );
}

function PlayerLine({
  player: p,
  patch,
  duration,
  account,
  showAccount,
  showResult,
  arena,
}: {
  player: MatchPlayerRow;
  patch: string;
  duration: number;
  account?: AccountDto;
  showAccount: boolean;
  showResult: boolean;
  /** No runes, minions nor wards there: augments, damage and gold instead. */
  arena: boolean;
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
        <div className={clsx("grid gap-0.5", !arena && "grid-cols-2")}>
          <SpellIcon id={p.spells[0]} />
          {!arena && <RuneIcon id={p.keystone} />}
          <SpellIcon id={p.spells[1]} />
          {!arena && <RuneIcon id={p.subStyle} />}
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
            {showResult && <Result win={p.win} place={p.placement} short />}
          </div>
        )}
        <div className="tnum text-sm font-semibold text-ink">
          {p.kills} / <span className="text-bad-text">{p.deaths}</span> / {p.assists}
        </div>
        <div className="truncate text-xs text-ink-2">{t.matches.kdaShort(kdaRatio(p.kills, p.deaths, p.assists), pct(p.kp))}</div>
        <MultikillBadge counts={p.multikills} className="mt-1" />
      </div>

      <div className="hidden w-24 shrink-0 text-xs text-ink-2 sm:block">
        <div>{arena ? t.arena.damageLine(compact(p.damage)) : t.matches.csLine(String(p.cs), one(p.cs / minutes))}</div>
        <div>{arena ? t.arena.goldLine(compact(p.gold)) : t.matches.visionLine(String(p.vision))}</div>
        {p.position && <div>{t.positions[p.position as Position] ?? p.position}</div>}
      </div>

      <div className="hidden shrink-0 space-y-1 md:block">
        <div className="flex items-center gap-0.5">
          {/* Arena's seventh slot holds the same trinket for everyone. */}
          {p.items.slice(0, arena ? 6 : 7).map((id, i) => (
            <ItemIcon key={i} id={id} patch={patch} size={24} />
          ))}
          <QuestSlot item={p.roleBoundItem} done={p.questDone} at={p.questAt} patch={patch} size={24} />
        </div>
        {p.augments.length > 0 && (
          <div className="flex gap-0.5">
            {p.augments.map((id, i) => (
              <AugmentIcon key={i} id={id} size={24} />
            ))}
          </div>
        )}
      </div>

      <div className="ml-auto w-16 shrink-0 text-right text-sm">{p.lpDelta !== null ? <Delta value={p.lpDelta} suffix={t.common.lpSuffix} /> : null}</div>
    </div>
  );
}
