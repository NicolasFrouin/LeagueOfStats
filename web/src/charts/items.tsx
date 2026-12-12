import { Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { TooltipContentProps } from "recharts";
import { useT } from "../i18n/index.tsx";
import { int, pct } from "../lib/format.ts";
import type { ItemSummary } from "../lib/items.ts";
import { axisProps, ChartCard, gridProps, TooltipBox, yAxisProps } from "./kit.tsx";
import { TopShape } from "./time.tsx";

/** Win rate per bucket of first finished item time; the dashed line is 50 %. */
export function FirstItemTimingChart({ timing, stale }: { timing: ItemSummary["timing"]; stale?: boolean }) {
  const t = useT();
  const data = timing.map((b) => ({ label: t.items.bucket(b.from, b.to), games: b.games, winRate: b.games ? b.wins / b.games : 0 }));
  return (
    <ChartCard
      title={t.items.timingTitle}
      subtitle={t.items.timingSubtitle}
      stale={stale}
      table={{ columns: [t.items.timing, t.charts.games, t.common.winRate], rows: data.map((d) => [d.label, d.games, d.games ? pct(d.winRate) : "–"]) }}
    >
      <ResponsiveContainer width="100%" height={230}>
        <BarChart data={data} margin={{ top: 8, right: 40, left: 0, bottom: 0 }}>
          <CartesianGrid {...gridProps} />
          <XAxis dataKey="label" {...axisProps} />
          <YAxis {...yAxisProps} domain={[0, 1]} ticks={[0, 0.25, 0.5, 0.75, 1]} tickFormatter={(v) => pct(v)} />
          <ReferenceLine y={0.5} stroke="var(--ink-2)" strokeWidth={1.5} strokeDasharray="6 4" label={{ value: pct(0.5), position: "right", fill: "var(--ink-2)", fontSize: 11 }} />
          <Tooltip
            cursor={{ fill: "var(--surface-2)" }}
            content={(p: TooltipContentProps) => {
              const d = p.payload?.[0]?.payload as (typeof data)[number] | undefined;
              if (!p.active || !d) return null;
              return (
                <TooltipBox
                  title={d.label}
                  rows={[
                    { key: "wr", color: "var(--s1)", shape: "square", label: t.charts.winRateLower, value: d.games ? pct(d.winRate) : "–" },
                    { key: "n", label: t.charts.gamesLower, value: int(d.games) },
                  ]}
                />
              );
            }}
          />
          <Bar dataKey="winRate" fill="var(--s1)" maxBarSize={32} shape={<TopShape />} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}
