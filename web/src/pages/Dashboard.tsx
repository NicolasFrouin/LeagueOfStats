import { POSITION_LABELS, POSITIONS, type AccountDto, type GameRow } from "@los/shared";
import { useMemo } from "react";
import { Link } from "react-router";
import { BarList } from "../charts/BarList.tsx";
import { HourHeatmap } from "../charts/heatmaps.tsx";
import { ChartCard } from "../charts/kit.tsx";
import { GamesOverTimeChart, LpChart, WinRateTrendChart } from "../charts/time.tsx";
import { ChampionLabel } from "../components/icons.tsx";
import { LiveBanner } from "../components/LiveBanner.tsx";
import { MatchRow } from "../components/MatchRow.tsx";
import { Card, CardHeader, EmptyState, Spinner, StatTile } from "../components/ui.tsx";
import { useAccounts, useGames, useMatchList, useRanked, useStatic, useStatus } from "../lib/api.ts";
import { championName } from "../lib/ddragon.ts";
import { rangeStart, RANGES, useFilters } from "../lib/filters.ts";
import { hours, int, kdaRatio, one, pct } from "../lib/format.ts";
import { hourWeekday, groupSummaries, rollingWinRate, streaks, summarize, timeBuckets } from "../lib/stats.ts";

export function NoAccounts() {
  const status = useStatus();
  return (
    <Card>
      <EmptyState title="No account tracked yet">
        {status.data?.apiKeyConfigured === false ? (
          <>
            Add your Riot API key to <code>.env</code> (<code>RIOT_API_KEY=…</code>) and restart the server, then add up to 5 accounts in{" "}
            <Link to="/settings" className="text-accent underline">
              Settings
            </Link>
            . Want to look around first? Run <code>bun run demo</code>.
          </>
        ) : (
          <>
            Add up to 5 accounts in{" "}
            <Link to="/settings" className="text-accent underline">
              Settings
            </Link>
            . Their history is fetched in the background.
          </>
        )}
      </EmptyState>
    </Card>
  );
}

