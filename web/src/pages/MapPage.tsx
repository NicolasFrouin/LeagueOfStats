import { useMemo } from "react";
import { Link } from "react-router";
import { TooltipBox } from "../charts/kit.tsx";
import { MapPlot, mapTime } from "../charts/match.tsx";
import { Card, EmptyState, PageTitle, Spinner } from "../components/ui.tsx";
import { useT } from "../i18n/index.tsx";
import { useAccounts, useMapEvents, useStatic } from "../lib/api.ts";
import { championName } from "../lib/ddragon.ts";
import { useFilters } from "../lib/filters.ts";
import { int, pct } from "../lib/format.ts";
import { NoAccounts } from "./Dashboard.tsx";

const EARLY_MS = 14 * 60_000;

export function MapPage() {
  const t = useT();
  const { apiQuery, search } = useFilters();
  const accounts = useAccounts();
  const events = useMapEvents(apiQuery);
  const { data: statics } = useStatic();
  const list = events.data ?? [];

  const stats = useMemo(() => {
    const deaths = list.filter((e) => e.kind === "death");
    const early = deaths.filter((e) => e.t < EARLY_MS).length;
    return { kills: list.length - deaths.length, deaths: deaths.length, early };
  }, [list]);

  if (accounts.data && !accounts.data.length) return <NoAccounts />;
  if (events.isLoading) return <Spinner />;

  return (
    <div className="space-y-4">
      <PageTitle
        title={t.mapPage.title}
        subtitle={t.mapPage.subtitle(
          int(4000),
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
          <MapPlot
            stale={events.isPlaceholderData}
            points={list.map((e, i) => ({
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
            }))}
          />
          <Card className="space-y-3 px-4 py-4 text-sm">
            <div>
              <div className="text-xs text-ink-2">{t.mapPage.killsPlaced}</div>
              <div className="text-2xl font-semibold">{int(stats.kills)}</div>
            </div>
            <div>
              <div className="text-xs text-ink-2">{t.mapPage.deathsPlaced}</div>
              <div className="text-2xl font-semibold">{int(stats.deaths)}</div>
            </div>
            <div>
              <div className="text-xs text-ink-2">{t.mapPage.earlyDeaths}</div>
              <div className="text-2xl font-semibold">{stats.deaths ? pct(stats.early / stats.deaths) : "–"}</div>
              <div className="text-xs text-ink-3">{t.mapPage.earlyDeathsHint}</div>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
