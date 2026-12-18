import type { AccountDto, GameRow } from "@los/shared";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { useMemo, useState } from "react";
import { CartesianGrid, ComposedChart, Line, ReferenceArea, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis } from "recharts";
import type { TooltipContentProps } from "recharts";
import { accountColor, accountDashed, Select } from "../components/ui.tsx";
import { useT } from "../i18n/index.tsx";
import { dateTime, int, one, pct, shortDate, signed, two } from "../lib/format.ts";
import { usePeriodZoom } from "../lib/filters.ts";
import { firstVsLast, LOWER_IS_BETTER, PROGRESS_METRICS, progress, type ProgressMetric } from "../lib/progress.ts";
import { activeDot, axisProps, ChartCard, cursorLine, gridProps, LegendItem, TooltipBox, useZoomDrag, yAxisProps, zoomArea } from "./kit.tsx";

const WINDOW = 20;

export const formatMetric = (metric: ProgressMetric, v: number) => {
  switch (metric) {
    case "csPerMin":
    case "deaths":
      return one(v);
    case "gd10":
      return signed(Math.round(v));
    case "damagePerMin":
      return int(v);
    case "visionPerMin":
      return two(v);
    case "kp":
      return pct(v);
  }
};

/**
 * A rolling mean per account of one per-game metric, over time; with one account, each game shows as a faint dot
 * behind its trend. The subtitle compares the last games with the first ones.
 */
export function ProgressChart({ rows, accounts, stale }: { rows: GameRow[]; accounts: Map<string, AccountDto>; stale?: boolean }) {
  const t = useT();
  const [metric, setMetric] = useState<ProgressMetric>("csPerMin");
  const series = useMemo(() => progress(rows, metric, WINDOW).filter((s) => s.points.length), [rows, metric]);
  const single = series.length === 1;
  const data = useMemo(() => {
    const byTime = new Map<number, Record<string, number | null>>();
    for (const s of series) {
      for (const p of s.points) {
        const row = byTime.get(p.t) ?? { t: p.t };
        row[s.puuid] = p.rolling;
        row[`${s.puuid}:value`] = p.value;
        byTime.set(p.t, row);
      }
    }
    return [...byTime.values()].sort((a, b) => a.t! - b.t!);
  }, [series]);

  const name = (puuid: string) => accounts.get(puuid)?.gameName ?? "?";
  const slot = (puuid: string) => accounts.get(puuid)?.colorSlot ?? 1;
  const compare = single ? firstVsLast(series[0].points) : null;
  const better = compare ? (LOWER_IS_BETTER.includes(metric) ? compare.last < compare.first : compare.last > compare.first) : false;
  const Arrow = compare && compare.last >= compare.first ? ArrowUpRight : ArrowDownRight;
  const period = usePeriodZoom();
  const { drag, handlers } = useZoomDrag((lo, hi) => period.zoom(data[lo].t!, data[hi].t! + 1));

  return (
    <ChartCard
      title={t.progress.title}
      subtitle={
        compare ? (
          <span className="inline-flex flex-wrap items-center gap-1">
            {t.progress.summary(compare.n, formatMetric(metric, compare.last), formatMetric(metric, compare.first))}
            {compare.last !== compare.first && (
              <span className={better ? "inline-flex items-center text-good-text" : "inline-flex items-center text-bad-text"}>
                <Arrow size={13} />
                {better ? t.progress.better : t.progress.worse}
              </span>
            )}
          </span>
        ) : (
          t.progress.subtitle(WINDOW)
        )
      }
      stale={stale}
      zoom={data.length ? period : undefined}
      actions={
        <Select aria-label={t.progress.metric} value={metric} onChange={(e) => setMetric(e.target.value as ProgressMetric)}>
          {PROGRESS_METRICS.map((m) => (
            <option key={m} value={m}>
              {t.progress.metrics[m]}
            </option>
          ))}
        </Select>
      }
      legend={
        series.length > 1
          ? series.map((s) => <LegendItem key={s.puuid} color={accountColor(slot(s.puuid))} dashed={accountDashed(slot(s.puuid))} label={name(s.puuid)} shape="line" />)
          : undefined
      }
      table={{
        columns: [t.common.date, t.common.account, t.progress.metrics[metric], t.progress.rolling(WINDOW)],
        rows: series
          .flatMap((s) => s.points.map((p) => ({ s, p })))
          .sort((a, b) => b.p.t - a.p.t)
          .map(({ s, p }) => [dateTime(p.t), name(s.puuid), formatMetric(metric, p.value), p.rolling === null ? "–" : formatMetric(metric, p.rolling)]),
      }}
    >
      {!data.length ? (
        <div className="px-4 py-10 text-center text-sm text-ink-2">{t.progress.notEnough}</div>
      ) : (
        <ResponsiveContainer width="100%" height={260}>
          <ComposedChart data={data} margin={{ top: 8, right: 16, left: 4, bottom: 0 }} {...handlers}>
            <CartesianGrid {...gridProps} />
            <XAxis dataKey="t" type="number" scale="time" domain={["dataMin", "dataMax"]} {...axisProps} tickFormatter={(v) => shortDate(v)} minTickGap={36} />
            {drag && <ReferenceArea x1={data[drag.lo].t!} x2={data[drag.hi].t!} {...zoomArea} />}
            <YAxis {...yAxisProps} width={48} domain={["auto", "auto"]} tickFormatter={(v) => formatMetric(metric, v)} />
            <Tooltip
              cursor={cursorLine}
              content={(p: TooltipContentProps) => {
                const d = p.payload?.[0]?.payload as Record<string, number | null> | undefined;
                if (!p.active || !d) return null;
                const lines = series.flatMap((s) => {
                  const value = d[`${s.puuid}:value`];
                  if (value === undefined || value === null) return [];
                  const rolling = d[s.puuid];
                  return [
                    { key: `${s.puuid}-v`, label: single ? t.progress.thisGame : `${name(s.puuid)} · ${t.progress.thisGame}`, value: formatMetric(metric, value) },
                    ...(rolling !== null && rolling !== undefined
                      ? [{ key: s.puuid, color: accountColor(slot(s.puuid)), dashed: accountDashed(slot(s.puuid)), label: t.progress.rollingLower(WINDOW), value: formatMetric(metric, rolling) }]
                      : []),
                  ];
                });
                return lines.length ? <TooltipBox title={dateTime(d.t!)} rows={lines} /> : null;
              }}
            />
            {single && <Scatter dataKey={`${series[0].puuid}:value`} fill={accountColor(slot(series[0].puuid))} fillOpacity={0.22} shape={<Dot />} isAnimationActive={false} />}
            {series.map((s) => (
              <Line
                key={s.puuid}
                dataKey={s.puuid}
                stroke={accountColor(slot(s.puuid))}
                strokeDasharray={accountDashed(slot(s.puuid)) ? "6 4" : undefined}
                strokeWidth={2}
                dot={false}
                activeDot={activeDot}
                connectNulls
                type="monotone"
                isAnimationActive={false}
              />
            ))}
          </ComposedChart>
        </ResponsiveContainer>
      )}
    </ChartCard>
  );
}

function Dot({ cx = 0, cy = 0, fill, fillOpacity }: { cx?: number; cy?: number; fill?: string; fillOpacity?: number }) {
  return <circle cx={cx} cy={cy} r={2.5} fill={fill} fillOpacity={fillOpacity} />;
}
