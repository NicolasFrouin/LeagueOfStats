import clsx from "clsx";
import { ArrowDown, ArrowUp, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { ChampionLabel } from "../components/icons.tsx";
import { Card, Delta, EmptyState, PageTitle, Spinner, WinRate } from "../components/ui.tsx";
import { useAccounts, useGames, useMastery, useStatic } from "../lib/api.ts";
import { championName } from "../lib/ddragon.ts";
import { useFilters } from "../lib/filters.ts";
import { compact, int, kdaRatio, one, pct, timeAgo } from "../lib/format.ts";
import { groupSummaries, type Summary } from "../lib/stats.ts";
import { NoAccounts } from "./Dashboard.tsx";

type SortKey = "games" | "winRate" | "kda" | "csPerMin" | "damagePerMin" | "goldPerMin" | "kp" | "visionPerMin" | "goldDiff10" | "mastery" | "lastPlayed";

const COLUMNS: { key: SortKey; label: string; title?: string }[] = [
  { key: "games", label: "Games" },
  { key: "winRate", label: "Win rate" },
  { key: "kda", label: "KDA" },
  { key: "csPerMin", label: "CS/m" },
  { key: "damagePerMin", label: "Dmg/m", title: "Damage to champions per minute" },
  { key: "goldPerMin", label: "Gold/m" },
  { key: "kp", label: "KP", title: "Kill participation" },
  { key: "visionPerMin", label: "Vis/m", title: "Vision score per minute" },
  { key: "goldDiff10", label: "GD@10", title: "Gold difference with the lane opponent at 10 minutes" },
  { key: "mastery", label: "Mastery" },
  { key: "lastPlayed", label: "Last played" },
];

export function Champions() {
  const { apiQuery, search, filters } = useFilters();
  const accounts = useAccounts();
  const games = useGames(apiQuery);
  const mastery = useMastery(apiQuery);
  const { data: statics } = useStatic();
  const navigate = useNavigate();
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: "games", desc: true });
  const [query, setQuery] = useState("");

  const rows = useMemo(() => {
    const points = new Map<number, number>();
    for (const m of mastery.data ?? []) points.set(m.championId, (points.get(m.championId) ?? 0) + m.points);
    const list = groupSummaries(games.data ?? [], (r) => r.championId).map((g) => ({ id: g.key, s: g.summary, mastery: points.get(g.key) ?? 0 }));
    const value = (r: (typeof list)[number]) => (sort.key === "mastery" ? r.mastery : (r.s[sort.key as keyof Summary] as number | null) ?? -Infinity);
    return list
      .filter((r) => championName(statics, r.id).toLowerCase().includes(query.toLowerCase()))
      .sort((a, b) => (sort.desc ? value(b) - value(a) : value(a) - value(b)));
  }, [games.data, mastery.data, statics, sort, query]);

  if (accounts.data && !accounts.data.length) return <NoAccounts />;
  if (games.isLoading) return <Spinner />;

  return (
    <div>
      <PageTitle
        title="Champions"
        subtitle={`${rows.length} champions played${filters.champion ? "" : ""}`}
        actions={
          <label className="flex h-8 items-center gap-2 rounded-lg border border-line bg-surface px-2.5 text-sm">
            <Search size={14} className="text-ink-3" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search a champion" className="w-40 bg-transparent outline-none placeholder:text-ink-3" />
          </label>
        }
      />
      <Card className="overflow-hidden">
        {!rows.length ? (
          <EmptyState title="No champions in this slice" />
        ) : (
          <div className="fade-stale overflow-x-auto" data-stale={games.isPlaceholderData}>
            <table className="w-full min-w-[980px] text-sm">
              <thead className="text-xs text-ink-2">
                <tr className="border-b border-line">
                  <th className="py-2.5 pl-4 text-left font-medium">Champion</th>
                  {COLUMNS.map((c) => (
                    <th key={c.key} className="px-2 text-right font-medium" title={c.title}>
                      <button
                        onClick={() => setSort((s) => ({ key: c.key, desc: s.key === c.key ? !s.desc : true }))}
                        className={clsx("inline-flex items-center gap-0.5 hover:text-ink", sort.key === c.key && "text-ink")}
                      >
                        {c.label}
                        {sort.key === c.key && (sort.desc ? <ArrowDown size={12} /> : <ArrowUp size={12} />)}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="tnum">
                {rows.map(({ id, s, mastery: points }) => (
                  <tr key={id} onClick={() => navigate({ pathname: `/champions/${id}`, search })} className="cursor-pointer border-t border-line hover:bg-surface-2">
                    <td className="py-1.5 pl-4">
                      <ChampionLabel id={id} size={28} />
                    </td>
                    <td className="px-2 text-right text-ink">
                      {int(s.games)}
                      <div className="text-[11px] text-ink-3">
                        {s.wins}W {s.losses}L
                      </div>
                    </td>
                    <td className="px-2">
                      <div className="flex justify-end">
                        <WinRate wins={s.wins} games={s.games} />
                      </div>
                    </td>
                    <td className="px-2 text-right text-ink">
                      {kdaRatio(s.kills * s.games, s.deaths * s.games, s.assists * s.games)}
                      <div className="text-[11px] text-ink-3">
                        {one(s.kills)}/{one(s.deaths)}/{one(s.assists)}
                      </div>
                    </td>
                    <td className="px-2 text-right text-ink-2">{one(s.csPerMin)}</td>
                    <td className="px-2 text-right text-ink-2">{int(s.damagePerMin)}</td>
                    <td className="px-2 text-right text-ink-2">{int(s.goldPerMin)}</td>
                    <td className="px-2 text-right text-ink-2">{pct(s.kp)}</td>
                    <td className="px-2 text-right text-ink-2">{one(s.visionPerMin)}</td>
                    <td className="px-2 text-right">
                      <Delta value={s.goldDiff10} />
                    </td>
                    <td className="px-2 text-right text-ink-2">{points ? compact(points) : "–"}</td>
                    <td className="px-2 pr-4 text-right text-ink-3">{timeAgo(s.lastPlayed)}</td>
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
