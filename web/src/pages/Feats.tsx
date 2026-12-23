import { FEAT_GROUPS, RECORD_FEATS, TIME_FEATS, type AccountDto, type Feat, type FeatGroup, type FeatsDto, type FeatSums, type FeatTotal } from "@los/shared";
import clsx from "clsx";
import { useState, type ReactNode } from "react";
import { BarList } from "../charts/BarList.tsx";
import { ChartCard } from "../charts/kit.tsx";
import { FeatName, featValue } from "../components/FeatName.tsx";
import { average, BestGame, DeathDamageCard, featAverage, FeatsCard, KillDamageCard } from "../components/Feats.tsx";
import { ChampionLabel } from "../components/icons.tsx";
import { ListSkeleton, PageLoading } from "../components/Skeleton.tsx";
import { AccountDot, Card, CardHeader, EmptyState, PageTitle, Segmented } from "../components/ui.tsx";
import { useT } from "../i18n/index.tsx";
import { useAccounts, useFeats, useStatic } from "../lib/api.ts";
import { championName } from "../lib/ddragon.ts";
import { useFilters } from "../lib/filters.ts";
import { compact, int, two } from "../lib/format.ts";
import { NoAccounts } from "./Dashboard.tsx";

/** Every champion's feats together: the accounts side by side, who kills you, and with what. */
export function Feats() {
  const t = useT();
  const { apiQuery, search } = useFilters();
  const accounts = useAccounts();
  const { data, isPlaceholderData: stale } = useFeats(apiQuery);

  if (accounts.data && !accounts.data.length) return <NoAccounts />;
  if (!data || !accounts.data) {
    return (
      <PageLoading title={t.feats.title} subtitle={t.feats.pageSubtitle}>
        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <ListSkeleton rows={24} />
          <div className="space-y-4">
            <ListSkeleton rows={11} />
            <ListSkeleton rows={11} />
          </div>
        </div>
      </PageLoading>
    );
  }
  // In the sidebar's order.
  const columns = accounts.data.flatMap((account) => {
    const sums = data.accounts.find((a) => a.puuid === account.puuid);
    return sums ? [{ account, sums }] : [];
  });

  return (
    <div className="space-y-4">
      <PageTitle title={t.feats.title} subtitle={t.feats.pageSubtitle} />
      {!data.games ? (
        <Card>
          <EmptyState title={t.feats.noGames} />
        </Card>
      ) : (
        <div className="fade-stale grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]" data-stale={stale}>
          {columns.length > 1 ? <Comparison columns={columns} search={search} /> : <FeatsCard data={data} search={search} subtitle={t.feats.allSubtitle} />}
          <div className="min-w-0 space-y-4">
            <Nemeses nemeses={data.nemeses} />
            <DeathDamageCard deaths={data.deaths} first="types" />
            <KillDamageCard championId={0} data={data} />
          </div>
        </div>
      )}
    </div>
  );
}

type Metric = "average" | "total" | "best";

/** A row per feat, a column per account; the account ahead is in bold. */
function Comparison({ columns, search }: { columns: { account: AccountDto; sums: FeatSums }[]; search: string }) {
  const t = useT();
  const [metric, setMetric] = useState<Metric>("average");
  const multikills = [t.recap.doubles, t.recap.triples, t.recap.quadras, t.recap.pentas];
  const groups = (Object.entries(FEAT_GROUPS) as [FeatGroup, readonly Feat[]][])
    .map(([group, feats]) => ({ group, feats: feats.filter((feat) => columns.some((c) => c.sums.feats[feat]?.best)) }))
    .filter((g) => g.feats.length);
  return (
    <Card className="pb-3">
      <CardHeader
        title={t.feats.compareTitle}
        subtitle={t.feats.compareSubtitle}
        actions={
          <Segmented
            label={t.feats.metric}
            value={metric}
            onChange={setMetric}
            options={[
              { value: "average", label: t.feats.average },
              { value: "total", label: t.feats.total },
              { value: "best", label: t.feats.best },
            ]}
          />
        }
      />
      <div className="overflow-x-auto">
        <table className="tnum w-full text-sm">
          <thead>
            <tr className="align-bottom">
              <th scope="col" className="sticky left-0 z-10 bg-surface pl-4">
                <span className="sr-only">{t.feats.feat}</span>
              </th>
              {columns.map(({ account, sums }) => (
                <th key={account.puuid} scope="col" className="min-w-24 px-2 pb-1 text-right font-medium sm:min-w-28 sm:px-3">
                  <span className="inline-flex max-w-40 items-center gap-1.5 text-ink">
                    <AccountDot color={account.color} />
                    <span className="truncate" title={`${account.gameName}#${account.tagLine}`}>
                      {account.gameName}
                    </span>
                  </span>
                  <div className="text-xs font-normal text-ink-3">{t.feats.games(sums.games)}</div>
                </th>
              ))}
            </tr>
          </thead>
          <Rows title={t.multikills.title} columns={columns.length}>
            {multikills.map((label, i) => (
              <Row key={label} label={label} sums={columns.map((c) => c.sums.multikills[i])} metric={metric} average={(s) => average(s.total / s.games)} value={int} search={search} />
            ))}
          </Rows>
          {groups.map(({ group, feats }) => (
            <Rows key={group} title={t.feats.groups[group]} columns={columns.length}>
              {feats.map((feat) => (
                <Row
                  key={feat}
                  label={<FeatName feat={feat} />}
                  sums={columns.map((c) => c.sums.feats[feat])}
                  metric={metric}
                  average={(s) => featAverage(feat, s)}
                  value={(n) => featValue(feat, n)}
                  record={RECORD_FEATS.includes(feat)}
                  lowest={TIME_FEATS.includes(feat)}
                  search={search}
                />
              ))}
            </Rows>
          ))}
        </table>
      </div>
    </Card>
  );
}

