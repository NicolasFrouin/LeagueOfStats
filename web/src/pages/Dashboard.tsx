import { POSITIONS, type AccountDto, type GameRow, type Position } from "@los/shared";
import { useMemo } from "react";
import { Link } from "react-router";
import { BarList } from "../charts/BarList.tsx";
import { PingsCard, VisionCard } from "../charts/game.tsx";
import { HourHeatmap } from "../charts/heatmaps.tsx";
import { ChartCard } from "../charts/kit.tsx";
import { GamesOverTimeChart, LpChart, WinRateTrendChart } from "../charts/time.tsx";
import { ChampionLabel } from "../components/icons.tsx";
import { LiveBanner } from "../components/LiveBanner.tsx";
import { MatchRow } from "../components/MatchRow.tsx";
import { ChartSkeleton, Loading, MatchRowsSkeleton, TilesSkeleton } from "../components/Skeleton.tsx";
import { Card, CardHeader, EmptyState, StatTile } from "../components/ui.tsx";
import { useT } from "../i18n/index.tsx";
import { useAccounts, useGames, useMatchList, useMe, useRanked, useRecapGames, useStatic, useStatus } from "../lib/api.ts";
import { championName } from "../lib/ddragon.ts";
import { historyQuery, inPeriod, periodName, periodOf, useFilters } from "../lib/filters.ts";
import { clock, hours, int, kdaRatio, one, oneOrDash, pct } from "../lib/format.ts";
import { recapExtras } from "../lib/recap.ts";
import { hourWeekday, groupSummaries, rollingWinRate, streaks, summarize, timeBuckets } from "../lib/stats.ts";
import { ProgressChart } from "../charts/progress.tsx";

export function NoAccounts() {
  const t = useT();
  const status = useStatus();
  const member = useMe().data?.user?.role === "member";
  const settings = (
    <Link to="/settings" className="text-accent underline">
      {t.nav.settings}
    </Link>
  );
  return (
    <Card>
      <EmptyState title={t.dashboard.noAccounts}>
        {member ? t.settings.noneShared : status.data?.apiKeyConfigured === false ? t.dashboard.noAccountsNoKey(settings) : t.dashboard.noAccountsBody(settings)}
      </EmptyState>
    </Card>
  );
}

