import { Hammer, Scale } from "lucide-react";
import { useMemo, useState } from "react";
import { useParams } from "react-router";
import { BarList } from "../charts/BarList.tsx";
import { FirstItemTimingChart } from "../charts/items.tsx";
import { ItemIcon } from "../components/icons.tsx";
import { ItemImpact } from "../components/ItemImpact.tsx";
import { LineSkeleton, ListSkeleton, Loading, TilesSkeleton } from "../components/Skeleton.tsx";
import { Tabs, type TabDef } from "../components/Tabs.tsx";
import { Button, Card, CardHeader, EmptyState, PageTitle, Segmented, StatTile, WinRate } from "../components/ui.tsx";
import { useT } from "../i18n/index.tsx";
import { useAccounts, useItemGames, useStatic } from "../lib/api.ts";
import { useFilters } from "../lib/filters.ts";
import { clock, int, one, pct } from "../lib/format.ts";
import { itemSummary, type ItemStat } from "../lib/items.ts";
import { NoAccounts } from "./Dashboard.tsx";

/** Below this, a win rate says little: the "best win rate" sort leaves those items out. */
const MIN_GAMES = 5;
const ROWS = 12;

type ItemsTab = "builds" | "impact";

/** What gets built, then what it seems to change. */
export function Items() {
  const t = useT();
  const { tab: asked } = useParams();
  const { apiQuery } = useFilters();
  const accounts = useAccounts();
  const games = useItemGames(apiQuery);
  const { data: statics } = useStatic();
  const [sort, setSort] = useState<"most" | "best">("most");
  const [all, setAll] = useState(false);

  const s = useMemo(() => itemSummary(games.data ?? [], (id) => statics?.items[id]?.kind), [games.data, statics]);
  const name = (id: number) => statics?.items[id]?.name ?? t.icons.item(id);

  if (accounts.data && !accounts.data.length) return <NoAccounts />;

  const tabs: TabDef<ItemsTab>[] = [
    { key: "builds", label: t.items.tabs.builds, icon: Hammer, pathname: "/items" },
    { key: "impact", label: t.items.tabs.impact, icon: Scale, pathname: "/items/impact" },
  ];
  const tab: ItemsTab = asked === "impact" ? "impact" : "builds";

  const label = (id: number) => (
    <span className="flex min-w-0 items-center gap-2">
      <ItemIcon id={id} size={22} />
      <span className="truncate">{name(id)}</span>
    </span>
  );
  const bars = (list: ItemStat[]) =>
    list.slice(0, 8).map((i) => ({
      key: i.itemId,
      label: label(i.itemId),
      value: i.games,
      display: int(i.games),
      detail: t.items.detail(pct(i.wins / i.games), i.at !== null ? clock(i.at) : null),
    }));

  const built = sort === "best" ? s.built.filter((i) => i.games >= MIN_GAMES).sort((a, b) => b.wins / b.games - a.wins / a.games || b.games - a.games) : s.built;
  const shown = all ? built : built.slice(0, ROWS);

  return (
    <div className="space-y-4">
      <PageTitle title={t.items.title} subtitle={games.data ? t.items.subtitle(s.games, s.timed) : <LineSkeleton />} />
      {/* The filter bar already holds the top of the page. */}
      <Tabs label={t.items.sections} tabs={tabs} active={tab} sticky={false} replace />

      {!games.data ? (
        <Loading>
          <TilesSkeleton count={4} className="grid-cols-2 lg:grid-cols-4" />
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-[3fr_2fr]">
            <ListSkeleton rows={12} />
            <ListSkeleton rows={8} className="self-start" />
          </div>
        </Loading>
      ) : !s.built.length ? (
        <Card>
          <EmptyState title={t.items.empty}>{t.items.emptyBody}</EmptyState>
        </Card>
      ) : tab === "impact" ? (
        <ItemImpact query={apiQuery} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {s.milestones.map((m, i) => (
              <StatTile key={i} label={t.items.milestone(i)} value={m.at !== null ? clock(m.at) : "–"} sub={s.timed ? t.items.reached(pct(m.reached / s.timed)) : undefined} />
            ))}
            <StatTile label={t.items.perGame} value={s.finishedPerGame !== null ? one(s.finishedPerGame) : "–"} sub={t.items.perGameSub} />
          </div>

          <div className="grid gap-4 xl:grid-cols-[3fr_2fr]">
            <Card>
              <CardHeader
                title={t.items.built}
                subtitle={sort === "best" ? t.items.bestHint(MIN_GAMES) : t.items.builtSubtitle}
                actions={
                  <Segmented
                    label={t.items.built}
                    value={sort}
                    onChange={setSort}
                    options={[
                      { value: "most", label: t.items.sortMost },
                      { value: "best", label: t.items.sortBest },
                    ]}
                  />
                }
              />
              <div className="overflow-x-auto">
                <table className="tnum w-full min-w-[480px] text-sm">
                  <thead className="text-xs text-ink-2">
                    <tr className="border-b border-line">
                      <th className="py-2 pl-4 text-left font-medium">{t.items.columns.item}</th>
                      <th className="px-3 text-right font-medium">{t.items.columns.games}</th>
                      <th className="px-3 text-right font-medium">{t.items.columns.share}</th>
                      <th className="px-3 text-left font-medium">{t.items.columns.winRate}</th>
                      <th className="pr-4 pl-3 text-right font-medium">{t.items.columns.at}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((i) => (
                      <tr key={i.itemId} className="border-b border-line last:border-0">
                        <td className="py-1.5 pl-4">{label(i.itemId)}</td>
                        <td className="px-3 text-right text-ink">{int(i.games)}</td>
                        <td className="px-3 text-right text-ink-2">{pct(i.games / s.games)}</td>
                        <td className="px-3">
                          <WinRate wins={i.wins} games={i.games} />
                        </td>
                        <td className="pr-4 pl-3 text-right text-ink-2">{i.at !== null ? clock(i.at) : "–"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {built.length > ROWS && (
                <div className="border-t border-line px-2 py-1.5">
                  <Button variant="ghost" onClick={() => setAll(!all)}>
                    {all ? t.items.showLess : t.items.showAll(built.length)}
                  </Button>
                </div>
              )}
            </Card>

            <div className="space-y-4">
              <Card className="pb-3">
                <CardHeader title={t.items.first} subtitle={t.items.firstSubtitle} />
                <BarList rows={bars(s.first)} />
              </Card>
              <Card className="pb-3">
                <CardHeader title={t.items.boots} subtitle={t.items.bootsSubtitle} />
                <BarList rows={bars(s.boots)} />
              </Card>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <FirstItemTimingChart timing={s.timing} stale={games.isPlaceholderData} />
            <Card>
              <CardHeader title={t.items.starts} subtitle={t.items.startsSubtitle} />
              <ul className="divide-y divide-line border-t border-line">
                {s.starts.slice(0, 6).map((start) => (
                  <li key={start.key} className="flex items-center gap-3 px-4 py-2 text-sm">
                    <span className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                      {start.items.map((i) => (
                        <span key={i.itemId} className="relative inline-flex" title={name(i.itemId)}>
                          <ItemIcon id={i.itemId} size={26} />
                          {i.count > 1 && <span className="absolute -right-1 -bottom-1 rounded bg-surface-3 px-0.5 text-[10px] font-semibold text-ink">×{i.count}</span>}
                        </span>
                      ))}
                    </span>
                    <span className="tnum w-16 text-right text-ink">{int(start.games)}</span>
                    <WinRate wins={start.wins} games={start.games} />
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