function Rows({ title, columns, children }: { title: string; columns: number; children: ReactNode }) {
  return (
    <tbody>
      <tr>
        <th scope="colgroup" colSpan={columns + 1} className="px-4 pt-4 pb-1 text-left text-[11px] font-semibold tracking-wide text-ink-3 uppercase">
          {title}
        </th>
      </tr>
      {children}
    </tbody>
  );
}

function Row({
  label,
  sums,
  metric,
  average,
  value,
  record,
  lowest,
  search,
}: {
  label: ReactNode;
  sums: (FeatTotal | undefined)[];
  metric: Metric;
  average: (sum: FeatTotal) => string;
  value: (n: number) => string;
  /** Adding it up means nothing. */
  record?: boolean;
  /** The smallest number is ahead: a time. */
  lowest?: boolean;
  search: string;
}) {
  const t = useT();
  const cells = sums.map((sum) => {
    if (!sum || (metric === "total" && record)) return { text: "–", number: null };
    if (!sum.best) return { text: metric === "best" ? "–" : int(0), number: null };
    if (metric === "average") return { text: average(sum), number: sum.total / sum.games };
    if (metric === "total") return { text: compact(sum.total), number: sum.total };
    return { text: value(sum.best.value), number: sum.best.value, best: sum.best };
  });
  const some = cells.filter((c) => c.number !== null).sort((a, b) => (lowest ? a.number! - b.number! : b.number! - a.number!));
  // Accounts that read the same are level: all of them ahead, or none when it is everyone.
  const ahead = cells.some((c) => c.text !== some[0]?.text) ? some[0]?.text : null;
  return (
    <tr className="border-t border-line">
      <th scope="row" className="sticky left-0 z-10 min-w-44 bg-surface py-1.5 pr-3 pl-4 text-left font-normal text-ink">
        {label}
      </th>
      {cells.map(({ text, number, best }, i) => {
        const first = number !== null && text === ahead;
        return (
          <td key={i} className={clsx("px-2 text-right sm:px-3", first ? "font-semibold text-ink" : "text-ink-2")} title={first ? t.feats.ahead : undefined}>
            {best ? (
              <BestGame best={best} search={search}>
                {text}
              </BestGame>
            ) : (
              text
            )}
          </td>
        );
      })}
    </tr>
  );
}

/** Below this many games, a rate is luck. */
const MIN_GAMES = 5;
const SHOWN = 10;

/** The enemy champions that kill you: the most often in all, or the most per game against them. */
function Nemeses({ nemeses }: { nemeses: FeatsDto["nemeses"] }) {
  const t = useT();
  const { data: statics } = useStatic();
  const [order, setOrder] = useState<"deaths" | "rate">("deaths");
  const rate = (n: { games: number; deaths: number }) => n.deaths / n.games;
  const rows = nemeses
    .filter((n) => n.deaths && (order === "deaths" || n.games >= MIN_GAMES))
    .sort((a, b) => (order === "deaths" ? b.deaths - a.deaths || a.games - b.games : rate(b) - rate(a) || b.games - a.games))
    .slice(0, SHOWN);
  return (
    <ChartCard
      title={t.feats.nemesisTitle}
      subtitle={order === "deaths" ? t.feats.nemesisSubtitle : t.feats.nemesisRateSubtitle(MIN_GAMES)}
      actions={
        <Segmented
          label={t.feats.nemesisOrder}
          value={order}
          onChange={setOrder}
          options={[
            { value: "deaths", label: t.common.deaths },
            { value: "rate", label: t.feats.average },
          ]}
        />
      }
      table={{
        columns: [t.common.champion, t.common.deaths, t.common.gamesTitle, t.feats.average],
        rows: rows.map((n) => [championName(statics, n.championId), int(n.deaths), int(n.games), two(rate(n))]),
      }}
    >
      {rows.length ? (
        <BarList
          color="var(--s2)"
          rows={rows.map((n) => ({
            key: n.championId,
            label: <ChampionLabel id={n.championId} size={24} />,
            value: order === "deaths" ? n.deaths : rate(n),
            display: order === "deaths" ? int(n.deaths) : two(rate(n)),
            detail: order === "deaths" ? t.feats.gamesAgainst(n.games) : t.feats.deathsIn(n.deaths, n.games),
          }))}
        />
      ) : (
        <EmptyState title={t.feats.noDamage}>{t.feats.noDamageBody}</EmptyState>
      )}
    </ChartCard>
  );
}
