import { useMemo } from "react";
import { CalendarHeatmap, HourHeatmap } from "../charts/heatmaps.tsx";
import { GamesOverTimeChart, SessionGameChart } from "../charts/time.tsx";
import { ChartSkeleton, PageLoading, TilesSkeleton } from "../components/Skeleton.tsx";
import { AccountDot, Card, CardHeader, EmptyState, PageTitle, Result, StatTile } from "../components/ui.tsx";
import { useT } from "../i18n/index.tsx";
import { useAccounts, useGames } from "../lib/api.ts";
import { periodOf, toApiQuery, useFilters } from "../lib/filters.ts";
import { dateTime, hours, int, one, pct, span } from "../lib/format.ts";
import { afterResult, hourWeekday, perDay, sessions, timeBuckets, winRateBySessionGame } from "../lib/stats.ts";
import { NoAccounts } from "./Dashboard.tsx";

export function Activity() {
  const t = useT();
  const { filters, apiQuery } = useFilters();
  const accounts = useAccounts();
  const games = useGames(apiQuery);
  // The calendar always shows a full year, whatever the date range.
  const yearGames = useGames(toApiQuery(filters, { range: "1y", zoom: null }));
  const rows = games.data ?? [];
  const stale = games.isPlaceholderData;

  const view = useMemo(() => {
    const list = sessions(rows);
    const lengths = list.map((s) => s.games.length);
    return {
      sessions: list,
      bySessionGame: winRateBySessionGame(list),
      after: afterResult(list),
      grid: hourWeekday(rows),
      buckets: timeBuckets(rows, periodOf(filters)),
      averageLength: lengths.length ? lengths.reduce((a, b) => a + b, 0) / lengths.length : 0,
      longest: list.reduce<(typeof list)[number] | null>((best, s) => (!best || s.end - s.start > best.end - best.start ? s : best), null),
    };
  }, [rows, filters]);

  const days = useMemo(() => perDay(yearGames.data ?? []), [yearGames.data]);
  const byPuuid = new Map((accounts.data ?? []).map((a) => [a.puuid, a]));

  if (accounts.data && !accounts.data.length) return <NoAccounts />;
  if (!games.data) {
    return (
      <PageLoading title={t.activity.title} subtitle={t.activity.subtitle}>
        <ChartSkeleton height={199} />
        <TilesSkeleton count={4} className="grid-cols-2 md:grid-cols-4" />
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <ChartSkeleton height={304} />
          <ChartSkeleton height={304} />
        </div>
        <ChartSkeleton height={324} />
      </PageLoading>
    );
  }
  const { afterWin, afterLoss } = view.after;

  return (
    <div className="space-y-4">
      <PageTitle title={t.activity.title} subtitle={t.activity.subtitle} />
      <CalendarHeatmap days={days} stale={yearGames.isPlaceholderData} />

      {!rows.length ? (
        <Card>
          <EmptyState title={t.common.noGamesInSlice} />
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatTile label={t.activity.sessions} value={int(view.sessions.length)} sub={t.activity.averageGames(one(view.averageLength))} />
            <StatTile
              label={t.activity.longest}
              value={view.longest ? hours((view.longest.end - view.longest.start) / 1000) : "–"}
              sub={view.longest ? t.activity.gamesAt(view.longest.games.length, dateTime(view.longest.start)) : undefined}
            />
            <StatTile label={t.activity.afterWin} value={afterWin.games ? pct(afterWin.wins / afterWin.games) : "–"} sub={t.common.games(afterWin.games)} />
            <StatTile
              label={t.activity.afterLoss}
              value={afterLoss.games ? pct(afterLoss.wins / afterLoss.games) : "–"}
              sub={t.common.games(afterLoss.games)}
              tone={afterLoss.games && afterWin.games && afterLoss.wins / afterLoss.games < afterWin.wins / afterWin.games - 0.05 ? "bad" : undefined}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <SessionGameChart buckets={view.bySessionGame} stale={stale} />
            <HourHeatmap grid={view.grid} stale={stale} />
          </div>

          <GamesOverTimeChart buckets={view.buckets.buckets} unit={view.buckets.unit} stale={stale} />

          <Card>
            <CardHeader title={t.activity.recent} subtitle={t.activity.recentSubtitle} />
            <div className="divide-y divide-line">
              {view.sessions.slice(0, 15).map((s) => {
                const wins = s.games.filter((g) => g.win).length;
                return (
                  <div key={`${s.puuid}-${s.start}`} className="flex flex-wrap items-center gap-4 px-4 py-2.5 text-sm">
                    <span className="flex w-44 items-center gap-2 text-ink">
                      <AccountDot color={byPuuid.get(s.puuid)?.color} />
                      {dateTime(s.start)}
                    </span>
                    <span className="tnum w-32 text-ink-2">
                      {t.common.games(s.games.length)} · {span(s.end - s.start)}
                    </span>
                    <span className="flex flex-wrap gap-1.5">
                      {s.games.map((g) => (
                        <Result key={g.matchId} win={g.win} place={g.placement} short />
                      ))}
                    </span>
                    <span className="tnum ml-auto text-ink-2">{t.common.record(wins, s.games.length - wins)}</span>
                  </div>
                );
              })}
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
