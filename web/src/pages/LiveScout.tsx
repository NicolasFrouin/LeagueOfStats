import { ladderParts, ladderValue, type LiveRankDto, type LiveScoutPlayerDto, type ScoutHistory } from "@los/shared";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { GameIcon, rankCrest } from "../components/gameIcons.tsx";
import { ChampionIcon, RuneIcon, SpellIcon } from "../components/icons.tsx";
import { ListSkeleton, PageLoading } from "../components/Skeleton.tsx";
import { AccountDot, Card, CardHeader, EmptyState, PageTitle, WinRate } from "../components/ui.tsx";
import { ladderName, rankName, useT } from "../i18n/index.tsx";
import { ApiError, useAccounts, useLiveScout, useStatic } from "../lib/api.ts";
import { isArena } from "../lib/arena.ts";
import { championName, queueName } from "../lib/ddragon.ts";
import { useFilters } from "../lib/filters.ts";
import { clock, compact, pct, timeAgo } from "../lib/format.ts";

const solo = (ranks: LiveRankDto[] | null) => ranks?.find((r) => r.queueType === "RANKED_SOLO_5x5");
const flex = (ranks: LiveRankDto[] | null) => ranks?.find((r) => r.queueType === "RANKED_FLEX_SR");

/** Who is in one of your accounts' game right now: ranks, mastery, and what you already know about them. */
export function LiveScout() {
  const t = useT();
  const { puuid = "" } = useParams();
  const { search } = useFilters();
  const scout = useLiveScout(puuid);
  const accounts = useAccounts();
  const { data: statics } = useStatic();
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  if (scout.isPending) {
    return (
      <PageLoading title={t.scout.title}>
        <ListSkeleton rows={5} />
        <ListSkeleton rows={5} />
      </PageLoading>
    );
  }
  if (!scout.data) {
    const over = scout.error instanceof ApiError && scout.error.code === "notInGame";
    const refused = scout.error instanceof ApiError && scout.error.code === "notAllowed";
    return (
      <div className="space-y-4">
        <PageTitle title={t.scout.title} />
        <Card>
          <EmptyState title={over ? t.scout.over : refused ? t.errors.notAllowed() : t.scout.failed}>
            {over && <p>{t.scout.overBody}</p>}
            <Link to={{ pathname: "/matches", search }} className="mt-2 inline-block text-accent underline">
              {t.scout.toMatches}
            </Link>
          </EmptyState>
        </Card>
      </div>
    );
  }

  const { game, players } = scout.data;
  const account = accounts.data?.find((a) => a.puuid === game.puuid);
  const myTeam = players.find((p) => p.puuid === game.puuid)?.teamId ?? 100;
  // In Arena, one list: who plays with whom is not known yet.
  const teams = isArena(game) ? [null] : [myTeam, myTeam === 100 ? 200 : 100];
  const unknownRanks = players.some((p) => p.puuid && p.ranks === null);

  return (
    <div className="space-y-4">
      <PageTitle
        title={t.scout.title}
        subtitle={
          <span className="inline-flex flex-wrap items-center gap-1.5">
            <AccountDot color={account?.color} />
            {account?.gameName ?? t.live.account} · {championName(statics, game.championId)} · {queueName(t, statics, game.queueId, game.gameMode)} ·{" "}
            <span className="tnum">{game.gameStartTime ? clock((now - game.gameStartTime) / 1000) : t.live.loading}</span>
          </span>
        }
      />
      {unknownRanks && <p className="text-sm text-ink-2">{t.scout.ranksUnknown}</p>}

      {teams.map((teamId) => {
        const members = players.filter((p) => teamId === null || p.teamId === teamId);
        const ranked = members.map((p) => solo(p.ranks)).filter((r): r is LiveRankDto => !!r);
        const average = ranked.length ? ranked.reduce((s, r) => s + ladderValue(r.tier, r.division, r.lp), 0) / ranked.length : null;
        const bans = game.bans.filter((b) => teamId === null || b.teamId === teamId);
        return (
          <Card key={teamId}>
            <CardHeader
              title={
                teamId === null ? (
                  <span className="flex flex-wrap items-baseline gap-x-2">
                    {t.arena.players}
                    <span className="text-xs font-normal text-ink-3">{t.arena.teamsUnknown}</span>
                  </span>
                ) : (
                  <span className="flex items-center gap-2">
                    <span className={teamId === 100 ? "size-2.5 rounded-full bg-s1" : "size-2.5 rounded-full bg-s2"} aria-hidden />
                    {teamId === myTeam ? t.common.yourTeam : t.common.enemyTeam}
                    <span className="text-xs font-normal text-ink-3">{teamId === 100 ? t.scout.blue : t.scout.red}</span>
                  </span>
                )
              }
              subtitle={
                average !== null ? (
                  <span className="flex items-center gap-1.5">
                    <GameIcon src={rankCrest(ladderParts(average).tier)} size={18} />
                    {t.scout.average(ladderName(t, Math.round(average), { withLp: false }), ranked.length)}
                  </span>
                ) : undefined
              }
              actions={
                bans.length > 0 && (
                  <span className="flex items-center gap-1 text-xs text-ink-3">
                    {t.scout.bans}
                    {bans.map((b, i) => (
                      <span key={i} className="opacity-60 grayscale" title={championName(statics, b.championId)}>
                        <ChampionIcon id={b.championId} size={20} />
                      </span>
                    ))}
                  </span>
                )
              }
            />
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1100px] table-fixed text-sm">
                <colgroup>
                  <col />
                  <col className="w-48" />
                  <col className="w-48" />
                  <col className="w-48" />
                  <col className="w-52" />
                </colgroup>
                <thead className="text-xs text-ink-2">
                  <tr className="border-y border-line">
                    <th className="py-2 pl-4 text-left font-medium">{t.scout.columns.player}</th>
                    <th className="px-3 text-left font-medium">{t.scout.columns.rank}</th>
                    <th className="px-3 text-left font-medium">{t.scout.columns.mastery}</th>
                    <th className="px-3 text-left font-medium" title={t.scout.historyHint}>
                      {t.scout.columns.history}
                    </th>
                    <th className="pr-4 pl-3 text-left font-medium" title={t.scout.recordHint}>
                      {t.scout.columns.record}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {members.map((p, i) => (
                    <PlayerRow key={`${p.puuid}-${i}`} player={p} self={p.puuid === game.puuid} ally={teamId === myTeam} color={accounts.data?.find((a) => a.puuid === p.puuid)?.color} />
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        );
      })}
    </div>
  );
}

function PlayerRow({ player: p, self, ally, color }: { player: LiveScoutPlayerDto; self: boolean; ally: boolean; color?: string }) {
  const t = useT();
  const { data: statics } = useStatic();
  const [gameName, tagLine] = p.riotId.split("#");
  const rank = solo(p.ranks) ?? flex(p.ranks);

  return (
    <tr className={self ? "border-b border-line bg-accent-soft last:border-0" : "border-b border-line last:border-0"}>
      <td className="py-2 pl-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <ChampionIcon id={p.championId} size={38} className="rounded-lg" />
          <span className="flex flex-col gap-0.5">
            <SpellIcon id={p.spell1Id} size={18} />
            <SpellIcon id={p.spell2Id} size={18} />
          </span>
          {p.runes[0] ? (
            <span className="flex flex-col items-center gap-0.5">
              <RuneIcon id={p.runes[0]} size={22} />
              <RuneIcon id={p.subStyle} size={14} />
            </span>
          ) : null}
          <span className="min-w-0">
            <span className="flex items-center gap-1.5 truncate">
              {p.tracked && <AccountDot color={color} />}
              <span className="truncate font-medium text-ink">{gameName || t.scout.bot}</span>
              {tagLine && <span className="text-ink-3">#{tagLine}</span>}
            </span>
            <span className="block truncate text-xs text-ink-2">{championName(statics, p.championId)}</span>
          </span>
        </div>
      </td>
      <td className="px-3">
        {!p.puuid && p.riotId ? (
          <span className="text-ink-3" title={t.scout.hiddenHint}>
            {t.scout.hidden}
          </span>
        ) : p.ranks === null ? (
          <span className="text-ink-3" title={t.scout.rankUnknown}>
            –
          </span>
        ) : rank ? (
          <div className="flex items-center gap-2">
            <GameIcon src={rankCrest(rank.tier)} size={28} />
            <div>
              <div className="text-ink">
                {rankName(t, rank.tier, rank.division)} <span className="text-ink-2">· {t.common.lpValue(rank.lp)}</span>
              </div>
              <div className="text-xs text-ink-2">
                {rank.queueType === "RANKED_FLEX_SR" && `${t.scout.flex} · `}
                {t.common.record(rank.wins, rank.losses)} · {pct(rank.wins / Math.max(1, rank.wins + rank.losses))}
              </div>
            </div>
          </div>
        ) : (
          <span className="flex items-center gap-2 text-ink-3">
            <GameIcon src={rankCrest(null)} size={28} />
            {t.scout.unranked}
          </span>
        )}
      </td>
      <td className="px-3">
        {p.mastery === null ? (
          <span className="text-ink-3">–</span>
        ) : p.mastery.points === 0 ? (
          <span className="rounded bg-surface-3 px-1.5 py-0.5 text-xs text-ink">{t.scout.firstTime}</span>
        ) : (
          <>
            <div className="tnum whitespace-nowrap text-ink">
              {t.scout.points(compact(p.mastery.points))} <span className="text-ink-2">· {t.scout.level(p.mastery.level)}</span>
            </div>
            {p.mastery.lastPlayTime > 0 && <div className="text-xs text-ink-2">{t.scout.lastPlayed(timeAgo(p.mastery.lastPlayTime))}</div>}
          </>
        )}
      </td>
      <td className="px-3">
        {self || !p.puuid ? (
          <span className="text-ink-3">–</span>
        ) : !p.together.games && !p.against.games ? (
          <span className="text-ink-3">{t.scout.neverMet}</span>
        ) : (
          <div className="space-y-0.5">
            <History label={t.scout.with} h={p.together} />
            <History label={t.scout.against} h={p.against} />
          </div>
        )}
      </td>
      <td className="pr-4 pl-3">
        {!p.champion ? (
          <span className="text-ink-3" title={t.arena.teamsUnknown}>
            –
          </span>
        ) : p.champion.games ? (
          <>
            <div className="flex items-center gap-1">
              <span className="tnum min-w-8 text-ink">{p.champion.games}</span>
              <WinRate wins={p.champion.wins} games={p.champion.games} />
            </div>
            <div className="text-xs whitespace-nowrap text-ink-2">{self ? t.scout.recordSelf : ally ? t.scout.recordWith : t.scout.recordAgainst}</div>
          </>
        ) : (
          <span className="text-ink-3">{t.scout.noRecord}</span>
        )}
      </td>
    </tr>
  );
}

function History({ label, h }: { label: string; h: ScoutHistory }) {
  const t = useT();
  if (!h.games) return null;
  return (
    <div className="tnum text-xs whitespace-nowrap text-ink-2" title={h.last ? t.scout.lastMet(timeAgo(h.last)) : undefined}>
      {label} <span className="text-ink">{h.games}</span> · <span className={h.wins / h.games >= 0.5 ? "text-ink" : ""}>{t.scout.won(pct(h.wins / h.games))}</span>
    </div>
  );
}
