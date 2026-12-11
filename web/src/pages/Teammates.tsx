import clsx from "clsx";
import { useState } from "react";
import { ChampionLabel } from "../components/icons.tsx";
import { Badge, Card, CardHeader, EmptyState, PageTitle, Segmented, Spinner, WinRate } from "../components/ui.tsx";
import { useAccounts, useTeammates } from "../lib/api.ts";
import { useFilters } from "../lib/filters.ts";
import { timeAgo } from "../lib/format.ts";
import { NoAccounts } from "./Dashboard.tsx";

export function Teammates() {
  const { apiQuery } = useFilters();
  const accounts = useAccounts();
  const data = useTeammates(apiQuery);
  const [side, setSide] = useState<"enemy" | "ally">("enemy");
  const [order, setOrder] = useState<"games" | "best" | "worst">("games");

  if (accounts.data && !accounts.data.length) return <NoAccounts />;
  if (data.isLoading || !data.data) return <Spinner />;

  const champions = [...(side === "enemy" ? data.data.enemyChampions : data.data.allyChampions)]
    .filter((c) => order === "games" || c.games >= 5)
    .sort((a, b) => (order === "games" ? b.games - a.games : order === "best" ? b.wins / b.games - a.wins / a.games : a.wins / a.games - b.wins / b.games))
    .slice(0, 40);

  return (
    <div className="space-y-4">
      <PageTitle title="Teammates" subtitle="Who you play with, and which champions you meet" />
      <div className="fade-stale grid gap-4 xl:grid-cols-2" data-stale={data.isPlaceholderData}>
        <Card>
          <CardHeader title="Played with" subtitle="Players on your team in at least 2 games" />
          {!data.data.duos.length ? (
            <EmptyState title="No repeat teammates in this slice" />
          ) : (
            <table className="w-full text-sm">
              <thead className="text-xs text-ink-2">
                <tr>
                  <th className="py-2 pl-4 text-left font-medium">Player</th>
                  <th className="text-right font-medium">Games</th>
                  <th className="text-right font-medium">Win rate together</th>
                  <th className="pr-4 text-right font-medium">Last</th>
                </tr>
              </thead>
              <tbody className="tnum">
                {data.data.duos.map((d) => (
                  <tr key={d.puuid} className="border-t border-line">
                    <td className="py-1.5 pl-4">
                      <span className="text-ink">{d.gameName}</span>
                      <span className="text-ink-3">#{d.tagLine}</span>
                      {d.tracked && <Badge className="ml-2">tracked</Badge>}
                    </td>
                    <td className="text-right text-ink">{d.games}</td>
                    <td>
                      <div className="flex justify-end">
                        <WinRate wins={d.wins} games={d.games} />
                      </div>
                    </td>
                    <td className="pr-4 text-right text-ink-3">{timeAgo(d.lastPlayed)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>

        <Card>
          <CardHeader
            title="Champions you meet"
            subtitle={order === "games" ? "Your win rate in games with them" : "At least 5 games"}
            actions={
              <>
                <Segmented
                  label="Side"
                  value={side}
                  onChange={setSide}
                  options={[
                    { value: "enemy", label: "Against" },
                    { value: "ally", label: "With" },
                  ]}
                />
                <Segmented
                  label="Order"
                  value={order}
                  onChange={setOrder}
                  options={[
                    { value: "games", label: "Most" },
                    { value: "best", label: "Best" },
                    { value: "worst", label: "Worst" },
                  ]}
                />
              </>
            }
          />
          <table className="w-full text-sm">
            <thead className="text-xs text-ink-2">
              <tr>
                <th className="py-2 pl-4 text-left font-medium">Champion</th>
                <th className="text-right font-medium">Games</th>
                <th className="pr-4 text-right font-medium">Your win rate</th>
              </tr>
            </thead>
            <tbody className="tnum">
              {champions.map((c) => (
                <tr key={c.championId} className={clsx("border-t border-line")}>
                  <td className="py-1.5 pl-4">
                    <ChampionLabel id={c.championId} size={22} />
                  </td>
                  <td className="text-right text-ink">{c.games}</td>
                  <td className="pr-4">
                    <div className="flex justify-end">
                      <WinRate wins={c.wins} games={c.games} />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>
    </div>
  );
}
