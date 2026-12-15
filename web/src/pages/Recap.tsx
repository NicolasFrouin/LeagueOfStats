import type { Position } from "@los/shared";
import { useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { MonthsChart } from "../charts/recap.tsx";
import { ChampionIcon, ItemIcon } from "../components/icons.tsx";
import { AccountDot, Card, CardHeader, Delta, EmptyState, PageTitle, Select, Spinner, StatTile, WinRate } from "../components/ui.tsx";
import { ladderName, useT } from "../i18n/index.tsx";
import { useAccounts, useGames, useItemGames, useRanked, useStatic, useTeammates } from "../lib/api.ts";
import { championName } from "../lib/ddragon.ts";
import { toApiQuery, useFilters } from "../lib/filters.ts";
import { clock, compact, date, hourOfDay, hours, int, kdaRatio, pct, span, weekdays } from "../lib/format.ts";
import { itemSummary } from "../lib/items.ts";
import { recap, yearEnd, yearsOf, yearStart, type RecordGame } from "../lib/recap.ts";
import { NoAccounts } from "./Dashboard.tsx";

const RECORDS = ["kills", "kda", "damage", "cs", "longest", "fastestWin"] as const;

/** A year in numbers, Spotify Wrapped style. The filter bar still scopes accounts, queue, role and champion; the year replaces the date range. */
export function Recap() {
  const t = useT();
  const { filters, search } = useFilters();
  const accounts = useAccounts();
  const base = toApiQuery(filters, { range: "all" });
  const games = useGames(base);
  const { data: statics } = useStatic();

  const years = useMemo(() => yearsOf(games.data ?? []), [games.data]);
  const [picked, setPicked] = useState<number | null>(null);
  const year = picked ?? years[0] ?? new Date().getFullYear();

  const yearQuery = useMemo(() => {
    const q = new URLSearchParams(base);
    q.set("from", String(yearStart(year)));
    q.set("to", String(yearEnd(year)));
    return q.toString();
  }, [base, year]);
  const ranked = useRanked(base);
  const teammates = useTeammates(yearQuery);
  const itemGames = useItemGames(yearQuery);

  const r = useMemo(() => recap(games.data ?? [], year), [games.data, year]);
  const items = useMemo(() => itemSummary(itemGames.data ?? [], (id) => statics?.items[id]?.kind), [itemGames.data, statics]);
  const byPuuid = new Map((accounts.data ?? []).map((a) => [a.puuid, a]));

  if (accounts.data && !accounts.data.length) return <NoAccounts />;
  if (games.isPending) return <Spinner />;

  const yearPicker = years.length > 0 && (
    <Select aria-label={t.recap.year} value={year} onChange={(e) => setPicked(Number(e.target.value))}>
      {years.map((y) => (
        <option key={y} value={y}>
          {y}
        </option>
      ))}
    </Select>
  );

  if (!r.summary.games) {
    return (
      <div className="space-y-4">
        <PageTitle title={t.recap.title(year)} subtitle={t.recap.subtitle} actions={yearPicker} />
        <Card>
          <EmptyState title={t.recap.empty(year)} />
        </Card>
      </div>
    );
  }

  const s = r.summary;
  const recordValue = (key: (typeof RECORDS)[number], rec: RecordGame) => {
    const g = rec.row;
    if (key === "kda") return kdaRatio(g.kills, g.deaths, g.assists);
    if (key === "longest" || key === "fastestWin") return clock(rec.value);
    return int(rec.value);
  };

  const journeys = (ranked.data?.accounts ?? [])
    .map((a) => {
      const points = (a.history.RANKED_SOLO_5x5 ?? []).filter((p) => p.t >= yearStart(year) && p.t < yearEnd(year));
      return { account: byPuuid.get(a.puuid), first: points[0], last: points.at(-1) };
    })
    .filter((j) => j.account && j.first && j.last);

  const stale = games.isPlaceholderData;

  return (
    <div className="space-y-4">
      <PageTitle title={t.recap.title(year)} subtitle={t.recap.subtitle} actions={yearPicker} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label={t.recap.games} value={int(s.games)} sub={t.recap.daysPlayed(r.days)} />
        <StatTile label={t.recap.time} value={hours(s.seconds)} sub={t.recap.timeSub(span((s.seconds * 1000) / r.days))} />
        <StatTile label={t.common.winRate} value={pct(s.winRate)} sub={t.common.record(s.wins, s.losses)} />
        <StatTile label={t.common.kda} value={kdaRatio(r.totals.kills, r.totals.deaths, r.totals.assists)} sub={`${int(r.totals.kills)} / ${int(r.totals.deaths)} / ${int(r.totals.assists)}`} />
      </div>

      <div className="grid gap-4 xl:grid-cols-[3fr_2fr]">
        <MonthsChart recap={r} stale={stale} />
        <Card className="pb-2">
          <CardHeader title={t.recap.champions} subtitle={t.recap.championsSubtitle} />
          <ul className="divide-y divide-line border-t border-line">
            {r.champions.map((c, i) => (
              <li key={c.championId} className="flex items-center gap-3 px-4 py-2 text-sm">
                <span className="tnum w-4 text-ink-3">{i + 1}</span>
                <ChampionIcon id={c.championId} size={30} />
                <span className="min-w-0 flex-1 truncate text-ink">{championName(statics, c.championId)}</span>
                <span className="tnum text-ink-2">{t.common.games(c.summary.games)}</span>
                <WinRate wins={c.summary.wins} games={c.summary.games} />
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card className="pb-2">
          <CardHeader title={t.recap.records} subtitle={t.recap.recordsSubtitle} />
          <ul className="divide-y divide-line border-t border-line">
            {RECORDS.map((key) => {
              const rec = r.records[key];
              if (!rec) return null;
              const account = byPuuid.get(rec.row.puuid);
              return (
                <li key={key}>
                  <Link to={{ pathname: `/matches/${rec.row.matchId}`, search }} className="flex items-center gap-3 px-4 py-2 text-sm hover:bg-surface-2">
                    <ChampionIcon id={rec.row.championId} size={30} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-ink">{t.recap.record[key]}</span>
                      <span className="flex items-center gap-1.5 text-xs text-ink-2">
                        {account && byPuuid.size > 1 && <AccountDot slot={account.colorSlot} />}
                        {championName(statics, rec.row.championId)} · {date(rec.row.start)} · {rec.row.kills}/{rec.row.deaths}/{rec.row.assists}
                      </span>
                    </span>
                    <span className="tnum text-lg font-semibold text-ink">{recordValue(key, rec)}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </Card>

        <Card className="pb-2">
          <CardHeader title={t.recap.highlights} />
          <dl className="grid grid-cols-1 divide-y divide-line border-t border-line sm:grid-cols-2 sm:divide-y-0">
            <Fact label={t.recap.winStreak} value={t.common.games(r.streaks.longestWin)} />
            <Fact label={t.recap.lossStreak} value={t.common.games(r.streaks.longestLoss)} />
            <Fact label={t.recap.pentas} value={int(r.multikills.penta)} />
            <Fact label={t.recap.quadras} value={int(r.multikills.quadra)} />
            <Fact label={t.recap.firstBloods} value={int(r.totals.firstBloods)} />
            <Fact label={t.recap.soloKills} value={int(r.totals.soloKills)} />
            <Fact label={t.recap.timeDead} value={span(r.totals.timeDead * 1000)} />
            <Fact label={t.recap.gold} value={compact(r.totals.gold)} />
            <Fact label={t.recap.wards} value={int(r.totals.wards)} />
            {r.role && <Fact label={t.recap.mainRole} value={t.positions[r.role.position as Position] ?? r.role.position} sub={t.recap.roleShare(pct(r.role.share))} />}
            {r.hour !== null && <Fact label={t.recap.hour} value={hourOfDay(r.hour)} />}
            {r.weekday !== null && <Fact label={t.recap.weekday} value={weekdays()[r.weekday]} />}
            <Fact label={t.recap.night} value={pct(r.night)} sub={t.recap.nightSub(hourOfDay(23), hourOfDay(6))} />
          </dl>
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="pb-2">
          <CardHeader title={t.recap.rank} subtitle={t.recap.rankSubtitle} />
          {!journeys.length ? (
            <p className="border-t border-line px-4 py-3 text-sm text-ink-3">{t.recap.noRank}</p>
          ) : (
            <ul className="divide-y divide-line border-t border-line">
              {journeys.map(({ account, first, last }) => (
                <li key={account!.puuid} className="px-4 py-2 text-sm">
                  <div className="flex items-center gap-2 text-xs text-ink-2">
                    <AccountDot slot={account!.colorSlot} />
                    {account!.gameName}#{account!.tagLine}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2 text-ink">
                    <span className="text-ink-2">{ladderName(t, first!.value)}</span>
                    <span aria-hidden>→</span>
                    <span className="font-semibold">{ladderName(t, last!.value)}</span>
                    <Delta value={last!.value - first!.value} suffix={` ${t.common.lp}`} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="pb-2">
          <CardHeader title={t.recap.duos} subtitle={t.recap.duosSubtitle} />
          {!teammates.data?.duos.length ? (
            <p className="border-t border-line px-4 py-3 text-sm text-ink-3">{teammates.isPending ? "…" : t.recap.noDuo}</p>
          ) : (
            <ul className="divide-y divide-line border-t border-line">
              {teammates.data.duos.slice(0, 3).map((d) => (
                <li key={d.puuid} className="flex items-center gap-3 px-4 py-2 text-sm">
                  <span className="min-w-0 flex-1 truncate">
                    <span className="text-ink">{d.gameName}</span>
                    <span className="text-ink-3">#{d.tagLine}</span>
                  </span>
                  <span className="tnum text-ink-2">{t.common.games(d.games)}</span>
                  <WinRate wins={d.wins} games={d.games} />
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="pb-2">
          <CardHeader title={t.recap.items} subtitle={t.recap.itemsSubtitle} />
          {!items.built.length ? (
            <p className="border-t border-line px-4 py-3 text-sm text-ink-3">{itemGames.isPending ? "…" : t.recap.noItems}</p>
          ) : (
            <ul className="divide-y divide-line border-t border-line">
              {items.built.slice(0, 3).map((i) => (
                <li key={i.itemId} className="flex items-center gap-3 px-4 py-2 text-sm">
                  <ItemIcon id={i.itemId} size={26} />
                  <span className="min-w-0 flex-1 truncate text-ink">{statics?.items[i.itemId]?.name ?? t.icons.item(i.itemId)}</span>
                  <span className="tnum text-ink-2">{t.common.games(i.games)}</span>
                  <WinRate wins={i.wins} games={i.games} />
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

function Fact({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 px-4 py-2 text-sm">
      <dt className="min-w-0 text-ink-2">
        {label}
        {sub && <span className="block text-xs text-ink-3">{sub}</span>}
      </dt>
      <dd className="tnum shrink-0 font-semibold whitespace-nowrap text-ink">{value}</dd>
    </div>
  );
}
