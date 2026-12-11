import { rankLabel, type AccountDto } from "@los/shared";
import { useMemo, useState } from "react";
import { Link } from "react-router";
import { LpChart } from "../charts/time.tsx";
import { ChampionIcon } from "../components/icons.tsx";
import { AccountDot, Card, CardHeader, Delta, EmptyState, PageTitle, Result, Segmented, Spinner, StatTile } from "../components/ui.tsx";
import { useAccounts, useGames, useRanked, useStatic } from "../lib/api.ts";
import { championName } from "../lib/ddragon.ts";
import { rangeStart, toApiQuery, useFilters } from "../lib/filters.ts";
import { dateTime, int, one, pct, timeAgo } from "../lib/format.ts";
import { NoAccounts } from "./Dashboard.tsx";

const QUEUES = {
  RANKED_SOLO_5x5: { label: "Solo/Duo", group: "solo" },
  RANKED_FLEX_SR: { label: "Flex", group: "flex" },
} as const;
type QueueType = keyof typeof QUEUES;

export function Ranked() {
  const { filters, search } = useFilters();
  const [queue, setQueue] = useState<QueueType>("RANKED_SOLO_5x5");
  const accounts = useAccounts();
  const ranked = useRanked(toApiQuery(filters));
  const games = useGames(toApiQuery(filters, { queue: QUEUES[queue].group }));
  const { data: statics } = useStatic();
  const byPuuid = new Map((accounts.data ?? []).map((a) => [a.puuid, a]));
  const from = rangeStart(filters.range) ?? 0;

  const withLp = useMemo(() => (games.data ?? []).filter((g) => g.lpDelta !== null), [games.data]);
  const gains = withLp.filter((g) => g.win).map((g) => g.lpDelta!);
  const losses = withLp.filter((g) => !g.win).map((g) => g.lpDelta!);
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const net = withLp.reduce((n, g) => n + g.lpDelta!, 0);

  if (accounts.data && !accounts.data.length) return <NoAccounts />;
  if (ranked.isLoading) return <Spinner />;

  const series = (ranked.data?.accounts ?? [])
    .map((r) => ({ account: byPuuid.get(r.puuid), points: (r.history[queue] ?? []).filter((p) => p.t >= from) }))
    .filter((x): x is { account: AccountDto; points: typeof x.points } => !!x.account && x.points.length > 1)
    .map((x) => ({ puuid: x.account.puuid, name: x.account.gameName, colorSlot: x.account.colorSlot, points: x.points }));

  return (
    <div className="space-y-4">
      <PageTitle
        title="Ranked"
        subtitle="Riot only gives the current rank: the history here starts when this app began tracking each account."
        actions={<Segmented label="Queue" value={queue} onChange={setQueue} options={Object.entries(QUEUES).map(([value, q]) => ({ value: value as QueueType, label: q.label }))} />}
      />

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {(ranked.data?.accounts ?? []).map((r) => {
          const a = byPuuid.get(r.puuid);
          const entry = r.current.find((e) => e.queueType === queue);
          if (!a) return null;
          return (
            <Card key={r.puuid} className="px-4 py-3">
              <div className="flex items-center gap-2 text-sm text-ink-2">
                <AccountDot slot={a.colorSlot} />
                {a.gameName}#{a.tagLine}
              </div>
              {entry ? (
                <>
                  <div className="mt-1 text-2xl font-semibold">
                    {rankLabel(entry.tier, entry.division)} <span className="text-ink-2">· {entry.lp} LP</span>
                  </div>
                  <div className="mt-0.5 text-xs text-ink-2">
                    {entry.wins}W {entry.losses}L · {pct(entry.wins / Math.max(1, entry.wins + entry.losses))} · read {timeAgo(entry.takenAt)}
                  </div>
                </>
              ) : (
                <div className="mt-1 text-sm text-ink-3">Unranked in {QUEUES[queue].label}</div>
              )}
            </Card>
          );
        })}
      </div>

      {series.length ? (
        <LpChart series={series} title={`${QUEUES[queue].label} LP over time`} stale={ranked.isPlaceholderData} />
      ) : (
        <Card>
          <CardHeader title={`${QUEUES[queue].label} LP over time`} />
          <EmptyState title="Not enough snapshots in this range">A point is added after every ranked game; play a couple or widen the date range.</EmptyState>
        </Card>
      )}

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatTile label="Net LP" value={<Delta value={withLp.length ? net : null} />} sub={`${withLp.length} games with a known LP change`} />
        <StatTile label="Average win" value={avg(gains) === null ? "–" : `+${one(avg(gains)!)}`} sub={`${gains.length} wins`} />
        <StatTile label="Average loss" value={avg(losses) === null ? "–" : `−${one(Math.abs(avg(losses)!))}`} sub={`${losses.length} losses`} />
        <StatTile label="Games" value={int(games.data?.length ?? 0)} sub={`${QUEUES[queue].label} in this range`} />
      </div>

      <Card>
        <CardHeader title="LP per game" subtitle="Only games that two snapshots bracket exactly; others stay blank instead of guessing" />
        {!(games.data ?? []).length ? (
          <EmptyState title="No ranked games in this range" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="text-xs text-ink-2">
                <tr>
                  <th className="py-2 pl-4 text-left font-medium">Game</th>
                  <th className="text-left font-medium">Result</th>
                  <th className="text-left font-medium">Account</th>
                  <th className="text-right font-medium">KDA</th>
                  <th className="pr-4 text-right font-medium">LP</th>
                </tr>
              </thead>
              <tbody className="tnum">
                {(games.data ?? []).slice(0, 40).map((g) => (
                  <tr key={`${g.matchId}-${g.puuid}`} className="border-t border-line hover:bg-surface-2">
                    <td className="py-1.5 pl-4">
                      <Link to={{ pathname: `/matches/${g.matchId}`, search }} className="flex items-center gap-2">
                        <ChampionIcon id={g.championId} size={24} />
                        <span className="text-ink">{championName(statics, g.championId)}</span>
                        <span className="text-xs text-ink-3">{dateTime(g.start)}</span>
                      </Link>
                    </td>
                    <td>
                      <Result win={g.win} />
                    </td>
                    <td className="text-ink-2">
                      <span className="inline-flex items-center gap-1.5">
                        <AccountDot slot={byPuuid.get(g.puuid)?.colorSlot} />
                        {byPuuid.get(g.puuid)?.gameName}
                      </span>
                    </td>
                    <td className="text-right text-ink-2">
                      {g.kills}/{g.deaths}/{g.assists}
                    </td>
                    <td className="pr-4 text-right">
                      <Delta value={g.lpDelta} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
