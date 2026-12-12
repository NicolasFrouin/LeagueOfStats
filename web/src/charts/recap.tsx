import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { TooltipContentProps } from "recharts";
import { useT } from "../i18n/index.tsx";
import { hours, int, monthName, pct } from "../lib/format.ts";
import type { Recap } from "../lib/recap.ts";
import { axisProps, ChartCard, gridProps, TooltipBox, yAxisProps } from "./kit.tsx";
import { TopShape } from "./time.tsx";

/** Games per month of the recap year; the tooltip and the table add wins and time played. */
export function MonthsChart({ recap, stale }: { recap: Recap; stale?: boolean }) {
  const t = useT();
  const data = recap.months.map((m) => ({ ...m, label: monthName(new Date(recap.year, m.month, 1).getTime()) }));
  const best = recap.bestMonth !== null ? data[recap.bestMonth].label : null;
  return (
    <ChartCard
      title={t.recap.months}
      subtitle={best ? t.recap.bestMonth(best) : undefined}
      stale={stale}
      table={{
        columns: [t.recap.month, t.charts.games, t.common.winRate, t.common.hours],
        rows: data.map((d) => [d.label, d.games, d.games ? pct(d.wins / d.games) : "–", d.games ? hours(d.seconds) : "–"]),
      }}
    >
      <ResponsiveContainer width="100%" height={230}>
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid {...gridProps} />
          <XAxis dataKey="label" {...axisProps} interval={0} />
          <YAxis {...yAxisProps} allowDecimals={false} />
          <Tooltip
            cursor={{ fill: "var(--surface-2)" }}
            content={(p: TooltipContentProps) => {
              const d = p.payload?.[0]?.payload as (typeof data)[number] | undefined;
              if (!p.active || !d) return null;
              return (
                <TooltipBox
                  title={d.label}
                  rows={[
                    { key: "n", color: "var(--s1)", shape: "square", label: t.charts.gamesLower, value: int(d.games) },
                    { key: "wr", label: t.charts.winRateLower, value: d.games ? pct(d.wins / d.games) : "–" },
                    { key: "h", label: t.recap.timeLower, value: hours(d.seconds) },
                  ]}
                />
              );
            }}
          />
          <Bar dataKey="games" fill="var(--s1)" maxBarSize={36} shape={<TopShape />} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}
