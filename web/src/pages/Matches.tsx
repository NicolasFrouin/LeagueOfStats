import { Card, EmptyState, PageTitle, Spinner, Button } from "../components/ui.tsx";
import { MatchRow } from "../components/MatchRow.tsx";
import { useAccounts, useMatchList } from "../lib/api.ts";
import { useFilters } from "../lib/filters.ts";
import { int } from "../lib/format.ts";
import { NoAccounts } from "./Dashboard.tsx";

export function Matches() {
  const { apiQuery, search } = useFilters();
  const accounts = useAccounts();
  const list = useMatchList(apiQuery);
  const items = list.data?.pages.flatMap((p) => p.items) ?? [];
  const total = list.data?.pages[0]?.total ?? 0;
  const byPuuid = new Map((accounts.data ?? []).map((a) => [a.puuid, a]));

  if (accounts.data && !accounts.data.length) return <NoAccounts />;
  return (
    <div>
      <PageTitle title="Matches" subtitle={list.data ? `${int(total)} games in this slice` : undefined} />
      {list.isLoading ? (
        <Spinner />
      ) : !items.length ? (
        <Card>
          <EmptyState title="No games in this slice">Try a longer date range or another queue.</EmptyState>
        </Card>
      ) : (
        <div className="fade-stale space-y-1.5" data-stale={list.isPlaceholderData}>
          {items.map((m) => (
            <MatchRow key={`${m.matchId}-${m.puuid}`} match={m} account={byPuuid.get(m.puuid)} search={search} />
          ))}
          {list.hasNextPage && (
            <div className="pt-2 text-center">
              <Button onClick={() => list.fetchNextPage()} disabled={list.isFetchingNextPage}>
                {list.isFetchingNextPage ? "Loading…" : `Load more (${int(total - items.length)} left)`}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
