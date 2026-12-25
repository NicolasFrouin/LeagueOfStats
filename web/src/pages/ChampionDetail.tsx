import type { AccountDto, GameRow } from "@los/shared";
import { ArrowLeft, Crosshair, Filter, FilterX, Gauge, LayoutDashboard, Medal, Package, Swords, type LucideIcon } from "lucide-react";
import { useMemo } from "react";
import { Link, Navigate, useLocation, useParams } from "react-router";
import { ChartCard } from "../charts/kit.tsx";
import { MapPlot, mapTime } from "../charts/map.tsx";
import { TooltipBox } from "../charts/kit.tsx";
import { GamesOverTimeChart, WinRateTrendChart } from "../charts/time.tsx";
import { DeathDamageCard, FeatsCard, KillDamageCard } from "../components/Feats.tsx";
import { ChampionIcon, ChampionLabel } from "../components/icons.tsx";
import { ItemImpact } from "../components/ItemImpact.tsx";
import { MatchRow } from "../components/MatchRow.tsx";
import { ChampionPerformance, PerformanceSkeleton } from "../components/Performance.tsx";
import { Bone, ChartSkeleton, LineSkeleton, ListSkeleton, Loading, MapSkeleton, MatchRowsSkeleton, TilesSkeleton } from "../components/Skeleton.tsx";
import { Tabs, type TabDef } from "../components/Tabs.tsx";
import { Button, Card, CardHeader, Delta, EmptyState, StatTile, WinRate } from "../components/ui.tsx";
import { useT } from "../i18n/index.tsx";
import { useAccounts, useFeats, useGames, useMap, useMastery, useMatchList, useStatic } from "../lib/api.ts";
import { championName } from "../lib/ddragon.ts";
import { historyQuery, periodOf, toApiQuery, useFilters } from "../lib/filters.ts";
import { compact, hours, int, kdaRatio, one, oneOrDash, pct } from "../lib/format.ts";
import { groupSummaries, rollingWinRate, summarize, timeBuckets, type Summary } from "../lib/stats.ts";
import { lastTab, openingTab, rememberTab } from "../lib/tabs.ts";

type ChampionTab = "overview" | "performance" | "matchups" | "fights" | "items" | "feats";

const TABS: { key: ChampionTab; icon: LucideIcon }[] = [
  { key: "overview", icon: LayoutDashboard },
  { key: "performance", icon: Gauge },
  { key: "matchups", icon: Swords },
  { key: "fights", icon: Crosshair },
  { key: "items", icon: Package },
  { key: "feats", icon: Medal },
];

