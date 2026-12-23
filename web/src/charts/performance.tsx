import { useId } from "react";
import { Area, AreaChart, PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { TooltipContentProps } from "recharts";
import type { ReactNode } from "react";
import { int } from "../lib/format.ts";
import { activeDot, axisTick, cursorLine, TooltipBox, type TooltipRow } from "./kit.tsx";

export interface RadarPoint {
  key: string;
  label: string;
  /** Shares of the others' games done better than, 0 to 100; the others' middle is 50 on every axis. */
  me: number | null;
  usual?: number | null;
}

const MIDDLE = 50;

/** The measure's name at its corner, on two lines when it is long, so that narrow cards do not cut it. */
function CornerLabel({ x = 0, y = 0, textAnchor, payload }: { x?: number | string; y?: number | string; textAnchor?: "start" | "middle" | "end"; payload?: { value: string } }) {
  const words = (payload?.value ?? "").split(" ");
  // The cut that leaves the shortest long line.
  const lines = words
    .map((_, i) => [words.slice(0, i + 1).join(" "), words.slice(i + 1).join(" ")])
    .reduce((best, cut) => (Math.max(...cut.map((l) => l.length)) < Math.max(...best.map((l) => l.length)) ? cut : best))
    .filter(Boolean);
  return (
    <text x={x} y={y} textAnchor={textAnchor} {...axisTick}>
      {lines.map((line, i) => (
        <tspan key={line} x={x} dy={i === 0 ? `${0.35 - (lines.length - 1) * 0.55}em` : "1.1em"}>
          {line}
        </tspan>
      ))}
    </text>
  );
}

/** Each measure on its own axis, by rank among the others: outside the gray shape is better than half of them. */
export function PerformanceRadar({ points, names }: { points: RadarPoint[]; names: { me: string; others: string; usual?: string } }) {
  const data = points.map((p) => ({ ...p, others: MIDDLE }));
  return (
    <ResponsiveContainer width="100%" height={250}>
      <RadarChart data={data} outerRadius="60%" margin={{ top: 4, right: 4, bottom: 4, left: 4 }}>
        <PolarGrid stroke="var(--grid)" />
        <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
        <PolarAngleAxis dataKey="label" tick={<CornerLabel />} />
        {names.usual && <Radar dataKey="usual" stroke="var(--s1)" strokeWidth={1.5} strokeDasharray="4 3" fill="none" isAnimationActive={false} />}
        <Radar dataKey="me" stroke="var(--s1)" strokeWidth={2} fill="var(--s1)" fillOpacity={0.22} dot={{ r: 3, fill: "var(--s1)", stroke: "var(--surface)", strokeWidth: 1 }} isAnimationActive={false} />
        {/* Last, so that it stays in sight when both shapes are close. */}
        <Radar dataKey="others" stroke="var(--ink-3)" strokeWidth={1.5} fill="var(--ink-3)" fillOpacity={0.12} isAnimationActive={false} />
        <Tooltip
          content={(p: TooltipContentProps) => {
            const d = p.payload?.[0]?.payload as (typeof data)[number] | undefined;
            if (!p.active || !d) return null;
            const rows: TooltipRow[] = [
              { key: "me", color: "var(--s1)", label: names.me, value: d.me === null ? "–" : int(d.me) },
              ...(names.usual ? [{ key: "usual", color: "var(--s1)", dashed: true, label: names.usual, value: typeof d.usual === "number" ? int(d.usual) : "–" }] : []),
              { key: "others", color: "var(--ink-3)", label: names.others, value: int(d.others) },
            ];
            return <TooltipBox title={d.label} rows={rows} />;
          }}
        />
      </RadarChart>
    </ResponsiveContainer>
  );
}

export interface CurvePoint {
  key: string;
  value: number | null;
}

/**
 * One measure game after game, with two lines: the average of these games, and the others'. A click picks the game under
 * the pointer; the picked one stays marked, on every curve of the page.
 */
export function MetricCurve({
  points,
  mine,
  others,
  format,
  picked,
  onPick,
  tooltip,
}: {
  points: CurvePoint[];
  mine: number | null;
  others: number | null;
  format: (value: number) => string;
  picked: string | null;
  onPick: (key: string) => void;
  tooltip: (key: string, value: number) => ReactNode;
}) {
  const fade = useId();
  const data = points.map((p, i) => ({ ...p, i }));
  const seen = [...points.map((p) => p.value), mine, others].filter((v): v is number => v !== null);
  if (!seen.length) return null;
  const low = Math.min(...seen);
  const high = Math.max(...seen);
  const marked = data.find((p) => p.key === picked);
  return (
    <ResponsiveContainer width="100%" height={112} className="cursor-pointer">
      <AreaChart
        data={data}
        margin={{ top: 8, right: 10, bottom: 6, left: 0 }}
        onClick={(state) => {
          const point = data[Number(state?.activeTooltipIndex)];
          if (point) onPick(point.key);
        }}
      >
        <defs>
          <linearGradient id={fade} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--s1)" stopOpacity={0.3} />
            <stop offset="100%" stopColor="var(--s1)" stopOpacity={0} />
          </linearGradient>
        </defs>
        <XAxis dataKey="i" type="number" domain={[0, Math.max(1, data.length - 1)]} hide />
        <YAxis domain={[low, high === low ? low + 1 : high]} ticks={high === low ? [low] : [low, high]} interval={0} tick={axisTick} tickFormatter={format} tickLine={false} axisLine={false} width={46} />
        <Tooltip
          cursor={cursorLine}
          content={(p: TooltipContentProps) => {
            const d = p.payload?.[0]?.payload as (typeof data)[number] | undefined;
            return p.active && d && d.value !== null ? tooltip(d.key, d.value) : null;
          }}
        />
        <Area type="monotone" dataKey="value" stroke="var(--s1)" strokeWidth={2} fill={`url(#${fade})`} connectNulls dot={data.length === 1} activeDot={activeDot} isAnimationActive={false} />
        {others !== null && <ReferenceLine y={others} stroke="var(--ink-2)" strokeWidth={1.5} strokeDasharray="5 4" />}
        {mine !== null && <ReferenceLine y={mine} stroke="var(--s1)" strokeWidth={1.5} strokeOpacity={0.75} />}
        {marked && <ReferenceLine x={marked.i} stroke="var(--ink-3)" />}
        {marked && marked.value !== null && <ReferenceDot x={marked.i} y={marked.value} r={5} fill="var(--s1)" stroke="var(--surface)" strokeWidth={2} />}
      </AreaChart>
    </ResponsiveContainer>
  );
}
