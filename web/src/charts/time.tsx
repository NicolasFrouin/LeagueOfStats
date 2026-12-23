import { ladderParts, tierTicks, TIERS, type RankHistoryPoint } from "@los/shared";
import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { TooltipContentProps } from "recharts";
import { GameIcon, rankCrest } from "../components/gameIcons.tsx";
import { accountColor, Segmented } from "../components/ui.tsx";
import { ladderName, rankName, useT } from "../i18n/index.tsx";
import { date, dateTime, hours, int, pct, shortDate } from "../lib/format.ts";
import { usePeriodZoom } from "../lib/filters.ts";
import type { TimeBucket } from "../lib/stats.ts";
import { activeDot, axisProps, axisTick, ChartCard, cursorLine, gridProps, LegendItem, TooltipBox, useZoomDrag, yAxisProps, zoomArea } from "./kit.tsx";

/** Bar path with a 4px rounded data-end and a square baseline. */
function barPath(x: number, y: number, w: number, h: number, rounded: boolean) {
  if (h <= 0 || w <= 0) return "";
  const r = rounded ? Math.min(4, w / 2, h) : 0;
  return `M${x},${y + h} L${x},${y + r} Q${x},${y} ${x + r},${y} L${x + w - r},${y} Q${x + w},${y} ${x + w},${y + r} L${x + w},${y + h} Z`;
}

interface ShapeProps {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  fill?: string;
  payload?: { wins: number; losses: number };
}

/** The wins segment: square under a losses segment, with the 2px surface gap between them. */
function WinsShape({ x = 0, y = 0, width = 0, height = 0, fill, payload }: ShapeProps) {
  const covered = (payload?.losses ?? 0) > 0;
  const gap = covered ? Math.min(2, height) : 0;
  return <path d={barPath(x, y + gap, width, height - gap, !covered)} fill={fill} />;
}

export function TopShape({ x = 0, y = 0, width = 0, height = 0, fill }: ShapeProps) {
  return <path d={barPath(x, y, width, height, true)} fill={fill} />;
}