export function Dashboard() {
  const { filters, apiQuery, search } = useFilters();
  const accounts = useAccounts();
  const games = useGames(apiQuery);
  const ranked = useRanked(apiQuery);
  const recent = useMatchList(apiQuery);
  const { data: statics } = useStatic();
  const rows = games.data ?? [];
  const stale = games.isPlaceholderData;

  const view = useMemo(() => {
    const summary = summarize(rows);
    return {
      summary,
      buckets: timeBuckets(rows, rangeStart(filters.range)),
      trend: rollingWinRate(rows, 20),
      champions: groupSummaries(rows, (r) => r.championId).slice(0, 8),
      roles: groupSummaries(rows, (r: GameRow) => (r.position || null) as string | null),
      grid: hourWeekday(rows),
      streaks: streaks(rows),
    };
  }, [rows, filters.range]);

  if (accounts.data && !accounts.data.length) return <NoAccounts />;
  if (games.isLoading) return <Spinner />;

  const byPuuid = new Map((accounts.data ?? []).map((a) => [a.puuid, a]));
  const s = view.summary;
  const lpSeries = (ranked.data?.accounts ?? [])
    .map((r) => ({ account: byPuuid.get(r.puuid), points: r.history.RANKED_SOLO_5x5 ?? [] }))
    .filter((x): x is { account: AccountDto; points: NonNullable<typeof x.points> } => !!x.account && x.points.length > 1)
    .map((x) => ({
      puuid: x.account.puuid,
      name: x.account.gameName,
      colorSlot: x.account.colorSlot,
      points: x.points.filter((p) => p.t >= (rangeStart(filters.range) ?? 0)),
    }))
    .filter((x) => x.points.length > 1);

  return (
    <div className="space-y-4">
      <LiveBanner account={filters.account} />

      {!rows.length ? (
        <Card>
          <EmptyState title="No games in this slice">Try a longer date range or another queue. New accounts fill in as their history is fetched.</EmptyState>
        </Card>
      ) : (
        <>
          <div className="fade-stale grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6" data-stale={stale}>
            <StatTile label="Win rate" value={pct(s.winRate)} sub={`${int(s.wins)}W ${int(s.losses)}L`} tone={s.winRate >= 0.5 ? "good" : "bad"} />
            <StatTile label="Games" value={int(s.games)} sub={RANGES[filters.range].label} />
            <StatTile label="Time played" value={hours(s.seconds)} sub={`${int(s.seconds / 60 / Math.max(1, s.games))} min per game`} />
            <StatTile label="KDA" value={kdaRatio(s.kills * s.games, s.deaths * s.games, s.assists * s.games)} sub={`${one(s.kills)} / ${one(s.deaths)} / ${one(s.assists)}`} />
            <StatTile label="CS per minute" value={one(s.csPerMin)} sub={`${int(s.goldPerMin)} gold / min`} />
            <StatTile
              label="Streak"
              value={view.streaks.current > 0 ? `${view.streaks.current}W` : `${-view.streaks.current}L`}
              tone={view.streaks.current > 0 ? "good" : "bad"}
              sub={`Best ${view.streaks.longestWin}W · worst ${view.streaks.longestLoss}L`}
            />
          </div>

          <div className="grid gap-4 xl:grid-cols-3">
            <div className="xl:col-span-2">
              <GamesOverTimeChart buckets={view.buckets.buckets} unit={view.buckets.unit} stale={stale} />
            </div>
            <ChartCard
              title="Roles"
              subtitle="Games per position"
              stale={stale}
              table={{ columns: ["Role", "Games", "Win rate", "KDA"], rows: view.roles.map((r) => [POSITION_LABELS[r.key as keyof typeof POSITION_LABELS] ?? r.key, r.summary.games, pct(r.summary.winRate), one(r.summary.kda)]) }}
            >
              {view.roles.length ? (
                <BarList
                  rows={POSITIONS.map((p) => view.roles.find((r) => r.key === p))
                    .filter((r) => !!r)
                    .map((r) => ({
                      key: r.key,
                      label: POSITION_LABELS[r.key as keyof typeof POSITION_LABELS] ?? r.key,
                      value: r.summary.games,
                      display: int(r.summary.games),
                      detail: `${pct(r.summary.winRate)} WR`,
                    }))}
                />
              ) : (
                <EmptyState title="No roles in these games">ARAM and Arena have no positions.</EmptyState>
              )}
            </ChartCard>
          </div>

          <div className="grid gap-4 xl:grid-cols-2">
            <WinRateTrendChart points={view.trend} window={20} stale={stale} />
            {lpSeries.length ? (
              <LpChart series={lpSeries} height={230} title="Solo/Duo LP" stale={ranked.isPlaceholderData} />
            ) : (
              <ChartCard title="Solo/Duo LP">
                <EmptyState title="No LP history yet">The rank is read after each ranked game; the line starts once two snapshots exist.</EmptyState>
              </ChartCard>
            )}
          </div>

          <div className="grid gap-4 xl:grid-cols-2">
            <ChartCard
              title="Top champions"
              subtitle="By games played"
              stale={stale}
              table={{
                columns: ["Champion", "Games", "Win rate", "KDA", "CS/min"],
                rows: view.champions.map((c) => [championName(statics, c.key), c.summary.games, pct(c.summary.winRate), one(c.summary.kda), one(c.summary.csPerMin)]),
              }}
            >
              <BarList
                rows={view.champions.map((c) => ({
                  key: c.key,
                  label: <ChampionLabel id={c.key} size={22} />,
                  value: c.summary.games,
                  display: int(c.summary.games),
                  detail: `${pct(c.summary.winRate)} · ${one(c.summary.kda)} KDA`,
                  to: `/champions/${c.key}?${search}`,
                }))}
              />
            </ChartCard>
            <HourHeatmap grid={view.grid} stale={stale} />
          </div>

          <Card>
            <CardHeader
              title="Recent matches"
              actions={
                <Link to={{ pathname: "/matches", search }} className="text-xs text-accent hover:underline">
                  All matches →
                </Link>
              }
            />
            <div className="space-y-1.5 px-3 pb-3">
              {recent.data?.pages[0]?.items.slice(0, 5).map((m) => <MatchRow key={`${m.matchId}-${m.puuid}`} match={m} account={byPuuid.get(m.puuid)} search={search} />)}
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
