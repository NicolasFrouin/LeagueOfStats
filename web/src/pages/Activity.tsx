import { useMemo } from "react";
import { CalendarHeatmap, HourHeatmap } from "../charts/heatmaps.tsx";
import { GamesOverTimeChart, SessionGameChart } from "../charts/time.tsx";
import { AccountDot, Card, CardHeader, EmptyState, PageTitle, Result, Spinner, StatTile } from "../components/ui.tsx";
import { useAccounts, useGames } from "../lib/api.ts";
import { rangeStart, toApiQuery, useFilters } from "../lib/filters.ts";
import { dateTime, hours, int, pct, span } from "../lib/format.ts";
import { afterResult, hourWeekday, perDay, sessions, timeBuckets, winRateBySessionGame } from "../lib/stats.ts";
import { NoAccounts } from "./Dashboard.tsx";

export function Activity() {
  const { filters, apiQuery } = useFilters();
  const accounts = useAccounts();
  const games = useGames(apiQuery);
  // The calendar always shows a full year, whatever the date range.
  const yearGames = useGames(toApiQuery(filters, { range: "1y" }));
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
      buckets: timeBuckets(rows, rangeStart(filters.range)),
      averageLength: lengths.length ? lengths.reduce((a, b) => a + b, 0) / lengths.length : 0,
      longest: list.reduce<(typeof list)[number] | null>((best, s) => (!best || s.end - s.start > best.end - best.start ? s : best), null),
    };
  }, [rows, filters.range]);

  const days = useMemo(() => perDay(yearGames.data ?? []), [yearGames.data]);
  const byPuuid = new Map((accounts.data ?? []).map((a) => [a.puuid, a]));

  if (accounts.data && !accounts.data.length) return <NoAccounts />;
  if (games.isLoading) return <Spinner />;
  const { afterWin, afterLoss } = view.after;

  return (
    <div className="space-y-4">
      <PageTitle title="Activity" subtitle="When and how much you play, and how sessions go" />
      <CalendarHeatmap days={days} stale={yearGames.isPlaceholderData} />

      {!rows.length ? (
        <Card>
          <EmptyState title="No games in this slice" />
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatTile label="Sessions" value={int(view.sessions.length)} sub={`${view.averageLength.toFixed(1)} games on average`} />
            <StatTile
              label="Longest session"
              value={view.longest ? hours((view.longest.end - view.longest.start) / 1000) : "–"}
              sub={view.longest ? `${view.longest.games.length} games · ${dateTime(view.longest.start)}` : undefined}
            />
            <StatTile label="Win rate after a win" value={afterWin.games ? pct(afterWin.wins / afterWin.games) : "–"} sub={`${afterWin.games} games`} />
            <StatTile
              label="Win rate after a loss"
              value={afterLoss.games ? pct(afterLoss.wins / afterLoss.games) : "–"}
              sub={`${afterLoss.games} games`}
              tone={afterLoss.games && afterWin.games && afterLoss.wins / afterLoss.games < afterWin.wins / afterWin.games - 0.05 ? "bad" : undefined}
            />
          </div>

          <div className="grid gap-4 xl:grid-cols-2">
            <SessionGameChart buckets={view.bySessionGame} stale={stale} />
            <HourHeatmap grid={view.grid} stale={stale} />
          </div>

          <GamesOverTimeChart buckets={view.buckets.buckets} unit={view.buckets.unit} stale={stale} />

          <Card>
            <CardHeader title="Recent sessions" subtitle="Games back to back, results in order" />
            <div className="divide-y divide-line">
              {view.sessions.slice(0, 15).map((s) => {
                const wins = s.games.filter((g) => g.win).length;
                return (
                  <div key={`${s.puuid}-${s.start}`} className="flex flex-wrap items-center gap-4 px-4 py-2.5 text-sm">
                    <span className="flex w-44 items-center gap-2 text-ink">
                      <AccountDot slot={byPuuid.get(s.puuid)?.colorSlot} />
                      {dateTime(s.start)}
                    </span>
                    <span className="tnum w-32 text-ink-2">
                      {s.games.length} {s.games.length === 1 ? "game" : "games"} · {span(s.end - s.start)}
                    </span>
                    <span className="flex flex-wrap gap-1.5">
                      {s.games.map((g) => (
                        <Result key={g.matchId} win={g.win} short />
                      ))}
                    </span>
                    <span className="tnum ml-auto text-ink-2">
                      {wins}W {s.games.length - wins}L
                    </span>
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
