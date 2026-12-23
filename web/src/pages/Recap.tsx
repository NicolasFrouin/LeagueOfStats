import type { Position } from "@los/shared";
import { useMemo, useState } from "react";
import { Link } from "react-router";
import { PingsCard, VisionCard } from "../charts/game.tsx";
import { LegendItem } from "../charts/kit.tsx";
import { MonthsChart } from "../charts/recap.tsx";
import { Fact, Tile } from "../components/facts.tsx";
import { GAME_ICONS, GameIcon, rankCrest, type GameIconName } from "../components/gameIcons.tsx";
import { ChampionIcon, ItemIcon } from "../components/icons.tsx";
import { ChartSkeleton, ListSkeleton, Loading, PageLoading, RowsSkeleton, TilesSkeleton } from "../components/Skeleton.tsx";
import { AccountDot, Card, CardHeader, Delta, EmptyState, PageTitle, Select, StatTile, WinRate } from "../components/ui.tsx";
import { ladderName, useT } from "../i18n/index.tsx";
import { useAccounts, useChampionSpells, useGames, useItemGames, useRanked, useRecapGames, useStatic, useTeammates } from "../lib/api.ts";
import { abilityIcon, championName } from "../lib/ddragon.ts";
import { matchLink, toApiQuery, useFilters } from "../lib/filters.ts";
import { clock, compact, date, hourOfDay, hours, int, kdaRatio, pct, span, weekdays } from "../lib/format.ts";
import { itemSummary } from "../lib/items.ts";
import { recap, recapExtras, yearEnd, yearsOf, yearStart, type RecapExtras, type RecordGame } from "../lib/recap.ts";
import { NoAccounts } from "./Dashboard.tsx";

const RECORDS = ["kills", "kda", "damage", "cs", "vision", "longest", "fastestWin", "timeDead"] as const;
const KEYS = ["Q", "W", "E", "R"];

