import {
  gradeOf,
  mean,
  metricAverage,
  metricsOf,
  metricValue,
  MIN_CHAMPION_GAMES,
  PERFORMANCE_GROUPS,
  type AccountDto,
  type Against,
  type Metric,
  type PerformanceGameDto,
  type PerformanceGroup,
  type Position,
  type Standing,
} from "@los/shared";
import clsx from "clsx";
import { ChevronLeft, ChevronRight, Info, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import { ChartCard, LegendItem, TooltipBox } from "../charts/kit.tsx";
import { MetricCurve, PerformanceRadar } from "../charts/performance.tsx";
import { useT, type Messages } from "../i18n/index.tsx";
import { useChampionPerformance, useMatchPerformance, useStatic } from "../lib/api.ts";
import { championName, queueName } from "../lib/ddragon.ts";
import { matchLink } from "../lib/filters.ts";
import { dateTime, int, one, pct, two } from "../lib/format.ts";
import { HoverCard } from "./HoverCard.tsx";
import { ChartSkeleton, Loading } from "./Skeleton.tsx";
import { AccountDot, Card, EmptyState, Result, Segmented } from "./ui.tsx";

/** "4.24", "50%", "42 s" or "5,370", as the measure reads. */
function show(t: Messages, metric: Metric, value: number | null | undefined): string {
  if (value === null || value === undefined) return "–";
  if (metric === "kda") return two(value);
  if (metric === "kp" || metric === "damageShare" || metric === "timeAlive") return pct(value);
  if (metric === "crowdControl") return t.performance.seconds(int(value));
  return value < 100 && !Number.isInteger(value) ? one(value) : int(value);
}

const letter = (score: number | null | undefined) => (score === null || score === undefined ? "–" : gradeOf(score));

/** A measure's name, and what it counts on hover, focus or tap. */
function MetricName({ metric }: { metric: Metric }) {
  const t = useT();
  const name = t.performance.names[metric];
  const help = t.performance.help[metric];
  return (
    <HoverCard
      content={() => (
        <div className="rounded-lg border border-line bg-surface p-3 text-xs shadow-lg">
          <div className="font-semibold text-ink">{name}</div>
          <p className="mt-1 leading-relaxed text-ink-2">{help}</p>
        </div>
      )}
    >
      <button type="button" aria-label={`${name}. ${help}`} className="group cursor-help text-left">
        {name}
        {"\u00a0"}
        <Info aria-hidden size={13} className="inline align-[-2px] text-ink-3 group-hover:text-ink-2 group-focus-visible:text-ink-2" />
      </button>
    </HoverCard>
  );
}

/** The overall grade, what it is about and next to whom, and the choices that change it. */
function GradeHeader({ score, title, compared, extra, controls }: { score: number | null | undefined; title: string; compared: string; extra?: ReactNode; controls: ReactNode }) {
  const t = useT();
  return (
    <Card className="flex flex-wrap items-center gap-x-5 gap-y-3 px-5 py-4">
      <div className="flex size-20 shrink-0 items-center justify-center rounded-full border-2 border-accent bg-accent-soft text-3xl font-semibold text-ink">{letter(score)}</div>
      <div className="min-w-0 flex-1 basis-52 sm:basis-96">
        <div className="font-semibold text-ink">{title}</div>
        {extra && <div className="mt-0.5 text-sm text-ink-2">{extra}</div>}
        <p className="mt-0.5 text-xs text-ink-2">{compared}</p>
        <p className="mt-0.5 text-xs text-ink-3">{t.performance.notRiot}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">{controls}</div>
    </Card>
  );
}

/** The three groups with their grade: a click shows the group's measures. */
function GroupPicker({ group, onPick, scores }: { group: PerformanceGroup; onPick: (group: PerformanceGroup) => void; scores: Partial<Record<PerformanceGroup, number | null>> }) {
  const t = useT();
  return (
    <div className="grid grid-cols-3 gap-2 sm:gap-3">
      {PERFORMANCE_GROUPS.map((g) => (
        <button
          key={g}
          type="button"
          aria-pressed={g === group}
          onClick={() => onPick(g)}
          className={clsx("flex flex-wrap items-baseline gap-x-3 rounded-xl border px-3 py-2.5 text-left sm:px-4", g === group ? "border-accent bg-accent-soft" : "border-line bg-surface hover:bg-surface-2")}
        >
          <span className="text-xl font-semibold text-ink">{letter(scores[g])}</span>
          <span className={clsx("text-sm", g === group ? "font-medium text-ink" : "text-ink-2")}>{t.performance.groups[g]}</span>
        </button>
      ))}
    </div>
  );
}

function AgainstPicker({ against, onPick, others }: { against: Against; onPick: (against: Against) => void; others: number }) {
  const t = useT();
  const few = others < MIN_CHAMPION_GAMES;
  if (few) return <span className="max-w-56 text-xs text-ink-3">{t.performance.tooFew(others, MIN_CHAMPION_GAMES)}</span>;
  return (
    <Segmented
      label={t.performance.against}
      value={against}
      onChange={onPick}
      options={[
        { value: "role", label: t.performance.sameRole },
        { value: "champion", label: t.performance.sameChampion },
      ]}
    />
  );
}

const COUNTS = ["10", "20", "50"] as const;

/** A champion's last games: a grade for each group of measures, and each measure game after game next to the others'. */
export function ChampionPerformance({ championId, query, accounts, search }: { championId: number; query: string; accounts: Map<string, AccountDto>; search: string }) {
  const t = useT();
  const { data: statics } = useStatic();
  const [position, setPosition] = useState<Position | null>(null);
  const [count, setCount] = useState<(typeof COUNTS)[number]>("20");
  const [wanted, setWanted] = useState<Against>("role");
  const [group, setGroup] = useState<PerformanceGroup>("combat");
  const [picked, setPicked] = useState<string | null>(null);
  const { data } = useChampionPerformance(championId, query, position);

  if (!data) {
    return (
      <Loading>
        <PerformanceSkeleton />
      </Loading>
    );
  }
  if (!data.role || !data.others.role) {
    return (
      <Card>
        <EmptyState title={t.performance.empty}>{t.performance.emptyBody}</EmptyState>
      </Card>
    );
  }

  const role = data.role;
  const against: Against = wanted === "champion" && data.others.champion ? "champion" : "role";
  const others = data.others[against]!;
  const games = data.games.slice(0, Number(count));
  const keyOf = (g: PerformanceGameDto) => `${g.matchId}:${g.puuid}`;
  const standing = (g: PerformanceGameDto) => g.standing[against];
  const score = (of: (s: Standing) => number | null | undefined) => mean(games.map((g) => (standing(g) ? of(standing(g)!) : null)));
  const metrics = metricsOf(role)[group];
  const average = (metric: Metric) => metricAverage(games.map((g) => g.values[metric] ?? null));
  // The curves read from the oldest game to the newest.
  const timeline = [...games].reverse();
  const at = timeline.findIndex((g) => keyOf(g) === picked);
  const byKey = new Map(games.map((g) => [keyOf(g), g]));
  const compared = int(others.games);
  const roleName = t.positions[role];

  return (
    <>
      <GradeHeader
        score={score((s) => s.overall)}
        title={t.performance.gradeOfGames(games.length)}
        compared={against === "role" ? t.performance.comparedRole(compared, roleName) : t.performance.comparedChampion(compared, championName(statics, championId), roleName)}
        controls={
          <>
            {data.roles.length > 1 && (
              <Segmented label={t.performance.role} value={role} onChange={setPosition} options={data.roles.slice(0, 3).map((r) => ({ value: r.role, label: `${t.positions[r.role]} (${int(r.games)})` }))} />
            )}
            {data.games.length > 10 && (
              <Segmented label={t.performance.lastGames} value={count} onChange={setCount} options={COUNTS.filter((n, i) => i === 0 || data.games.length > Number(COUNTS[i - 1])).map((value) => ({ value, label: t.performance.last(Number(value)) }))} />
            )}
            <AgainstPicker against={against} onPick={setWanted} others={data.championGames} />
          </>
        }
      />
      <GroupPicker group={group} onPick={setGroup} scores={Object.fromEntries(PERFORMANCE_GROUPS.map((g) => [g, score((s) => s.groups[g])]))} />
      {/* On narrow screens the picked game follows the scroll at the bottom of the window: it would be out of sight anywhere else. */}
      <div className="flex flex-col gap-4 xl:grid xl:grid-cols-[20rem_minmax(0,1fr)] xl:grid-rows-[auto_1fr]">
        <RadarCard
          metrics={metrics}
          names={{ me: t.performance.you, others: t.performance.others }}
          me={(metric) => score((s) => s.metrics[metric])}
          table={(metric) => [show(t, metric, average(metric)), show(t, metric, others.average[metric])]}
        />
        <div className="grid grid-cols-1 content-start gap-4 md:grid-cols-2 xl:col-start-2 xl:row-span-2 xl:row-start-1">
          <div className="flex flex-wrap gap-x-4 gap-y-1 px-1 text-xs text-ink-2 md:col-span-2">
            <LegendItem color="var(--s1)" shape="line" label={t.performance.eachAndAverage} />
            <LegendItem color="var(--ink-2)" dashed label={t.performance.othersAverage} />
          </div>
          {metrics.map((metric) => {
            const pickedValue = at >= 0 ? metricValue(timeline[at].values[metric] ?? null) : null;
            const values = timeline.map((g) => ({ key: keyOf(g), value: metricValue(g.values[metric] ?? null) }));
            return (
              <ChartCard
                key={metric}
                className={metrics.length % 2 ? "md:last:col-span-2" : undefined}
                title={<MetricName metric={metric} />}
                table={{
                  columns: [t.common.date, t.performance.result, t.performance.names[metric]],
                  rows: games.map((g) => [dateTime(g.start), g.win ? t.common.victory : t.common.defeat, show(t, metric, metricValue(g.values[metric] ?? null))]),
                }}
              >
                <div className="flex items-baseline gap-2 px-2">
                  <span className="tnum text-xl font-semibold text-ink">{show(t, metric, average(metric))}</span>
                  <span className="text-xs text-ink-3">{t.performance.vs}</span>
                  <span className="tnum text-xl font-semibold text-ink-2">{show(t, metric, others.average[metric])}</span>
                  {at >= 0 && (
                    <span className="ml-auto flex items-center gap-1.5 text-xs text-ink-2">
                      <span aria-hidden className="size-2 rounded-full bg-accent" />
                      {t.performance.pinTitle}
                      <span className="tnum text-sm font-semibold text-ink">{show(t, metric, pickedValue)}</span>
                    </span>
                  )}
                </div>
                <MetricCurve
                  points={values}
                  mine={average(metric)}
                  others={others.average[metric] ?? null}
                  format={(v) => show(t, metric, v)}
                  picked={picked}
                  onPick={setPicked}
                  tooltip={(key, value) => {
                    const g = byKey.get(key)!;
                    const rank = standing(g)?.metrics[metric];
                    return (
                      <TooltipBox
                        title={`${dateTime(g.start)} · ${g.win ? t.common.victory : t.common.defeat}`}
                        rows={[{ key: "v", color: "var(--s1)", label: t.performance.names[metric], value: show(t, metric, value) }]}
                        footer={rank !== undefined ? t.performance.betterThan(int(rank)) : undefined}
                      />
                    );
                  }}
                />
              </ChartCard>
            );
          })}
        </div>
        <PinnedGame
          game={at >= 0 ? timeline[at] : null}
          standing={at >= 0 ? standing(timeline[at]) : null}
          metrics={metrics}
          account={accounts.size > 1 && at >= 0 ? accounts.get(timeline[at].puuid) : undefined}
          search={search}
          older={at > 0 ? () => setPicked(keyOf(timeline[at - 1])) : undefined}
          newer={at >= 0 && at < timeline.length - 1 ? () => setPicked(keyOf(timeline[at + 1])) : undefined}
          onStart={timeline.length ? () => setPicked(keyOf(timeline[timeline.length - 1])) : undefined}
          onUnpin={() => setPicked(null)}
        />
      </div>
    </>
  );
}

function RadarCard({
  metrics,
  names,
  me,
  usual,
  table,
  className,
}: {
  metrics: Metric[];
  names: { me: string; others: string; usual?: string };
  me: (metric: Metric) => number | null | undefined;
  usual?: (metric: Metric) => number | null | undefined;
  table: (metric: Metric) => [string, string];
  className?: string;
}) {
  const t = useT();
  return (
    <ChartCard
      title={t.performance.radarTitle}
      subtitle={t.performance.radarSubtitle}
      className={className}
      legend={
        <>
          <LegendItem color="var(--s1)" label={names.me} />
          {names.usual && <LegendItem color="var(--s1)" dashed label={names.usual} />}
          <LegendItem color="var(--ink-3)" label={names.others} />
        </>
      }
      table={{
        columns: [t.performance.measure, names.me, names.others, t.performance.betterShort],
        rows: metrics.map((metric) => {
          const rank = me(metric);
          return [t.performance.names[metric], ...table(metric), rank === null || rank === undefined ? "–" : pct(rank / 100)];
        }),
      }}
    >
      <PerformanceRadar names={names} points={metrics.map((metric) => ({ key: metric, label: t.performance.names[metric], me: me(metric) ?? null, usual: usual?.(metric) ?? null }))} />
    </ChartCard>
  );
}

/** The game picked on a curve; the arrows go from one game to the next without the mouse. */
function PinnedGame({
  game: g,
  standing,
  metrics,
  account,
  search,
  older,
  newer,
  onStart,
  onUnpin,
}: {
  game: PerformanceGameDto | null;
  standing: Standing | null;
  metrics: Metric[];
  account?: AccountDto;
  search: string;
  older?: () => void;
  newer?: () => void;
  onStart?: () => void;
  onUnpin: () => void;
}) {
  const t = useT();
  const { data: statics } = useStatic();
  const arrow = "rounded-md p-1.5 text-ink-2 hover:bg-surface-2 hover:text-ink disabled:opacity-30 disabled:hover:bg-transparent";
  const to = g && matchLink(g.matchId, g.puuid, search);
  const link = (className: string) =>
    to && (
      <Link to={{ ...to, pathname: `${to.pathname}/performance` }} className={clsx("text-sm text-accent hover:underline", className)}>
        {t.performance.open}
      </Link>
    );
  return (
    <Card className="px-4 py-3 max-xl:sticky max-xl:bottom-2 max-xl:z-10 max-xl:shadow-xl xl:self-start">
      <div className="flex items-center justify-between">
        <h2 className={clsx("text-sm font-semibold text-ink", g && "max-xl:sr-only")}>{t.performance.pinTitle}</h2>
        {link("xl:hidden")}
        <span className="flex">
          <button type="button" className={arrow} disabled={!older && !(!g && onStart)} onClick={older ?? onStart} aria-label={t.performance.older} title={t.performance.older}>
            <ChevronLeft size={16} />
          </button>
          <button type="button" className={arrow} disabled={!newer} onClick={newer} aria-label={t.performance.newer} title={t.performance.newer}>
            <ChevronRight size={16} />
          </button>
          {g && (
            <button type="button" className={arrow} onClick={onUnpin} aria-label={t.performance.unpin} title={t.performance.unpin}>
              <X size={16} />
            </button>
          )}
        </span>
      </div>
      {!g ? (
        <p className="mt-1 text-sm text-ink-2">{t.performance.pinHint}</p>
      ) : (
        <div aria-live="polite" className="flex flex-wrap items-center justify-between gap-x-4 xl:block">
          <div className="flex items-center gap-3 xl:mt-2">
            <span className="text-2xl font-semibold text-ink">{letter(standing?.overall)}</span>
            <span className="min-w-0 text-sm">
              <Result win={g.win} />
              <span className="tnum block text-ink">
                {g.kills} / {g.deaths} / {g.assists}
              </span>
            </span>
          </div>
          <div className="space-y-1 text-xs text-ink-2 xl:mt-1.5">
            {account && (
              <div className="flex items-center gap-1.5">
                <AccountDot color={account.color} />
                {account.gameName}
              </div>
            )}
            <div>
              {queueName(t, statics, g.queueId, "CLASSIC")} · {dateTime(g.start)}
            </div>
          </div>
          <dl className="mt-3 hidden divide-y divide-line border-y border-line text-sm xl:block">
            {metrics.map((metric) => {
              const rank = standing?.metrics[metric];
              return (
                <div key={metric} className="flex items-baseline justify-between gap-2 py-1.5">
                  <dt className="text-xs text-ink-2">{t.performance.names[metric]}</dt>
                  <dd className="tnum text-right text-ink" title={rank !== undefined ? t.performance.betterThan(int(rank)) : undefined}>
                    {show(t, metric, metricValue(g.values[metric] ?? null))} <span className="inline-block w-6 text-xs text-ink-2">{letter(rank)}</span>
                  </dd>
                </div>
              );
            })}
          </dl>
          {link("mt-3 hidden xl:inline-block")}
        </div>
      )}
    </Card>
  );
}

/** One player's game: a grade for each group of measures, next to the others' and to their own usual game. */
export function GamePerformance({ matchId, participantId, name, championId }: { matchId: string; participantId: number; name: string; championId: number }) {
  const t = useT();
  const { data: statics } = useStatic();
  const [wanted, setWanted] = useState<Against>("role");
  const [group, setGroup] = useState<PerformanceGroup>("combat");
  const { data } = useMatchPerformance(matchId, true);

  if (!data) {
    return (
      <Loading>
        <PerformanceSkeleton />
      </Loading>
    );
  }
  const p = data.find((x) => x.participantId === participantId);
  if (!p) {
    return (
      <Card>
        <EmptyState title={t.performance.empty}>{t.performance.emptyBody}</EmptyState>
      </Card>
    );
  }

  const against: Against = wanted === "champion" && p.others.champion ? "champion" : "role";
  const others = p.others[against]!;
  const standing = p.standing[against]!;
  const usual = p.usual?.standing[against] ?? null;
  const metrics = metricsOf(p.role)[group];
  const compared = int(others.games);
  const roleName = t.positions[p.role];
  return (
    <>
      <GradeHeader
        score={standing.overall}
        title={`${name} · ${t.performance.gradeOfGame}`}
        extra={p.usual && usual ? t.performance.usualGrade(letter(usual.overall), p.usual.games) : undefined}
        compared={against === "role" ? t.performance.comparedRole(compared, roleName) : t.performance.comparedChampion(compared, championName(statics, championId), roleName)}
        controls={<AgainstPicker against={against} onPick={setWanted} others={p.championGames} />}
      />
      <GroupPicker group={group} onPick={setGroup} scores={standing.groups} />
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[2fr_3fr]">
        <RadarCard
          metrics={metrics}
          names={{ me: t.performance.thisGame, others: t.performance.others, usual: usual ? t.performance.usual : undefined }}
          me={(metric) => standing.metrics[metric]}
          usual={(metric) => usual?.metrics[metric]}
          table={(metric) => [show(t, metric, metricValue(p.values[metric] ?? null)), show(t, metric, others.average[metric])]}
        />
        <Card className="overflow-x-auto pb-2">
          <table className="w-full text-sm">
            <thead className="text-xs text-ink-2">
              <tr>
                <th className="py-3 pl-4 text-left font-medium">{t.performance.measure}</th>
                <th className="px-2 text-right font-medium">{t.performance.thisGame}</th>
                {usual && <th className="px-2 text-right font-medium">{t.performance.usual}</th>}
                <th className="px-2 text-right font-medium">{t.performance.others}</th>
                <th className="py-3 pr-4 pl-3 text-left font-medium">{t.performance.betterShort}</th>
              </tr>
            </thead>
            <tbody className="tnum">
              {metrics.map((metric) => {
                const rank = standing.metrics[metric];
                return (
                  <tr key={metric} className="border-t border-line">
                    <td className="py-2.5 pl-4 text-ink">
                      <MetricName metric={metric} />
                    </td>
                    <td className="px-2 text-right font-semibold text-ink">{show(t, metric, metricValue(p.values[metric] ?? null))}</td>
                    {usual && <td className="px-2 text-right text-ink-2">{show(t, metric, p.usual?.average[metric])}</td>}
                    <td className="px-2 text-right text-ink-2">{show(t, metric, others.average[metric])}</td>
                    <td className="py-2.5 pr-4 pl-3">{rank === undefined ? "–" : <RankBar rank={rank} />}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      </div>
    </>
  );
}

/** How many of the others' games this one beats, with a tick at their middle. */
function RankBar({ rank }: { rank: number }) {
  return (
    <span className="flex items-center gap-2">
      <span className="relative h-1.5 w-full min-w-16 rounded-full bg-surface-3">
        <span className="absolute inset-y-0 left-0 rounded-full bg-accent" style={{ width: `${Math.max(1, rank)}%` }} />
        <span aria-hidden className="absolute -inset-y-1 left-1/2 w-px bg-ink-3" />
      </span>
      <span className="w-9 shrink-0 text-right text-ink-2">{pct(rank / 100)}</span>
      <span className="w-6 shrink-0 text-ink">{gradeOf(rank)}</span>
    </span>
  );
}

/** This tab before its data. */
export function PerformanceSkeleton() {
  return (
    <>
      <Card className="h-28">{null}</Card>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <ChartSkeleton key={i} height={200} />
        ))}
      </div>
    </>
  );
}