export function Dashboard() {
  const t = useT();
  const { filters, apiQuery, search } = useFilters();
  const accounts = useAccounts();
  const games = useGames(apiQuery);
  const ranked = useRanked(apiQuery);
  const recent = useMatchList(apiQuery);
  const extraGames = useRecapGames(apiQuery);
  // The games before the period too, for rolling means that start full at the period's first game.
  const history = useGames(historyQuery(filters));
  const { data: statics } = useStatic();
  const rows = games.data ?? [];
  const stale = games.isPlaceholderData;
  const historyRows = history.data && !history.isPlaceholderData ? history.data : rows;
  const from = periodOf(filters).from;

  const view = useMemo(() => {
    const summary = summarize(rows);
    return {
      summary,
      buckets: timeBuckets(rows, periodOf(filters)),
      trend: rollingWinRate(historyRows, 20, from),
      champions: groupSummaries(rows, (r) => r.championId).slice(0, 8),
      roles: groupSummaries(rows, (r: GameRow) => (r.position || null) as string | null),
      grid: hourWeekday(rows),
      streaks: streaks(rows),
    };
  }, [rows, historyRows, from, filters]);
  const extras = useMemo(() => recapExtras(extraGames.data ?? []), [extraGames.data]);

  if (accounts.data && !accounts.data.length) return <NoAccounts />;
  if (!games.data) {
    return (
      <Loading>
        <TilesSkeleton count={6} className="grid-cols-2 md:grid-cols-3 xl:grid-cols-6" />
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
          <ChartSkeleton height={324} className="xl:col-span-2" />
          <ChartSkeleton height={324} />
        </div>
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <ChartSkeleton height={304} />
          <ChartSkeleton height={304} />
        </div>
        <ChartSkeleton height={354} />
      </Loading>
    );
  }

  const byPuuid = new Map((accounts.data ?? []).map((a) => [a.puuid, a]));
  const s = view.summary;
  const roleName = (key: string) => t.positions[key as Position] ?? key;
  const lpSeries = (ranked.data?.accounts ?? [])
    .map((r) => ({ account: byPuuid.get(r.puuid), points: r.history.RANKED_SOLO_5x5 ?? [] }))
    .filter((x): x is { account: AccountDto; points: NonNullable<typeof x.points> } => !!x.account && x.points.length > 1)
    .map((x) => ({
      puuid: x.account.puuid,
      name: x.account.gameName,
      color: x.account.color,
      points: x.points.filter((p) => inPeriod(p.t, periodOf(filters))),
    }))
    .filter((x) => x.points.length > 1);

  return (
    <div className="space-y-4">
      <LiveBanner accounts={filters.accounts} />

      {!rows.length ? (
        <Card>
          <EmptyState title={t.common.noGamesInSlice}>{t.common.noGamesHint}</EmptyState>
        </Card>
      ) : (
        <>
          <div className="fade-stale grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6" data-stale={stale}>
            <StatTile label={t.common.winRate} value={pct(s.winRate)} sub={t.common.record(s.wins, s.losses)} tone={s.winRate >= 0.5 ? "good" : "bad"} />
            <StatTile label={t.common.gamesTitle} value={int(s.games)} sub={filters.zoom ? periodName(filters.zoom) : t.filters.ranges[filters.range]} />
            <StatTile label={t.dashboard.timePlayed} value={hours(s.seconds)} sub={t.dashboard.minPerGame(s.seconds / 60 / Math.max(1, s.games))} />
            <StatTile label={t.common.kda} value={kdaRatio(s.kills, s.deaths, s.assists)} sub={`${one(s.kills)} / ${one(s.deaths)} / ${one(s.assists)}`} />
            <StatTile label={t.dashboard.csPerMinute} value={oneOrDash(s.csPerMin)} sub={t.dashboard.goldPerMin(s.goldPerMin)} />
            <StatTile
              label={t.dashboard.streak}
              value={t.dashboard.streakValue(view.streaks.current)}
              tone={view.streaks.current > 0 ? "good" : "bad"}
              sub={t.dashboard.bestWorst(view.streaks.longestWin, view.streaks.longestLoss)}
            />
          </div>

          <div className="grid gap-4 xl:grid-cols-3">
            <div className="xl:col-span-2">
              <GamesOverTimeChart buckets={view.buckets.buckets} unit={view.buckets.unit} stale={stale} />
            </div>
            <ChartCard
              title={t.dashboard.roles}
              subtitle={t.dashboard.rolesSubtitle}
              stale={stale}
              table={{
                columns: [t.common.role, t.common.gamesTitle, t.common.winRate, t.common.kda, t.quest.column],
                rows: view.roles.map((r) => [
                  roleName(r.key),
                  r.summary.games,
                  pct(r.summary.winRate),
                  one(r.summary.kda),
                  r.summary.questAt !== null ? clock(r.summary.questAt / 1000) : "–",
                ]),
              }}
            >
              {view.roles.length ? (
                <BarList
                  labels="short"
                  rows={POSITIONS.map((p) => view.roles.find((r) => r.key === p))
                    .filter((r) => !!r)
                    .map((r) => ({
                      key: r.key,
                      label: roleName(r.key),
                      value: r.summary.games,
                      display: int(r.summary.games),
                      detail:
                        r.summary.questAt !== null
                          ? t.quest.roleDetail(pct(r.summary.winRate), clock(r.summary.questAt / 1000))
                          : t.dashboard.wrShort(pct(r.summary.winRate)),
                    }))}
                />
              ) : (
                <EmptyState title={t.dashboard.noRoles}>{t.dashboard.noRolesBody}</EmptyState>
              )}
            </ChartCard>
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <WinRateTrendChart points={view.trend} window={20} stale={stale} />
            {!ranked.data ? (
              <Loading>
                <ChartSkeleton height={304} />
              </Loading>
            ) : lpSeries.length ? (
              <LpChart series={lpSeries} height={230} title={t.dashboard.soloLp} stale={ranked.isPlaceholderData} />
            ) : (
              <ChartCard title={t.dashboard.soloLp}>
                <EmptyState title={t.dashboard.noLpYet}>{t.dashboard.noLpYetBody}</EmptyState>
              </ChartCard>
            )}
          </div>

          <ProgressChart rows={historyRows} from={from} accounts={byPuuid} stale={stale} />

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <ChartCard
              title={t.dashboard.topChampions}
              subtitle={t.dashboard.byGamesPlayed}
              stale={stale}
              table={{
                columns: [t.common.champion, t.common.gamesTitle, t.common.winRate, t.common.kda, t.dashboard.csPerMinShort],
                rows: view.champions.map((c) => [championName(statics, c.key), c.summary.games, pct(c.summary.winRate), one(c.summary.kda), oneOrDash(c.summary.csPerMin)]),
              }}
            >
              <BarList
                rows={view.champions.map((c) => ({
                  key: c.key,
                  label: <ChampionLabel id={c.key} size={22} />,
                  value: c.summary.games,
                  display: int(c.summary.games),
                  detail: t.dashboard.championDetail(pct(c.summary.winRate), one(c.summary.kda)),
                  to: `/champions/${c.key}?${search}`,
                }))}
              />
            </ChartCard>
            <HourHeatmap grid={view.grid} stale={stale} />
          </div>

          {extraGames.data ? (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              <VisionCard v={extras.vision} mode="average" stale={extraGames.isPlaceholderData} />
              <PingsCard x={extras} stale={extraGames.isPlaceholderData} />
            </div>
          ) : (
            <Loading className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              <ChartSkeleton height={419} />
              <ChartSkeleton height={419} />
            </Loading>
          )}

          <Card>
            <CardHeader
              title={t.dashboard.recentMatches}
              actions={
                <Link to={{ pathname: "/matches", search }} className="text-xs text-accent hover:underline">
                  {t.dashboard.allMatches}
                </Link>
              }
            />
            {!recent.data && (
              <Loading className="space-y-1.5 px-3 pb-3">
                <MatchRowsSkeleton count={5} />
              </Loading>
            )}
            <div className="space-y-1.5 px-3 pb-3">
              {recent.data?.pages[0]?.items.slice(0, 5).map((m) => <MatchRow key={m.matchId} match={m} accounts={byPuuid} search={search} />)}
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