/** A year in numbers, Spotify Wrapped style. The filter bar still scopes accounts, queue, role and champion; the year replaces the date range. */
export function Recap() {
  const t = useT();
  const { filters, search } = useFilters();
  const accounts = useAccounts();
  const base = toApiQuery(filters, { range: "all", zoom: null });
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
  const recapGames = useRecapGames(yearQuery);

  const r = useMemo(() => recap(games.data ?? [], year), [games.data, year]);
  const items = useMemo(() => itemSummary(itemGames.data ?? [], (id) => statics?.items[id]?.kind), [itemGames.data, statics]);
  const x = useMemo(() => recapExtras(recapGames.data ?? []), [recapGames.data]);
  const byPuuid = new Map((accounts.data ?? []).map((a) => [a.puuid, a]));

  if (accounts.data && !accounts.data.length) return <NoAccounts />;
  // The recap's own games come from another request than its totals: shown before it, half of the cards would say zero.
  if (!games.data || !recapGames.data) {
    return (
      <PageLoading title={t.recap.title(year)} subtitle={t.recap.subtitle}>
        <TilesSkeleton count={4} className="grid-cols-2 lg:grid-cols-4" />
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[3fr_2fr]">
          <ChartSkeleton height={305} />
          <ListSkeleton rows={6} />
        </div>
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <ListSkeleton rows={11} />
          <ListSkeleton rows={11} />
        </div>
      </PageLoading>
    );
  }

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
    if (key === "longest" || key === "fastestWin" || key === "timeDead") return clock(rec.value);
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
                  <Link to={matchLink(rec.row.matchId, rec.row.puuid, search)} className="flex items-center gap-3 px-4 py-2 text-sm hover:bg-surface-2">
                    <ChampionIcon id={rec.row.championId} size={30} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-ink">{t.recap.record[key]}</span>
                      <span className="flex items-center gap-1.5 text-xs text-ink-2">
                        {account && byPuuid.size > 1 && <AccountDot color={account.color} />}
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
            <Fact label={t.recap.firstBloods} value={int(r.totals.firstBloods)} />
            <Fact label={t.recap.soloKills} value={int(r.totals.soloKills)} />
            <Fact label={t.recap.timeDead} value={span(r.totals.timeDead * 1000)} />
            <Fact label={t.recap.gameLength} value={clock(s.seconds / s.games)} />
            {r.role && <Fact label={t.recap.mainRole} value={t.positions[r.role.position as Position] ?? r.role.position} sub={t.recap.roleShare(pct(r.role.share))} />}
            {r.hour !== null && <Fact label={t.recap.hour} value={hourOfDay(r.hour)} />}
            {r.weekday !== null && <Fact label={t.recap.weekday} value={weekdays()[r.weekday]} />}
            <Fact label={t.recap.night} value={pct(r.night)} sub={t.recap.nightSub(hourOfDay(23), hourOfDay(6))} />
          </dl>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <PingsCard x={x} stale={recapGames.isPlaceholderData} />
        <VisionCard v={x.vision} mode="total" stale={recapGames.isPlaceholderData} />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <AbilitiesCard x={x} />
        <FightsCard x={x} />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <ObjectivesCard x={x} />
        <Card className="pb-2">
          <CardHeader title={t.recap.more} />
          <dl className="divide-y divide-line border-t border-line">
            <Fact
              label={t.recap.championsPlayed}
              value={int(r.championCount)}
              sub={statics && t.recap.championsShare(pct(r.championCount / Math.max(1, Object.keys(statics.champions).length)))}
            />
            {x.levels !== null && <Fact label={t.recap.levels} value={int(x.levels)} />}
            <Fact label={t.recap.gold} value={compact(r.totals.gold)} sub={x.gold.earned > 0 && t.recap.goldSpent(pct(x.gold.spent / x.gold.earned))} />
            {teammates.data && (
              <>
                <Fact label={t.recap.peopleMet} value={int(teammates.data.people.met)} sub={t.recap.peopleSub(teammates.data.people.allies, teammates.data.people.enemies)} />
                <Fact label={t.recap.bothSides} value={int(teammates.data.people.both)} />
              </>
            )}
            {x.aram.games > 0 && (
              <>
                <Fact label={t.recap.snowballs} value={int(x.aram.snowballsHit)} />
                <Fact label={t.recap.poros} value={int(x.aram.poros)} />
              </>
            )}
          </dl>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="pb-2">
          <CardHeader title={t.recap.rank} subtitle={t.recap.rankSubtitle} />
          {!ranked.data ? (
            <Loading className="">
              <RowsSkeleton rows={3} />
            </Loading>
          ) : !journeys.length ? (
            <p className="border-t border-line px-4 py-3 text-sm text-ink-3">{t.recap.noRank}</p>
          ) : (
            <ul className="divide-y divide-line border-t border-line">
              {journeys.map(({ account, first, last }) => (
                <li key={account!.puuid} className="px-4 py-2 text-sm">
                  <div className="flex items-center gap-2 text-xs text-ink-2">
                    <AccountDot color={account!.color} />
                    {account!.gameName}#{account!.tagLine}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2 text-ink">
                    <GameIcon src={rankCrest(first!.tier)} size={18} className="self-center" />
                    <span className="text-ink-2">{ladderName(t, first!.value)}</span>
                    <span aria-hidden>→</span>
                    <GameIcon src={rankCrest(last!.tier)} size={18} className="self-center" />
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
          {!teammates.data ? (
            <Loading className="">
              <RowsSkeleton rows={3} />
            </Loading>
          ) : !teammates.data.duos.length ? (
            <p className="border-t border-line px-4 py-3 text-sm text-ink-3">{t.recap.noDuo}</p>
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
          {!itemGames.data ? (
            <Loading className="">
              <RowsSkeleton rows={3} />
            </Loading>
          ) : !items.built.length ? (
            <p className="border-t border-line px-4 py-3 text-sm text-ink-3">{t.recap.noItems}</p>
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

function AbilitiesCard({ x }: { x: RecapExtras }) {
  const t = useT();
  return (
    <Card className="pb-2">
      <CardHeader title={t.recap.abilities} subtitle={t.recap.abilitiesSubtitle} />
      <dl className="grid grid-cols-1 divide-y divide-line border-t border-line sm:grid-cols-2 sm:divide-y-0">
        <Fact label={t.recap.casts} value={int(x.casts.abilities)} />
        <Fact label={t.recap.summonerCasts} value={int(x.casts.summoners)} />
        <Fact label={t.recap.skillshotsHit} value={int(x.casts.skillshotsHit)} />
        <Fact label={t.recap.skillshotsDodged} value={int(x.casts.skillshotsDodged)} />
      </dl>
      {x.topAbilities.length > 0 && (
        <>
          <h3 className="border-t border-line px-4 pt-3 pb-1 text-xs font-medium text-ink-2">{t.recap.topAbilities}</h3>
          <ul>
            {x.topAbilities.map((a) => (
              <AbilityRow key={`${a.championId}:${a.slot}`} {...a} />
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}

/** The ability's own icon and name, with its champion and key; the champion's name stands in until Data Dragon answers. */
function AbilityRow({ championId, slot, count }: { championId: number; slot: number; count: number }) {
  const { data: statics } = useStatic();
  const spells = useChampionSpells(championId).data;
  const spell = spells?.spells[slot];
  const champion = championName(statics, championId);
  return (
    <li className="flex items-center gap-3 px-4 py-1.5 text-sm">
      <span className="relative shrink-0">
        {spell ? (
          <img src={abilityIcon(spells.version, spell.image)} alt="" width={30} height={30} loading="lazy" className="size-[30px] rounded-md bg-surface-3" />
        ) : (
          <ChampionIcon id={championId} size={30} />
        )}
        {spell && (
          <span className="absolute -right-1.5 -bottom-1.5 rounded-full ring-2 ring-surface">
            <ChampionIcon id={championId} size={16} className="rounded-full" />
          </span>
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-ink">{spell?.name ?? champion}</span>
        {spell && <span className="block truncate text-xs text-ink-2">{champion}</span>}
      </span>
      <kbd className="rounded border border-line bg-surface-2 px-1.5 font-mono text-xs text-ink">{KEYS[slot]}</kbd>
      <span className="tnum w-16 text-right font-semibold text-ink">{int(count)}</span>
    </li>
  );
}

function FightsCard({ x }: { x: RecapExtras }) {
  const t = useT();
  // Magic keeps the first color, physical the second (the game's own blue and orange), true the third, as on the match page.
  const types = [
    { label: t.damage.physical, color: "var(--s2)", value: x.damageByType[0] },
    { label: t.damage.magic, color: "var(--s1)", value: x.damageByType[1] },
    { label: t.damage.true, color: "var(--s3)", value: x.damageByType[2] },
  ];
  const total = types.reduce((s, d) => s + d.value, 0);
  const multis = [t.recap.doubles, t.recap.triples, t.recap.quadras, t.recap.pentas];
  return (
    <Card className="pb-2">
      <CardHeader title={t.recap.fights} />
      <dl className="grid grid-cols-2 gap-px border-t border-line bg-line">
        {multis.map((label, i) => (
          <div key={label} className="bg-surface px-4 py-2">
            <dt className="text-xs text-ink-2">{label}</dt>
            <dd className="tnum text-lg font-semibold text-ink">{int(x.multikills[i])}</dd>
          </div>
        ))}
      </dl>
      <dl className="divide-y divide-line border-y border-line">
        <Fact label={t.recap.killingSprees} value={int(x.killingSprees)} />
        <Fact label={t.recap.earlyTakedowns} value={int(x.earlyTakedowns)} />
      </dl>
      {total > 0 && (
        <div className="px-4 pt-3 pb-2">
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="text-ink-2">{t.recap.damageByType}</span>
            <span className="tnum font-semibold text-ink">{compact(total)}</span>
          </div>
          <div className="mt-2 flex h-2.5 gap-px overflow-hidden rounded-full" role="img" aria-label={types.map((d) => `${d.label} ${pct(d.value / total)}`).join(", ")}>
            {types.map((d) => d.value > 0 && <span key={d.label} style={{ width: `${(d.value / total) * 100}%`, background: d.color }} />)}
          </div>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2">
            {types.map((d) => (
              <LegendItem key={d.label} color={d.color} label={`${d.label} ${pct(d.value / total)}`} />
            ))}
          </div>
        </div>
      )}
    </Card>
  );
}

function ObjectivesCard({ x }: { x: RecapExtras }) {
  const t = useT();
  const side = (s: { games: number; wins: number }) => (s.games ? pct(s.wins / s.games) : "–");
  return (
    <Card className="pb-2">
      <CardHeader title={t.recap.objectives} subtitle={t.recap.objectivesSubtitle} />
      <dl className="grid grid-cols-2 gap-px border-t border-line bg-line sm:grid-cols-3">
        {(
          [
            ["dragon", t.recap.dragons, x.team.dragon],
            ["voidgrub", t.recap.voidgrubs, x.team.horde],
            ["herald", t.recap.heralds, x.team.riftHerald],
            ["baron", t.recap.barons, x.team.baron],
            ["atakhan", t.recap.atakhan, x.team.atakhan],
            ["tower", t.recap.towers, x.team.tower],
          ] as [GameIconName, string, number][]
        ).map(([icon, label, value]) => (
          <Tile key={icon} icon={<GameIcon src={GAME_ICONS[icon]} size={34} className="-mx-1" />} label={label} value={int(value)} />
        ))}
      </dl>
      <dl className="divide-y divide-line border-t border-line">
        <Fact label={t.recap.scuttles} value={int(x.scuttles)} icon={<GameIcon src={GAME_ICONS.scuttle} size={22} className="rounded-full" />} />
        <Fact label={t.recap.blueSide} value={side(x.sides.blue)} sub={t.recap.sideGames(x.sides.blue.games)} />
        <Fact label={t.recap.redSide} value={side(x.sides.red)} sub={t.recap.sideGames(x.sides.red.games)} />
        <Fact label={t.recap.surrendered} value={int(x.surrenders.ours)} sub={x.surrenders.ours > 0 && t.recap.surrenderedEarly(x.surrenders.oursEarly)} />
        <Fact label={t.recap.enemySurrendered} value={int(x.surrenders.theirs)} />
      </dl>
    </Card>
  );
}
