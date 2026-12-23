import type { AccountDto } from "@los/shared";
import { useMemo, useState } from "react";
import { Link } from "react-router";
import { LpChart } from "../charts/time.tsx";
import { GameIcon, rankCrest } from "../components/gameIcons.tsx";
import { ChampionIcon } from "../components/icons.tsx";
import { ChartSkeleton, ListSkeleton, PageLoading, TilesSkeleton } from "../components/Skeleton.tsx";
import { AccountDot, Card, CardHeader, Delta, EmptyState, PageTitle, Result, Segmented, StatTile } from "../components/ui.tsx";
import { rankName, useT } from "../i18n/index.tsx";
import { useAccounts, useGames, useRanked, useStatic } from "../lib/api.ts";
import { championName } from "../lib/ddragon.ts";
import { inPeriod, matchLink, periodOf, toApiQuery, useFilters } from "../lib/filters.ts";
import { dateTime, int, one, pct, timeAgo } from "../lib/format.ts";
import { NoAccounts } from "./Dashboard.tsx";

const QUEUES = {
  RANKED_SOLO_5x5: { group: "solo" },
  RANKED_FLEX_SR: { group: "flex" },
} as const;
type QueueType = keyof typeof QUEUES;

export function Ranked() {
  const t = useT();
  const { filters, search } = useFilters();
  const [queue, setQueue] = useState<QueueType>("RANKED_SOLO_5x5");
  const accounts = useAccounts();
  const ranked = useRanked(toApiQuery(filters));
  const games = useGames(toApiQuery(filters, { queue: QUEUES[queue].group }));
  const { data: statics } = useStatic();
  const byPuuid = new Map((accounts.data ?? []).map((a) => [a.puuid, a]));
  const period = periodOf(filters);
  const queueLabel = t.ranked.queues[queue];

  const withLp = useMemo(() => (games.data ?? []).filter((g) => g.lpDelta !== null), [games.data]);
  const gains = withLp.filter((g) => g.win).map((g) => g.lpDelta!);
  const losses = withLp.filter((g) => !g.win).map((g) => g.lpDelta!);
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const net = withLp.reduce((n, g) => n + g.lpDelta!, 0);

  if (accounts.data && !accounts.data.length) return <NoAccounts />;
  if (!ranked.data || !games.data) {
    return (
      <PageLoading title={t.ranked.title} subtitle={t.ranked.subtitle}>
        <TilesSkeleton count={accounts.data?.length ?? 3} className="md:grid-cols-2 xl:grid-cols-3" />
        <ChartSkeleton height={326} />
        <TilesSkeleton count={4} className="grid-cols-2 xl:grid-cols-4" />
        <ListSkeleton rows={10} />
      </PageLoading>
    );
  }

  const series = (ranked.data?.accounts ?? [])
    .map((r) => ({ account: byPuuid.get(r.puuid), points: (r.history[queue] ?? []).filter((p) => inPeriod(p.t, period)) }))
    .filter((x): x is { account: AccountDto; points: typeof x.points } => !!x.account && x.points.length > 1)
    .map((x) => ({ puuid: x.account.puuid, name: x.account.gameName, color: x.account.color, points: x.points }));

  return (
    <div className="space-y-4">
      <PageTitle
        title={t.ranked.title}
        subtitle={t.ranked.subtitle}
        actions={<Segmented label={t.filters.queue} value={queue} onChange={setQueue} options={(Object.keys(QUEUES) as QueueType[]).map((value) => ({ value, label: t.ranked.queues[value] }))} />}
      />

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {(ranked.data?.accounts ?? []).map((r) => {
          const a = byPuuid.get(r.puuid);
          const entry = r.current.find((e) => e.queueType === queue);
          if (!a) return null;
          return (
            <Card key={r.puuid} className="px-4 py-3">
              <div className="flex items-center gap-2 text-sm text-ink-2">
                <AccountDot color={a.color} />
                {a.gameName}#{a.tagLine}
              </div>
              <div className="mt-1 flex items-center gap-3">
                <GameIcon src={rankCrest(entry?.tier ?? null)} size={48} />
                {entry ? (
                  <div className="min-w-0">
                    <div className="text-2xl font-semibold">
                      {rankName(t, entry.tier, entry.division)} <span className="text-ink-2">· {t.common.lpValue(entry.lp)}</span>
                    </div>
                    <div className="mt-0.5 text-xs text-ink-2">
                      {t.common.record(entry.wins, entry.losses)} · {pct(entry.wins / Math.max(1, entry.wins + entry.losses))} · {t.ranked.read(timeAgo(entry.takenAt))}
                    </div>
                  </div>
                ) : (
                  <div className="text-sm text-ink-3">{t.ranked.unranked(queueLabel)}</div>
                )}
              </div>
            </Card>
          );
        })}
      </div>

      {series.length ? (
        <LpChart series={series} title={t.ranked.lpOverTime(queueLabel)} stale={ranked.isPlaceholderData} />
      ) : (
        <Card>
          <CardHeader title={t.ranked.lpOverTime(queueLabel)} />
          <EmptyState title={t.ranked.notEnough}>{t.ranked.notEnoughBody}</EmptyState>
        </Card>
      )}

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatTile label={t.ranked.netLp} value={<Delta value={withLp.length ? net : null} />} sub={t.ranked.knownChanges(withLp.length)} />
        <StatTile label={t.ranked.averageWin} value={avg(gains) === null ? "–" : `+${one(avg(gains)!)}`} sub={t.common.wins(gains.length)} />
        <StatTile label={t.ranked.averageLoss} value={avg(losses) === null ? "–" : `−${one(Math.abs(avg(losses)!))}`} sub={t.common.losses(losses.length)} />
        <StatTile label={t.common.gamesTitle} value={int(games.data?.length ?? 0)} sub={t.ranked.inRange(queueLabel)} />
      </div>

      <Card>
        <CardHeader title={t.ranked.perGame} subtitle={t.ranked.perGameSubtitle} />
        {!(games.data ?? []).length ? (
          <EmptyState title={t.ranked.noRankedGames} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="text-xs text-ink-2">
                <tr>
                  <th className="py-2 pl-4 text-left font-medium">{t.ranked.game}</th>
                  <th className="text-left font-medium">{t.common.result}</th>
                  <th className="text-left font-medium">{t.common.account}</th>
                  <th className="text-right font-medium">{t.common.kda}</th>
                  <th className="pr-4 text-right font-medium">{t.common.lp}</th>
                </tr>
              </thead>
              <tbody className="tnum">
                {(games.data ?? []).slice(0, 40).map((g) => (
                  <tr key={`${g.matchId}-${g.puuid}`} className="border-t border-line hover:bg-surface-2">
                    <td className="py-1.5 pl-4">
                      <Link to={matchLink(g.matchId, g.puuid, search)} className="flex items-center gap-2">
                        <ChampionIcon id={g.championId} size={24} />
                        <span className="text-ink">{championName(statics, g.championId)}</span>
                        <span className="text-xs text-ink-3">{dateTime(g.start)}</span>
                      </Link>
                    </td>
                    <td>
                      <Result win={g.win} />
                    </td>
                    <td className="text-ink-2">
                      <span className="inline-flex items-center gap-1.5">
                        <AccountDot color={byPuuid.get(g.puuid)?.color} />
                        {byPuuid.get(g.puuid)?.gameName}
                      </span>
                    </td>
                    <td className="text-right text-ink-2">
                      {g.kills}/{g.deaths}/{g.assists}
                    </td>
                    <td className="pr-4 text-right">
                      <Delta value={g.lpDelta} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
