import { ladderLabel, rankLabel, tierTicks, TIERS, titleCase, type RankHistoryPoint } from "@los/shared";
import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { TooltipContentProps } from "recharts";
import { Segmented } from "../components/ui.tsx";
import { date, dateTime, hours, int, pct, shortDate } from "../lib/format.ts";
import type { TimeBucket } from "../lib/stats.ts";
import { activeDot, axisProps, ChartCard, cursorLine, gridProps, LegendItem, TooltipBox, yAxisProps } from "./kit.tsx";

/** Bar path with a 4px rounded data-end and a square baseline; `gapBelowTop` leaves the 2px surface gap under a segment stacked on top. */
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

function WinsShape({ x = 0, y = 0, width = 0, height = 0, fill, payload }: ShapeProps) {
  const covered = (payload?.losses ?? 0) > 0;
  const gap = covered ? Math.min(2, height) : 0;
  return <path d={barPath(x, y + gap, width, height - gap, !covered)} fill={fill} />;
}

function TopShape({ x = 0, y = 0, width = 0, height = 0, fill }: ShapeProps) {
  return <path d={barPath(x, y, width, height, true)} fill={fill} />;
}

export function GamesOverTimeChart({ buckets, unit, stale }: { buckets: TimeBucket[]; unit: "day" | "week"; stale?: boolean }) {
  const [metric, setMetric] = useState<"games" | "hours">("games");
  const data = buckets.map((b) => ({ ...b, hours: b.seconds / 3600 }));
  const label = (t: number) => (unit === "day" ? shortDate(t) : `Week of ${shortDate(t)}`);

  return (
    <ChartCard
      title={metric === "games" ? `Games per ${unit}` : `Hours played per ${unit}`}
      subtitle={metric === "games" ? "Wins and losses, stacked" : "Time in game, from match durations"}
      stale={stale}
      actions={
        <Segmented
          label="Metric"
          value={metric}
          onChange={setMetric}
          options={[
            { value: "games", label: "Games" },
            { value: "hours", label: "Hours" },
          ]}
        />
      }
      legend={
        metric === "games" ? (
          <>
            <LegendItem color="var(--good)" label="Wins" />
            <LegendItem color="var(--bad)" label="Losses" />
          </>
        ) : undefined
      }
      table={{
        columns: [unit === "day" ? "Day" : "Week", "Games", "Wins", "Losses", "Hours"],
        rows: [...data].reverse().map((b) => [label(b.start), b.wins + b.losses, b.wins, b.losses, b.hours.toFixed(1)]),
      }}
    >
      <ResponsiveContainer width="100%" height={230}>
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barCategoryGap="20%">
          <CartesianGrid {...gridProps} />
          <XAxis dataKey="start" {...axisProps} tickFormatter={(t) => shortDate(t)} minTickGap={24} />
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
                    { key: "w", color: "var(--good)", shape: "square", label: "wins", value: b.wins },
                    { key: "l", color: "var(--bad)", shape: "square", label: "losses", value: b.losses },
                    { key: "h", label: "played", value: hours(b.seconds) },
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
  const last = points.at(-1);
  return (
    <ChartCard
      title="Win rate trend"
      subtitle={last ? `Last ${window} games, rolling · now ${pct(last.winRate)}` : `Rolling over ${window} games`}
      stale={stale}
      table={{
        columns: ["Game #", "Date", `Win rate (last ${window})`],
        rows: [...points].reverse().map((p) => [p.index, date(p.t), pct(p.winRate)]),
      }}
    >
      <ResponsiveContainer width="100%" height={230}>
        <LineChart data={points} margin={{ top: 8, right: 40, left: 0, bottom: 0 }}>
          <CartesianGrid {...gridProps} />
          <XAxis dataKey="index" type="number" domain={["dataMin", "dataMax"]} {...axisProps} tickFormatter={(v) => `#${v}`} minTickGap={28} />
          <YAxis {...yAxisProps} domain={[0, 1]} ticks={[0, 0.25, 0.5, 0.75, 1]} tickFormatter={(v) => pct(v)} />
          <ReferenceLine y={0.5} stroke="var(--ink-2)" strokeWidth={1.5} strokeDasharray="6 4" label={{ value: "50%", position: "right", fill: "var(--ink-2)", fontSize: 11 }} />
          <Tooltip
            cursor={cursorLine}
            content={(p: TooltipContentProps) => {
              const d = p.payload?.[0]?.payload as { t: number; winRate: number; index: number } | undefined;
              if (!p.active || !d) return null;
              return <TooltipBox title={`Game #${d.index} · ${dateTime(d.t)}`} rows={[{ key: "wr", color: "var(--s1)", label: `win rate, last ${window}`, value: pct(d.winRate) }]} />;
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
  colorSlot: number;
  points: RankHistoryPoint[];
}

const divisionName = (value: number) => ladderLabel(value).replace(/ \d+ LP$/, "");
const tierName = (value: number) => titleCase(TIERS[Math.min(7, Math.floor(value / 400))] ?? "IRON") + (value >= 2800 ? "+" : "");

export function LpChart({ series, height = 260, title = "LP over time", stale }: { series: LpSeries[]; height?: number; title?: string; stale?: boolean }) {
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
  const narrow = padded[1] - padded[0] <= 900 && padded[1] <= 2800;
  const ticks = narrow
    ? Array.from({ length: (padded[1] - padded[0]) / 100 + 1 }, (_, i) => padded[0] + i * 100)
    : tierTicks(padded[0], padded[1]).filter((t) => t >= padded[0]);

  return (
    <ChartCard
      title={title}
      subtitle="From the rank snapshots this app took; tier boundaries as gridlines"
      stale={stale}
      legend={series.length > 1 ? series.map((s) => <LegendItem key={s.puuid} color={`var(--s${s.colorSlot})`} label={s.name} shape="line" />) : undefined}
      table={{
        columns: ["Date", "Account", "Rank", "W / L"],
        rows: series
          .flatMap((s) => s.points.map((p) => ({ s, p })))
          .sort((a, b) => b.p.t - a.p.t)
          .map(({ s, p }) => [dateTime(p.t), s.name, `${rankLabel(p.tier, p.division)} · ${p.lp} LP`, `${p.wins} / ${p.losses}`]),
      }}
    >
      <ResponsiveContainer width="100%" height={height}>
        <LineChart data={data} margin={{ top: 8, right: 12, left: 8, bottom: 0 }}>
          <CartesianGrid {...gridProps} />
          <XAxis dataKey="t" type="number" scale="time" domain={["dataMin", "dataMax"]} {...axisProps} tickFormatter={(t) => shortDate(t)} minTickGap={36} />
          <YAxis {...yAxisProps} width={64} domain={padded} ticks={ticks.length > 1 ? ticks : undefined} tickFormatter={narrow ? divisionName : tierName} />
          <Tooltip
            cursor={cursorLine}
            content={(p: TooltipContentProps) => {
              if (!p.active || !p.payload?.length) return null;
              const t = (p.payload[0].payload as { t: number }).t;
              const rows = series.flatMap((s) => {
                const point = points.get(`${s.puuid}:${t}`);
                return point
                  ? [{ key: s.puuid, color: `var(--s${s.colorSlot})`, label: series.length > 1 ? s.name : `${point.wins}W ${point.losses}L`, value: ladderLabel(point.value) }]
                  : [];
              });
              return rows.length ? <TooltipBox title={dateTime(t)} rows={rows} /> : null;
            }}
          />
          {series.map((s) => (
            <Line key={s.puuid} dataKey={s.puuid} name={s.name} stroke={`var(--s${s.colorSlot})`} strokeWidth={2} dot={false} activeDot={activeDot} connectNulls type="linear" isAnimationActive={false} />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

export function SessionGameChart({ buckets, stale }: { buckets: { index: number; games: number; wins: number }[]; stale?: boolean }) {
  const data = buckets.map((b) => ({ ...b, winRate: b.games ? b.wins / b.games : 0, label: b.index === buckets.length ? `${b.index}+` : String(b.index) }));
  return (
    <ChartCard
      title="Win rate by game of the session"
      subtitle="Does it go downhill after a few games? A session ends after a 45 min break."
      stale={stale}
      table={{ columns: ["Game of session", "Games", "Win rate"], rows: data.map((d) => [d.label, d.games, pct(d.winRate)]) }}
    >
      <ResponsiveContainer width="100%" height={230}>
        <BarChart data={data} margin={{ top: 8, right: 40, left: 0, bottom: 0 }}>
          <CartesianGrid {...gridProps} />
          <XAxis dataKey="label" {...axisProps} tickFormatter={(v) => `Game ${v}`} />
          <YAxis {...yAxisProps} domain={[0, 1]} ticks={[0, 0.25, 0.5, 0.75, 1]} tickFormatter={(v) => pct(v)} />
          <ReferenceLine y={0.5} stroke="var(--ink-2)" strokeWidth={1.5} strokeDasharray="6 4" label={{ value: "50%", position: "right", fill: "var(--ink-2)", fontSize: 11 }} />
          <Tooltip
            cursor={{ fill: "var(--surface-2)" }}
            content={(p: TooltipContentProps) => {
              const d = p.payload?.[0]?.payload as (typeof data)[number] | undefined;
              if (!p.active || !d) return null;
              return <TooltipBox title={`Game ${d.label} of a session`} rows={[{ key: "wr", color: "var(--s1)", shape: "square", label: "win rate", value: pct(d.winRate) }, { key: "n", label: "games", value: int(d.games) }]} />;
            }}
          />
          <Bar dataKey="winRate" fill="var(--s1)" maxBarSize={24} shape={<TopShape />} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}
