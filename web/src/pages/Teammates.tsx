import clsx from "clsx";
import { useState } from "react";
import { ChampionLabel } from "../components/icons.tsx";
import { ListSkeleton, PageLoading } from "../components/Skeleton.tsx";
import { Badge, Card, CardHeader, EmptyState, PageTitle, Segmented, WinRate } from "../components/ui.tsx";
import { useT } from "../i18n/index.tsx";
import { useAccounts, useTeammates } from "../lib/api.ts";
import { useFilters } from "../lib/filters.ts";
import { timeAgo } from "../lib/format.ts";
import { NoAccounts } from "./Dashboard.tsx";

export function Teammates() {
  const t = useT();
  const { apiQuery } = useFilters();
  const accounts = useAccounts();
  const data = useTeammates(apiQuery);
  const [side, setSide] = useState<"enemy" | "ally">("enemy");
  const [order, setOrder] = useState<"games" | "best" | "worst">("games");

  if (accounts.data && !accounts.data.length) return <NoAccounts />;
  if (!data.data) {
    return (
      <PageLoading title={t.teammates.title} subtitle={t.teammates.subtitle}>
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <ListSkeleton rows={18} />
          <ListSkeleton rows={18} />
        </div>
      </PageLoading>
    );
  }

  const champions = [...(side === "enemy" ? data.data.enemyChampions : data.data.allyChampions)]
    .filter((c) => order === "games" || c.games >= 5)
    .sort((a, b) => (order === "games" ? b.games - a.games : order === "best" ? b.wins / b.games - a.wins / a.games : a.wins / a.games - b.wins / b.games))
    .slice(0, 40);

  return (
    <div className="space-y-4">
      <PageTitle title={t.teammates.title} subtitle={t.teammates.subtitle} />
      <div className="fade-stale grid grid-cols-1 gap-4 xl:grid-cols-2" data-stale={data.isPlaceholderData}>
        <Card>
          <CardHeader title={t.teammates.playedWith} subtitle={t.teammates.playedWithSubtitle} />
          {!data.data.duos.length ? (
            <EmptyState title={t.teammates.noRepeat} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-xs text-ink-2">
                  <tr>
                    <th className="py-2 pl-4 text-left font-medium">{t.common.player}</th>
                    <th className="text-right font-medium">{t.common.gamesTitle}</th>
                    <th className="text-right font-medium">{t.teammates.togetherWinRate}</th>
                    <th className="pr-4 text-right font-medium">{t.teammates.last}</th>
                  </tr>
                </thead>
                <tbody className="tnum">
                  {data.data.duos.map((d) => (
                    <tr key={d.puuid} className="border-t border-line">
                      <td className="py-1.5 pl-4">
                        <span className="text-ink">{d.gameName}</span>
                        <span className="text-ink-3">#{d.tagLine}</span>
                        {d.tracked && <Badge className="ml-2">{t.teammates.tracked}</Badge>}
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
            </div>
          )}
        </Card>

        <Card>
          <CardHeader
            title={t.teammates.meet}
            subtitle={order === "games" ? t.teammates.meetSubtitleMost : t.teammates.meetSubtitleMin}
            actions={
              <div className="flex items-center gap-1 max-sm:flex-col max-sm:items-end">
                <Segmented
                  label={t.teammates.side}
                  value={side}
                  onChange={setSide}
                  options={[
                    { value: "enemy", label: t.teammates.against },
                    { value: "ally", label: t.teammates.with },
                  ]}
                />
                <Segmented
                  label={t.teammates.order}
                  value={order}
                  onChange={setOrder}
                  options={[
                    { value: "games", label: t.teammates.most },
                    { value: "best", label: t.teammates.best },
                    { value: "worst", label: t.teammates.worst },
                  ]}
                />
              </div>
            }
          />
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-xs text-ink-2">
                <tr>
                  <th className="py-2 pl-4 text-left font-medium">{t.common.champion}</th>
                  <th className="text-right font-medium">{t.common.gamesTitle}</th>
                  <th className="pr-4 text-right font-medium">{t.teammates.yourWinRate}</th>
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
          </div>
        </Card>
      </div>
    </div>
  );
}