/** One champion, in tabs with an address each; a link to the champion alone opens the tab last picked on another one. */
export function ChampionDetail() {
  const t = useT();
  const { championId, tab: asked } = useParams();
  const id = Number(championId);
  const location = useLocation();
  const { filters, search, set } = useFilters();
  const query = toApiQuery(filters, { champions: [id] });
  const inFilter = filters.champions.includes(id);
  const games = useGames(query);
  const mastery = useMastery(query);
  const accounts = useAccounts();
  const { data: statics } = useStatic();
  const rows = games.data ?? [];
  const history = useGames(historyQuery({ ...filters, champions: [id] }));
  const historyRows = history.data && !history.isPlaceholderData ? history.data : rows;

  const view = useMemo(
    () => ({
      s: summarize(rows),
      trend: rollingWinRate(historyRows, 10, periodOf(filters).from),
      buckets: timeBuckets(rows, periodOf(filters)),
    }),
    [rows, historyRows, filters],
  );

  const tabs = TABS.map(({ key, icon }): TabDef<ChampionTab> => ({ key, icon, label: t.champion.tabs[key], pathname: `/champions/${id}/${key}` }));
  const tab = tabs.find((x) => x.key === asked);
  if (!tab) {
    const key = openingTab(TABS.map((x) => x.key), lastTab("champion"));
    return <Navigate to={{ pathname: `/champions/${id}/${key}`, search: location.search }} replace />;
  }
  const s = view.s;
  const points = (mastery.data ?? []).filter((m) => m.championId === id);
  const byPuuid = new Map((accounts.data ?? []).map((a) => [a.puuid, a]));
  // This season's standing, per account that has one; the name only matters when several do.
  const seasons = points.filter((m) => m.milestone || m.grades?.length);

  return (
    <div className="space-y-4">
      <Link to={{ pathname: "/champions", search }} className="inline-flex items-center gap-1 text-sm text-ink-2 hover:text-ink">
        <ArrowLeft size={15} /> {t.champion.back}
      </Link>
      <div className="flex items-center gap-4">
        <ChampionIcon id={id} size={56} className="rounded-xl" />
        <div className="min-w-0">
          <h1 className="text-xl font-semibold">{championName(statics, id)}</h1>
          <p className="text-sm text-ink-2">
            {!mastery.data ? <LineSkeleton /> : points.length ? t.champion.mastery(compact(points.reduce((n, m) => n + m.points, 0)), Math.max(...points.map((m) => m.level))) : t.champion.noMastery}
          </p>
          {seasons.map((m) => (
            <p key={m.puuid} className="text-xs text-ink-2" title={t.champion.seasonHint}>
              {t.champion.season(seasons.length > 1 ? (byPuuid.get(m.puuid)?.gameName ?? "?") : "", m.milestone ?? 0, m.grades ?? [])}
            </p>
          ))}
        </div>
        <Button
          className="ml-auto"
          aria-pressed={inFilter}
          onClick={() => set({ champions: inFilter ? filters.champions.filter((c) => c !== id) : [...filters.champions, id] })}
        >
          {inFilter ? <FilterX size={15} /> : <Filter size={15} />}
          {inFilter ? t.champion.unfilterApp(championName(statics, id)) : t.champion.filterApp(championName(statics, id))}
        </Button>
      </div>

      {!games.data ? (
        <Loading>
          <Bone className="h-10 w-80 max-w-full" />
          <TabSkeleton tab={tab.key} />
        </Loading>
      ) : !rows.length ? (
        <Card>
          <EmptyState title={t.champion.noGames} />
        </Card>
      ) : (
        <>
          {/* The filter bar already holds the top of the page. */}
          <Tabs label={t.champion.sections} tabs={tabs} active={tab.key} sticky={false} replace onPick={(key) => rememberTab("champion", key)} />
          <div className="space-y-4">
            {tab.key === "overview" && (
              <>
                <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
                  <StatTile label={t.common.winRate} value={pct(s.winRate)} sub={t.common.record(s.wins, s.losses)} tone={s.winRate >= 0.5 ? "good" : "bad"} />
                  <StatTile label={t.common.gamesTitle} value={int(s.games)} sub={hours(s.seconds)} />
                  <StatTile label={t.common.kda} value={kdaRatio(s.kills, s.deaths, s.assists)} sub={`${one(s.kills)} / ${one(s.deaths)} / ${one(s.assists)}`} />
                  <StatTile label={t.dashboard.csPerMinute} value={oneOrDash(s.csPerMin)} sub={t.champion.damagePerMin(s.damagePerMin)} />
                  <StatTile label={t.champion.killParticipation} value={pct(s.kp)} sub={t.champion.teamDamage(pct(s.damageShare))} />
                  <LaneTile s={s} />
                </div>

                <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                  <GamesOverTimeChart buckets={view.buckets.buckets} unit={view.buckets.unit} stale={games.isPlaceholderData} />
                  <WinRateTrendChart points={view.trend} window={10} stale={games.isPlaceholderData} />
                </div>
                <RecentGames id={id} query={query} search={search} accounts={byPuuid} />
              </>
            )}
            {tab.key === "performance" && <ChampionPerformance key={id} championId={id} query={toApiQuery(filters, { champions: [] })} accounts={byPuuid} search={search} />}
            {tab.key === "matchups" && <Matchups rows={rows} />}
            {tab.key === "fights" && <Fights id={id} query={query} />}
            {tab.key === "items" && <ItemImpact query={query} />}
            {tab.key === "feats" && <ChampionFeats query={query} search={search} />}
          </div>
        </>
      )}
    </div>
  );
}

/** What a tab looks like before its data. */
function TabSkeleton({ tab }: { tab: ChampionTab }) {
  if (tab === "performance") return <PerformanceSkeleton />;
  if (tab === "matchups") return <ListSkeleton rows={16} />;
  if (tab === "feats" || tab === "items") return <ListSkeleton rows={20} />;
  if (tab === "fights") {
    return (
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
        <MapSkeleton />
        <div className="space-y-4">
          <ListSkeleton rows={8} />
          <ListSkeleton rows={10} />
        </div>
      </div>
    );
  }
  return (
    <>
      <TilesSkeleton count={6} className="grid-cols-2 md:grid-cols-4 xl:grid-cols-6" />
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <ChartSkeleton height={324} />
        <ChartSkeleton height={324} />
      </div>
    </>
  );
}

