import { useMemo } from "react";
import { Link } from "react-router";
import { TooltipBox } from "../charts/kit.tsx";
import { MapPlot, mapTime } from "../charts/match.tsx";
import { Card, EmptyState, PageTitle, Spinner } from "../components/ui.tsx";
import { useAccounts, useMapEvents, useStatic } from "../lib/api.ts";
import { championName } from "../lib/ddragon.ts";
import { useFilters } from "../lib/filters.ts";
import { int, pct } from "../lib/format.ts";
import { NoAccounts } from "./Dashboard.tsx";

const EARLY_MS = 14 * 60_000;

export function MapPage() {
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
        title="Map"
        subtitle={
          <>
            Where you get kills and die on Summoner's Rift, from match timelines (latest {int(4000)} events max). Filter one champion from the{" "}
            <Link to={{ pathname: "/champions", search }} className="text-accent hover:underline">
              Champions
            </Link>{" "}
            page.
          </>
        }
      />
      {!list.length ? (
        <Card>
          <EmptyState title="No kills or deaths to place">Timelines are needed: they come with new games, and with backfilled ones when BACKFILL_TIMELINES=true.</EmptyState>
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
                  rows={[{ key: "k", label: e.win ? "game won" : "game lost", value: e.kind === "kill" ? "Kill" : "Death" }]}
                />
              ),
            }))}
          />
          <Card className="space-y-3 px-4 py-4 text-sm">
            <div>
              <div className="text-xs text-ink-2">Kills placed</div>
              <div className="text-2xl font-semibold">{int(stats.kills)}</div>
            </div>
            <div>
              <div className="text-xs text-ink-2">Deaths placed</div>
              <div className="text-2xl font-semibold">{int(stats.deaths)}</div>
            </div>
            <div>
              <div className="text-xs text-ink-2">Deaths before 14 minutes</div>
              <div className="text-2xl font-semibold">{stats.deaths ? pct(stats.early / stats.deaths) : "–"}</div>
              <div className="text-xs text-ink-3">The laning phase, before turret plates fall</div>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
