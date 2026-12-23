import { useMemo } from "react";
import { Link } from "react-router";
import { TooltipBox } from "../charts/kit.tsx";
import { MapPlot, mapTime } from "../charts/map.tsx";
import { ListSkeleton, MapSkeleton, PageLoading } from "../components/Skeleton.tsx";
import { Card, EmptyState, PageTitle } from "../components/ui.tsx";
import { useT } from "../i18n/index.tsx";
import { useAccounts, useMap, useStatic } from "../lib/api.ts";
import { championName } from "../lib/ddragon.ts";
import { useFilters } from "../lib/filters.ts";
import { int, pct } from "../lib/format.ts";
import { NoAccounts } from "./Dashboard.tsx";

/** Every kill and death in the filters: the totals and zones count them all, the points view shows the newest ones. */
export function MapPage() {
  const t = useT();
  const { apiQuery, search } = useFilters();
  const accounts = useAccounts();
  const map = useMap(apiQuery);
  const { data: statics } = useStatic();
  const data = map.data;
  const list = data?.points ?? [];

  const points = useMemo(
    () =>
      list.map((e, i) => ({
        key: `${e.matchId}-${i}`,
        x: e.x,
        y: e.y,
        kind: e.kind,
        tooltip: (
          <TooltipBox
            title={`${championName(statics, e.championId)} · ${mapTime(e.t)}`}
            rows={[{ key: "k", label: e.win ? t.common.gameWon : t.common.gameLost, value: e.kind === "kill" ? t.common.kill : t.common.death }]}
          />
        ),
      })),
    [list, statics, t],
  );

  if (accounts.data && !accounts.data.length) return <NoAccounts />;
  if (!data) {
    return (
      <PageLoading title={t.mapPage.title}>
        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,560px)_1fr]">
          <MapSkeleton />
          <ListSkeleton rows={4} />
        </div>
      </PageLoading>
    );
  }

  return (
    <div className="space-y-4">
      <PageTitle
        title={t.mapPage.title}
        subtitle={t.mapPage.subtitle(
          <Link to={{ pathname: "/champions", search }} className="text-accent hover:underline">
            {t.nav.champions}
          </Link>,
        )}
      />
      {!list.length ? (
        <Card>
          <EmptyState title={t.mapPage.empty}>{t.mapPage.emptyBody}</EmptyState>
        </Card>
      ) : (
        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,560px)_1fr]">
          <MapPlot stale={map.isPlaceholderData} points={points} zones={data.zones} totals={data} />
          <Card className="space-y-3 px-4 py-4 text-sm">
            <div>
              <div className="text-xs text-ink-2">{t.mapPage.killsPlaced}</div>
              <div className="text-2xl font-semibold">{int(data.kills)}</div>
            </div>
            <div>
              <div className="text-xs text-ink-2">{t.mapPage.deathsPlaced}</div>
              <div className="text-2xl font-semibold">{int(data.deaths)}</div>
            </div>
            <div>
              <div className="text-xs text-ink-2">{t.mapPage.earlyDeaths}</div>
              <div className="text-2xl font-semibold">{data.deaths ? pct(data.earlyDeaths / data.deaths) : "–"}</div>
              <div className="text-xs text-ink-3">{t.mapPage.earlyDeathsHint}</div>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