function RecentGames({ id, query, search, accounts }: { id: number; query: string; search: string; accounts: Map<string, AccountDto> }) {
  const t = useT();
  const { data: statics } = useStatic();
  const recent = useMatchList(query);
  return (
    <Card>
      <CardHeader title={t.champion.recentGames(championName(statics, id))} />
      {!recent.data && (
        <Loading className="space-y-1.5 px-3 pb-3">
          <MatchRowsSkeleton count={5} />
        </Loading>
      )}
      <div className="space-y-1.5 px-3 pb-3">
        {recent.data?.pages[0]?.items.slice(0, 10).map((m) => <MatchRow key={m.matchId} match={m} accounts={accounts} search={search} />)}
      </div>
    </Card>
  );
}

/** The champions met in lane, the most played against first. */
function Matchups({ rows }: { rows: GameRow[] }) {
  const t = useT();
  const { data: statics } = useStatic();
  const matchups = useMemo(() => groupSummaries(rows, (r) => r.opponentChampionId), [rows]);
  return (
    <ChartCard
      title={t.champion.matchups}
      subtitle={t.champion.matchupsSubtitle}
      table={{ columns: [t.common.opponent, t.common.gamesTitle, t.common.winRate, t.champion.gd10], rows: matchups.map((m) => [championName(statics, m.key), m.summary.games, pct(m.summary.winRate), m.summary.goldDiff10 === null ? "–" : int(m.summary.goldDiff10)]) }}
    >
      {matchups.length ? (
        <div className="max-h-[70dvh] overflow-y-auto px-2">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-surface text-xs text-ink-2">
              <tr>
                <th className="py-1.5 pl-2 text-left font-medium">{t.common.opponent}</th>
                <th className="text-right font-medium">{t.common.gamesTitle}</th>
                <th className="text-right font-medium">{t.common.winRate}</th>
                <th className="pr-2 text-right font-medium">{t.champion.gd10}</th>
              </tr>
            </thead>
            <tbody className="tnum">
              {matchups.map((m) => (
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
        <EmptyState title={t.champion.noMatchups}>{t.champion.noMatchupsBody}</EmptyState>
      )}
    </ChartCard>
  );
}

/** Where this champion kills and dies, how it kills, and what kills it. */
function Fights({ id, query }: { id: number; query: string }) {
  const map = useMap(query);
  const feats = useFeats(query);
  const t = useT();
  if (!map.data || !feats.data) {
    return (
      <Loading>
        <TabSkeleton tab="fights" />
      </Loading>
    );
  }
  return (
    <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
      <MapPlot
        stale={map.isPlaceholderData}
        zones={map.data.zones}
        totals={map.data}
        points={map.data.points.map((e, i) => ({
          key: `${e.matchId}-${i}`,
          x: e.x,
          y: e.y,
          kind: e.kind,
          tooltip: <TooltipBox title={mapTime(e.t)} rows={[{ key: "k", label: e.win ? t.common.gameWon : t.common.gameLost, value: e.kind === "kill" ? t.common.kill : t.common.death }]} />,
        }))}
      />
      <div className="min-w-0 space-y-4">
        <KillDamageCard championId={id} data={feats.data} stale={feats.isPlaceholderData} />
        <DeathDamageCard deaths={feats.data.deaths} stale={feats.isPlaceholderData} />
      </div>
    </div>
  );
}

function ChampionFeats({ query, search }: { query: string; search: string }) {
  const t = useT();
  const feats = useFeats(query);
  if (!feats.data) {
    return (
      <Loading>
        <TabSkeleton tab="feats" />
      </Loading>
    );
  }
  return <FeatsCard data={feats.data} forms={feats.data.forms} search={search} subtitle={t.feats.subtitle} />;
}

/** The average leads over the lane opponent, from the timelines: one wide tile, two by two when it is narrow. */
function LaneTile({ s }: { s: Summary }) {
  const t = useT();
  const leads = [
    [t.lane.cs10, s.csDiff10, 1],
    [t.lane.gold10, s.goldDiff10, 0],
    [t.lane.xp10, s.xpDiff10, 0],
    [t.lane.gold15, s.goldDiff15, 0],
  ] as const;
  return (
    <Card className="@container px-4 py-3 md:col-span-3 xl:col-span-2">
      <div className="text-xs text-ink-2">{t.lane.title}</div>
      {s.goldDiff10 === null ? (
        <div className="mt-1 text-xs text-ink-3">{t.champion.noTimelines}</div>
      ) : (
        <dl className="mt-1 grid grid-cols-2 gap-x-3 gap-y-1 @[16rem]:grid-cols-4">
          {leads.map(([label, value, digits]) => (
            <div key={label} className="flex flex-col-reverse">
              <dt className="truncate text-[11px] text-ink-3">{label}</dt>
              <dd className="text-base font-semibold">
                <Delta value={value} digits={digits} />
              </dd>
            </div>
          ))}
        </dl>
      )}
    </Card>
  );
}
