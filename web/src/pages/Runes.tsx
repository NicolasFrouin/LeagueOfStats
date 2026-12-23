import { useMemo } from "react";
import { BarList } from "../charts/BarList.tsx";
import { RuneIcon } from "../components/icons.tsx";
import { RuneAverages } from "../components/RuneAverages.tsx";
import { RuneRow } from "../components/runes.tsx";
import { ListSkeleton, PageLoading } from "../components/Skeleton.tsx";
import { Card, CardHeader, EmptyState, PageTitle, WinRate } from "../components/ui.tsx";
import { useT } from "../i18n/index.tsx";
import { useAccounts, useRuneGames, useStatic } from "../lib/api.ts";
import { useFilters } from "../lib/filters.ts";
import { int, pct } from "../lib/format.ts";
import { runeAverages, runeSummary, type Tally } from "../lib/runes.ts";
import { NoAccounts } from "./Dashboard.tsx";

/** Rune stats over the filter bar's slice: keystones, whole pages, what each rune does per game, tree pairs, minor runes and stat shards. */
export function Runes() {
  const t = useT();
  const { apiQuery, search } = useFilters();
  const accounts = useAccounts();
  const games = useRuneGames(apiQuery);
  const { data: statics } = useStatic();
  const s = useMemo(() => runeSummary(games.data ?? []), [games.data]);
  const averages = useMemo(() => runeAverages(games.data ?? [], statics?.runes ?? {}), [games.data, statics]);
  const keystones = new Set(s.keystones.map((k) => k.id));
  const name = (id: number) => statics?.runes[id]?.name ?? t.icons.rune;

  if (accounts.data && !accounts.data.length) return <NoAccounts />;
  if (!games.data) {
    return (
      <PageLoading title={t.runes.title}>
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <ListSkeleton rows={12} />
          <ListSkeleton rows={12} />
        </div>
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
          <ListSkeleton rows={10} />
          <ListSkeleton rows={10} />
          <ListSkeleton rows={10} />
        </div>
      </PageLoading>
    );
  }

  const label = (id: number, size = 22) => (
    <span className="flex min-w-0 items-center gap-2">
      <RuneIcon id={id} size={size} />
      <span className="truncate">{name(id)}</span>
    </span>
  );
  const detail = (x: Tally) => t.runes.detail(pct(x.wins / x.games), pct(x.games / s.games));

  return (
    <div className="space-y-4">
      <PageTitle title={t.runes.title} subtitle={t.runes.subtitle(s.games)} />
      {!s.games ? (
        <Card>
          <EmptyState title={t.runes.empty}>{t.runes.emptyBody}</EmptyState>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <Card>
              <CardHeader title={t.runes.keystones} subtitle={t.runes.keystonesSubtitle} />
              <div className="overflow-x-auto">
                <table className="tnum w-full text-sm">
                  <thead className="text-xs text-ink-2">
                    <tr className="border-y border-line">
                      <th className="py-2 pl-4 text-left font-medium">{t.runes.keystone}</th>
                      <th className="px-3 text-right font-medium">{t.items.columns.games}</th>
                      <th className="px-3 text-right font-medium">{t.items.columns.share}</th>
                      <th className="pr-4 pl-3 text-left font-medium">{t.items.columns.winRate}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {s.keystones.slice(0, 10).map((k) => (
                      <tr key={k.id} className="border-b border-line last:border-0">
                        <td className="py-1.5 pl-4">{label(k.id, 28)}</td>
                        <td className="px-3 text-right text-ink">{int(k.games)}</td>
                        <td className="px-3 text-right text-ink-2">{pct(k.games / s.games)}</td>
                        <td className="pr-4 pl-3">
                          <WinRate wins={k.wins} games={k.games} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>

            <Card>
              <CardHeader title={t.runes.pages} subtitle={t.runes.pagesSubtitle} />
              <ul className="divide-y divide-line border-t border-line">
                {s.pages.slice(0, 6).map((page) => (
                  <li key={page.key} className="flex flex-wrap items-center gap-3 px-4 py-2">
                    <RuneRow runes={page.runes} shards={page.shards} size={20} />
                    <span className="tnum ml-auto w-12 text-right text-sm text-ink">{int(page.games)}</span>
                    <WinRate wins={page.wins} games={page.games} />
                  </li>
                ))}
              </ul>
            </Card>
          </div>

          <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
            <RuneAverages title={t.runes.keystonesDo} rows={averages.filter((r) => keystones.has(r.id))} search={search} />
            <RuneAverages title={t.runes.runesDo} rows={averages.filter((r) => !keystones.has(r.id))} search={search} />
          </div>

          <div className="grid gap-4 xl:grid-cols-3">
            <Card className="pb-3">
              <CardHeader title={t.runes.trees} subtitle={t.runes.treesSubtitle} />
              <BarList
                rows={s.trees.slice(0, 8).map((tree) => ({
                  key: tree.key,
                  label: (
                    <span className="flex min-w-0 flex-col gap-0.5" title={`${name(tree.primary)} + ${name(tree.sub)}`}>
                      <span className="flex min-w-0 items-center gap-1.5">
                        <RuneIcon id={tree.primary} size={16} />
                        <span className="truncate text-xs">{name(tree.primary)}</span>
                      </span>
                      <span className="flex min-w-0 items-center gap-1.5 text-ink-2">
                        <RuneIcon id={tree.sub} size={12} className="ml-0.5" />
                        <span className="truncate text-[11px]">+ {name(tree.sub)}</span>
                      </span>
                    </span>
                  ),
                  value: tree.games,
                  display: int(tree.games),
                  detail: detail(tree),
                }))}
              />
            </Card>
            <Card className="pb-3">
              <CardHeader title={t.runes.minor} subtitle={t.runes.minorSubtitle} />
              <BarList rows={s.runes.slice(0, 10).map((r) => ({ key: r.id, label: label(r.id, 20), value: r.games, display: int(r.games), detail: detail(r) }))} />
            </Card>
            <Card className="pb-3">
              <CardHeader title={t.runes.shards} subtitle={t.runes.shardsSubtitle} />
              {s.shards.map((row, i) =>
                row.length ? (
                  <div key={i} className="mb-2">
                    <div className="px-4 pb-1 text-[11px] font-semibold tracking-wide text-ink-3 uppercase">{t.runes.shardRows[i]}</div>
                    <BarList rows={row.slice(0, 3).map((r) => ({ key: r.id, label: label(r.id, 18), value: r.games, display: int(r.games), detail: detail(r) }))} />
                  </div>
                ) : null,
              )}
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
