import { LineSkeleton, Loading, MatchRowsSkeleton } from "../components/Skeleton.tsx";
import { Button, Card, EmptyState, PageTitle } from "../components/ui.tsx";
import { MatchRow } from "../components/MatchRow.tsx";
import { useT } from "../i18n/index.tsx";
import { useAccounts, useMatchList } from "../lib/api.ts";
import { useFilters } from "../lib/filters.ts";
import { NoAccounts } from "./Dashboard.tsx";

export function Matches() {
  const t = useT();
  const { apiQuery, search } = useFilters();
  const accounts = useAccounts();
  const list = useMatchList(apiQuery);
  const items = list.data?.pages.flatMap((p) => p.items) ?? [];
  const total = list.data?.pages[0]?.total ?? 0;
  const byPuuid = new Map((accounts.data ?? []).map((a) => [a.puuid, a]));

  if (accounts.data && !accounts.data.length) return <NoAccounts />;
  return (
    <div>
      <PageTitle title={t.matches.title} subtitle={list.data ? t.matches.subtitle(total) : <LineSkeleton />} />
      {!list.data ? (
        <Loading className="space-y-1.5">
          <MatchRowsSkeleton count={8} />
        </Loading>
      ) : !items.length ? (
        <Card>
          <EmptyState title={t.common.noGamesInSlice}>{t.common.tryAnotherRange}</EmptyState>
        </Card>
      ) : (
        <div className="fade-stale space-y-1.5" data-stale={list.isPlaceholderData}>
          {items.map((m) => (
            <MatchRow key={m.matchId} match={m} accounts={byPuuid} search={search} />
          ))}
          {list.hasNextPage && (
            <div className="pt-2 text-center">
              <Button onClick={() => list.fetchNextPage()} disabled={list.isFetchingNextPage}>
                {list.isFetchingNextPage ? t.common.loading : t.matches.loadMore(total - items.length)}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