export function GamesOverTimeChart({ buckets, unit, stale }: { buckets: TimeBucket[]; unit: "day" | "week"; stale?: boolean }) {
  const t = useT();
  const [metric, setMetric] = useState<"games" | "hours">("games");
  const data = buckets.map((b) => ({ ...b, hours: b.seconds / 3600 }));
  const label = (time: number) => (unit === "day" ? shortDate(time) : t.charts.weekOf(shortDate(time)));
  const period = usePeriodZoom();
  const { drag, handlers } = useZoomDrag((lo, hi) => {
    const end = new Date(data[hi].start);
    end.setDate(end.getDate() + (unit === "day" ? 1 : 7));
    period.zoom(data[lo].start, end.getTime());
  });

  return (
    <ChartCard
      title={metric === "games" ? t.charts.gamesPer(unit) : t.charts.hoursPer(unit)}
      subtitle={metric === "games" ? t.charts.stacked : t.charts.fromDurations}
      stale={stale}
      zoom={period}
      actions={
        <Segmented
          label={t.common.metric}
          value={metric}
          onChange={setMetric}
          options={[
            { value: "games", label: t.charts.games },
            { value: "hours", label: t.charts.hours },
          ]}
        />
      }
      legend={
        metric === "games" ? (
          <>
            <LegendItem color="var(--good)" label={t.charts.winsLegend} />
            <LegendItem color="var(--bad)" label={t.charts.lossesLegend} />
          </>
        ) : undefined
      }
      table={{
        columns: [unit === "day" ? t.common.day : t.common.week, t.charts.games, t.charts.winsLegend, t.charts.lossesLegend, t.charts.hours],
        rows: [...data].reverse().map((b) => [label(b.start), b.wins + b.losses, b.wins, b.losses, b.hours.toFixed(1)]),
      }}
    >
      <ResponsiveContainer width="100%" height={230}>
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barCategoryGap="20%" {...handlers}>
          <CartesianGrid {...gridProps} />
          <XAxis dataKey="start" {...axisProps} tickFormatter={(time) => shortDate(time)} minTickGap={24} />
          {drag && <ReferenceArea x1={data[drag.lo].start} x2={data[drag.hi].start} {...zoomArea} />}
          <YAxis {...yAxisProps} allowDecimals={false} />
          <Tooltip
            cursor={{ fill: "var(--surface-2)" }}
            content={(p: TooltipContentProps) => {
              const b = p.payload?.[0]?.payload as (TimeBucket & { hours: number }) | undefined;
              if (!p.active || !b) return null;
              return (
                <TooltipBox
                  title={label(b.start)}
                  rows={[
                    { key: "w", color: "var(--good)", shape: "square", label: t.charts.winsLower, value: b.wins },
                    { key: "l", color: "var(--bad)", shape: "square", label: t.charts.lossesLower, value: b.losses },
                    { key: "h", label: t.charts.played, value: hours(b.seconds) },
                  ]}
                />
              );
            }}
          />
          {metric === "games" ? (
            <>
              <Bar dataKey="wins" stackId="g" fill="var(--good)" maxBarSize={24} shape={<WinsShape />} isAnimationActive={false} />
              <Bar dataKey="losses" stackId="g" fill="var(--bad)" maxBarSize={24} shape={<TopShape />} isAnimationActive={false} />
            </>
          ) : (
            <Bar dataKey="hours" fill="var(--s1)" maxBarSize={24} shape={<TopShape />} isAnimationActive={false} />
          )}
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

export function WinRateTrendChart({ points, window, stale }: { points: { t: number; winRate: number; index: number }[]; window: number; stale?: boolean }) {
  const t = useT();
  const last = points.at(-1);
  const period = usePeriodZoom();
  const { drag, handlers } = useZoomDrag((lo, hi) => period.zoom(points[lo].t, points[hi].t + 1));
  return (
    <ChartCard
      title={t.charts.trendTitle}
      subtitle={last ? t.charts.trendSubtitle(window, pct(last.winRate)) : t.charts.trendRolling(window)}
      stale={stale}
      zoom={period}
      table={{
        columns: [t.charts.gameNumber, t.common.date, t.charts.winRateLast(window)],
        rows: [...points].reverse().map((p) => [p.index, date(p.t), pct(p.winRate)]),
      }}
    >
      <ResponsiveContainer width="100%" height={230}>
        <LineChart data={points} margin={{ top: 8, right: 40, left: 0, bottom: 0 }} {...handlers}>
          <CartesianGrid {...gridProps} />
          <XAxis dataKey="index" type="number" domain={["dataMin", "dataMax"]} {...axisProps} tickFormatter={(v) => `#${v}`} minTickGap={28} />
          {drag && <ReferenceArea x1={points[drag.lo].index} x2={points[drag.hi].index} {...zoomArea} />}
          <YAxis {...yAxisProps} domain={[0, 1]} ticks={[0, 0.25, 0.5, 0.75, 1]} tickFormatter={(v) => pct(v)} />
          <ReferenceLine y={0.5} stroke="var(--ink-2)" strokeWidth={1.5} strokeDasharray="6 4" label={{ value: pct(0.5), position: "right", fill: "var(--ink-2)", fontSize: 11 }} />
          <Tooltip
            cursor={cursorLine}
            content={(p: TooltipContentProps) => {
              const d = p.payload?.[0]?.payload as { t: number; winRate: number; index: number } | undefined;
              if (!p.active || !d) return null;
              return <TooltipBox title={t.charts.gameAt(d.index, dateTime(d.t))} rows={[{ key: "wr", color: "var(--s1)", label: t.charts.winRateLastLower(window), value: pct(d.winRate) }]} />;
            }}
          />
          <Line type="monotone" dataKey="winRate" stroke="var(--s1)" strokeWidth={2} dot={false} activeDot={activeDot} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

export interface LpSeries {
  puuid: string;
  name: string;
  color: string;
  points: RankHistoryPoint[];
}

/** A rank on the axis: its name, then its crest. */
function RankTick({ x = 0, y = 0, payload, name }: { x?: number; y?: number; payload?: { value: number }; name: (value: number) => string }) {
  if (!payload) return null;
  const label = name(payload.value);
  return (
    <g>
      <text x={x - 20} y={y} dy="0.32em" textAnchor="end" {...axisTick}>
        {label}
      </text>
      <image href={rankCrest(ladderParts(payload.value).tier)} x={x - 16} y={y - 8} width={16} height={16} aria-hidden />
    </g>
  );
}

function RankValue({ tier, name }: { tier: string; name: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <GameIcon src={rankCrest(tier)} size={18} />
      {name}
    </span>
  );
}

export function LpChart({ series, height = 260, title, stale }: { series: LpSeries[]; height?: number; title?: string; stale?: boolean }) {
  const t = useT();
  const { data, min, max } = useMemo(() => {
    const byTime = new Map<number, Record<string, number>>();
    let lo = Infinity;
    let hi = -Infinity;
    for (const s of series) {
      for (const p of s.points) {
        const row = byTime.get(p.t) ?? { t: p.t };
        row[s.puuid] = p.value;
        byTime.set(p.t, row);
        lo = Math.min(lo, p.value);
        hi = Math.max(hi, p.value);
      }
    }
    return { data: [...byTime.values()].sort((a, b) => a.t - b.t), min: lo, max: hi };
  }, [series]);

  const points = new Map(series.flatMap((s) => s.points.map((p) => [`${s.puuid}:${p.t}`, p] as const)));
  const padded: [number, number] = [Math.max(0, Math.floor((min - 60) / 100) * 100), Math.ceil((max + 60) / 100) * 100];
  // Within a tier or two, tick every division; across many tiers, tick each tier.
  const narrow = padded[1] - padded[0] <= 900 && padded[1] <= 2800;
  const ticks = narrow
    ? Array.from({ length: (padded[1] - padded[0]) / 100 + 1 }, (_, i) => padded[0] + i * 100)
    : tierTicks(padded[0], padded[1]).filter((v) => v >= padded[0]);
  const tierName = (value: number) => (value >= 2800 ? t.apexTiers : t.tiers[TIERS[Math.floor(value / 400)] ?? "IRON"]);
  const divisionName = (value: number) => ladderName(t, value, { withLp: false });
  const period = usePeriodZoom();
  const { drag, handlers } = useZoomDrag((lo, hi) => period.zoom(data[lo].t, data[hi].t + 1));

  return (
    <ChartCard
      title={title ?? t.charts.lpTitle}
      subtitle={t.charts.lpSubtitle}
      stale={stale}
      zoom={period}
      legend={series.length > 1 ? series.map((s) => <LegendItem key={s.puuid} color={accountColor(s.color)} label={s.name} shape="line" />) : undefined}
      table={{
        columns: [t.common.date, t.common.account, t.common.rank, t.charts.winsLosses],
        rows: series
          .flatMap((s) => s.points.map((p) => ({ s, p })))
          .sort((a, b) => b.p.t - a.p.t)
          .map(({ s, p }) => [dateTime(p.t), s.name, `${rankName(t, p.tier, p.division)} · ${t.common.lpValue(p.lp)}`, `${p.wins} / ${p.losses}`]),
      }}
    >
      <ResponsiveContainer width="100%" height={height}>
        <LineChart data={data} margin={{ top: 8, right: 12, left: 8, bottom: 0 }} {...handlers}>
          <CartesianGrid {...gridProps} />
          <XAxis dataKey="t" type="number" scale="time" domain={["dataMin", "dataMax"]} {...axisProps} tickFormatter={(time) => shortDate(time)} minTickGap={36} />
          {drag && <ReferenceArea x1={data[drag.lo].t} x2={data[drag.hi].t} {...zoomArea} />}
          <YAxis {...yAxisProps} width={92} domain={padded} ticks={ticks.length > 1 ? ticks : undefined} tick={<RankTick name={narrow ? divisionName : tierName} />} />
          <Tooltip
            cursor={cursorLine}
            content={(p: TooltipContentProps) => {
              if (!p.active || !p.payload?.length) return null;
              const time = (p.payload[0].payload as { t: number }).t;
              const rows = series.flatMap((s) => {
                const point = points.get(`${s.puuid}:${time}`);
                return point
                  ? [{ key: s.puuid, color: accountColor(s.color), label: series.length > 1 ? s.name : t.common.record(point.wins, point.losses), value: <RankValue tier={point.tier} name={ladderName(t, point.value)} /> }]
                  : [];
              });
              return rows.length ? <TooltipBox title={dateTime(time)} rows={rows} /> : null;
            }}
          />
          {series.map((s) => (
            <Line key={s.puuid} dataKey={s.puuid} name={s.name} stroke={accountColor(s.color)} strokeWidth={2} dot={false} activeDot={activeDot} connectNulls type="linear" isAnimationActive={false} />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

export function SessionGameChart({ buckets, stale }: { buckets: { index: number; games: number; wins: number }[]; stale?: boolean }) {
  const t = useT();
  const data = buckets.map((b) => ({ ...b, winRate: b.games ? b.wins / b.games : 0, label: b.index === buckets.length ? `${b.index}+` : String(b.index) }));
  return (
    <ChartCard
      title={t.charts.sessionTitle}
      subtitle={t.charts.sessionSubtitle}
      stale={stale}
      table={{ columns: [t.charts.gameOfSession, t.charts.games, t.common.winRate], rows: data.map((d) => [d.label, d.games, pct(d.winRate)]) }}
    >
      <ResponsiveContainer width="100%" height={230}>
        <BarChart data={data} margin={{ top: 8, right: 40, left: 0, bottom: 0 }}>
          <CartesianGrid {...gridProps} />
          <XAxis dataKey="label" {...axisProps} tickFormatter={(v) => t.charts.gameTick(v)} />
          <YAxis {...yAxisProps} domain={[0, 1]} ticks={[0, 0.25, 0.5, 0.75, 1]} tickFormatter={(v) => pct(v)} />
          <ReferenceLine y={0.5} stroke="var(--ink-2)" strokeWidth={1.5} strokeDasharray="6 4" label={{ value: pct(0.5), position: "right", fill: "var(--ink-2)", fontSize: 11 }} />
          <Tooltip
            cursor={{ fill: "var(--surface-2)" }}
            content={(p: TooltipContentProps) => {
              const d = p.payload?.[0]?.payload as (typeof data)[number] | undefined;
              if (!p.active || !d) return null;
              return (
                <TooltipBox
                  title={t.charts.gameOfASession(d.label)}
                  rows={[
                    { key: "wr", color: "var(--s1)", shape: "square", label: t.charts.winRateLower, value: pct(d.winRate) },
                    { key: "n", label: t.charts.gamesLower, value: int(d.games) },
                  ]}
                />
              );
            }}
          />
          <Bar dataKey="winRate" fill="var(--s1)" maxBarSize={24} shape={<TopShape />} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}
