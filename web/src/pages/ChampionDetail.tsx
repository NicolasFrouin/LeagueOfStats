import { ArrowLeft } from "lucide-react";
import { useMemo } from "react";
import { Link, useParams } from "react-router";
import { ChartCard } from "../charts/kit.tsx";
import { MapPlot, mapTime } from "../charts/match.tsx";
import { TooltipBox } from "../charts/kit.tsx";
import { GamesOverTimeChart, WinRateTrendChart } from "../charts/time.tsx";
import { ChampionIcon, ChampionLabel } from "../components/icons.tsx";
import { MatchRow } from "../components/MatchRow.tsx";
import { Card, CardHeader, Delta, EmptyState, Spinner, StatTile, WinRate } from "../components/ui.tsx";
import { useAccounts, useGames, useMapEvents, useMastery, useMatchList, useStatic } from "../lib/api.ts";
import { championName } from "../lib/ddragon.ts";
import { rangeStart, toApiQuery, useFilters } from "../lib/filters.ts";
import { compact, hours, int, kdaRatio, one, pct } from "../lib/format.ts";
import { groupSummaries, rollingWinRate, summarize, timeBuckets } from "../lib/stats.ts";

export function ChampionDetail() {
  const id = Number(useParams().championId);
  const { filters, search } = useFilters();
  const query = toApiQuery(filters, { champion: id });
  const games = useGames(query);
  const mastery = useMastery(query);
  const events = useMapEvents(query);
  const recent = useMatchList(query);
  const accounts = useAccounts();
  const { data: statics } = useStatic();
  const rows = games.data ?? [];

  const view = useMemo(
    () => ({
      s: summarize(rows),
      trend: rollingWinRate(rows, 10),
      buckets: timeBuckets(rows, rangeStart(filters.range)),
      matchups: groupSummaries(rows, (r) => r.opponentChampionId),
    }),
    [rows, filters.range],
  );

  if (games.isLoading) return <Spinner />;
  const s = view.s;
  const points = (mastery.data ?? []).filter((m) => m.championId === id);
  const byPuuid = new Map((accounts.data ?? []).map((a) => [a.puuid, a]));

  return (
    <div className="space-y-4">
      <Link to={{ pathname: "/champions", search }} className="inline-flex items-center gap-1 text-sm text-ink-2 hover:text-ink">
        <ArrowLeft size={15} /> Champions
      </Link>
      <div className="flex items-center gap-4">
        <ChampionIcon id={id} size={56} className="rounded-xl" />
        <div>
          <h1 className="text-xl font-semibold">{championName(statics, id)}</h1>
          <p className="text-sm text-ink-2">
            {points.length ? `Mastery ${compact(points.reduce((n, m) => n + m.points, 0))} points · level ${Math.max(...points.map((m) => m.level))}` : "No mastery data"}
          </p>
        </div>
        <Link to={{ pathname: "/", search: new URLSearchParams({ ...Object.fromEntries(new URLSearchParams(search)), champion: String(id) }).toString() }} className="ml-auto text-sm text-accent hover:underline">
          Filter the whole app on {championName(statics, id)} →
        </Link>
      </div>

      {!rows.length ? (
        <Card>
          <EmptyState title="No games on this champion in this slice" />
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <StatTile label="Win rate" value={pct(s.winRate)} sub={`${s.wins}W ${s.losses}L`} tone={s.winRate >= 0.5 ? "good" : "bad"} />
            <StatTile label="Games" value={int(s.games)} sub={hours(s.seconds)} />
            <StatTile label="KDA" value={kdaRatio(s.kills * s.games, s.deaths * s.games, s.assists * s.games)} sub={`${one(s.kills)} / ${one(s.deaths)} / ${one(s.assists)}`} />
            <StatTile label="CS per minute" value={one(s.csPerMin)} sub={`${int(s.damagePerMin)} damage / min`} />
            <StatTile label="Kill participation" value={pct(s.kp)} sub={`${pct(s.damageShare)} of team damage`} />
            <StatTile label="Gold @10 vs lane" value={<Delta value={s.goldDiff10} />} sub={s.csDiff10 !== null ? `${s.csDiff10 > 0 ? "+" : ""}${one(s.csDiff10)} CS @10` : "No timelines"} />
          </div>

          <div className="grid gap-4 xl:grid-cols-2">
            <GamesOverTimeChart buckets={view.buckets.buckets} unit={view.buckets.unit} stale={games.isPlaceholderData} />
            <WinRateTrendChart points={view.trend} window={10} stale={games.isPlaceholderData} />
          </div>

          <div className="grid gap-4 xl:grid-cols-2">
            <ChartCard
              title="Lane matchups"
              subtitle="Against the enemy in the same position"
              table={{ columns: ["Opponent", "Games", "Win rate", "GD@10"], rows: view.matchups.map((m) => [championName(statics, m.key), m.summary.games, pct(m.summary.winRate), m.summary.goldDiff10 === null ? "–" : int(m.summary.goldDiff10)]) }}
            >
              {view.matchups.length ? (
                <div className="max-h-96 overflow-y-auto px-2">
                  <table className="w-full text-sm">
                    <thead className="sticky top-0 bg-surface text-xs text-ink-2">
                      <tr>
                        <th className="py-1.5 pl-2 text-left font-medium">Opponent</th>
                        <th className="text-right font-medium">Games</th>
                        <th className="text-right font-medium">Win rate</th>
                        <th className="pr-2 text-right font-medium">GD@10</th>
                      </tr>
                    </thead>
                    <tbody className="tnum">
                      {view.matchups.map((m) => (
                        <tr key={m.key} className="border-t border-line">
                          <td className="py-1 pl-2">
                            <ChampionLabel id={m.key} size={22} />
                          </td>
                          <td className="text-right text-ink">{m.summary.games}</td>
                          <td>
                            <div className="flex justify-end">
                              <WinRate wins={m.summary.wins} games={m.summary.games} />
                            </div>
                          </td>
                          <td className="pr-2 text-right">
                            <Delta value={m.summary.goldDiff10} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <EmptyState title="No lane opponents">Matchups need games with assigned positions.</EmptyState>
              )}
            </ChartCard>
            <MapPlot
              stale={events.isPlaceholderData}
              points={(events.data ?? []).map((e, i) => ({
                key: `${e.matchId}-${i}`,
                x: e.x,
                y: e.y,
                kind: e.kind,
                tooltip: <TooltipBox title={mapTime(e.t)} rows={[{ key: "k", label: e.win ? "game won" : "game lost", value: e.kind === "kill" ? "Kill" : "Death" }]} />,
              }))}
            />
          </div>

          <Card>
            <CardHeader title={`Recent games on ${championName(statics, id)}`} />
            <div className="space-y-1.5 px-3 pb-3">
              {recent.data?.pages[0]?.items.slice(0, 10).map((m) => <MatchRow key={`${m.matchId}-${m.puuid}`} match={m} account={byPuuid.get(m.puuid)} search={search} />)}
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
