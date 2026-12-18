import type { AccountDto, GameRow } from "@los/shared";
import clsx from "clsx";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent, type RefObject } from "react";
import { CartesianGrid, ComposedChart, Line, ReferenceArea, ReferenceDot, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis, useXAxisScale, useYAxisScale } from "recharts";
import type { TooltipContentProps } from "recharts";
import { accountColor, accountDashed, Select } from "../components/ui.tsx";
import { useT } from "../i18n/index.tsx";
import { useStatic } from "../lib/api.ts";
import { championName } from "../lib/ddragon.ts";
import { dateTime, int, one, pct, shortDate, signed, two } from "../lib/format.ts";
import { usePeriodZoom } from "../lib/filters.ts";
import { firstVsLast, LOWER_IS_BETTER, NEUTRAL, PROGRESS_METRICS, progress, type ProgressMetric, type ProgressPoint } from "../lib/progress.ts";
import { activeDot, axisProps, ChartCard, cursorLine, gridProps, LegendItem, PointerTip, TooltipBox, useZoomDrag, yAxisProps, zoomArea } from "./kit.tsx";

const WINDOW = 20;
/** How far from a game's dot the pointer still points at it, in pixels. */
const TARGET_RADIUS = 40;
/** Up to this many games, their dots are drawn larger and darker. */
const FEW_GAMES = 80;

/** Keeps the pixel position of each game's dot, read from the chart's own scales, for picking the nearest one. */
function DotPositions({ points, into }: { points: ProgressPoint[]; into: RefObject<[number, number][]> }) {
  const x = useXAxisScale();
  const y = useYAxisScale();
  useLayoutEffect(() => {
    into.current = x && y ? points.map((p) => [x(p.t) ?? Number.NaN, y(p.value) ?? Number.NaN]) : [];
  });
  return null;
}

export const formatMetric = (metric: ProgressMetric, v: number) => {
  switch (metric) {
    case "csPerMin":
    case "deaths":
    case "pings":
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
export function ProgressChart({ rows, from = null, accounts, stale }: { rows: GameRow[]; from?: number | null; accounts: Map<string, AccountDto>; stale?: boolean }) {
  const t = useT();
  const { data: statics } = useStatic();
  const [metric, setMetric] = useState<ProgressMetric>("csPerMin");
  const series = useMemo(() => progress(rows, metric, WINDOW, from).filter((s) => s.points.length), [rows, metric, from]);
  const single = series.length === 1;
  const dots = single ? series[0].points : [];
  const few = dots.length <= FEW_GAMES;

  // With one account, pointing near a game's dot picks that game (the nearest dot, up and down too) and shows it beside the dot.
  const positions = useRef<[number, number][]>([]);
  const [target, setTarget] = useState<{ index: number; x: number; y: number } | null>(null);
  useEffect(() => setTarget(null), [series]);
  const pointAt = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - box.left;
    const py = e.clientY - box.top;
    let best = -1;
    let distance = TARGET_RADIUS;
    positions.current.forEach(([x, y], i) => {
      const d = Math.hypot(x - px, y - py);
      if (d <= distance) {
        distance = d;
        best = i;
      }
    });
    if (best < 0) return setTarget(null);
    const [x, y] = positions.current[best];
    setTarget((prev) => (prev?.index === best ? prev : { index: best, x: box.left + x, y: box.top + y }));
  };
  const targeted = target ? dots[target.index] : undefined;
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
              <span className={clsx("inline-flex items-center", NEUTRAL.includes(metric) ? "text-ink-2" : better ? "text-good-text" : "text-bad-text")}>
                <Arrow size={13} />
                {NEUTRAL.includes(metric) ? (compare.last > compare.first ? t.progress.up : t.progress.down) : better ? t.progress.better : t.progress.worse}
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
        <div onPointerMove={single ? pointAt : undefined} onPointerLeave={() => setTarget(null)}>
        <ResponsiveContainer width="100%" height={260}>
          <ComposedChart data={data} margin={{ top: 8, right: 16, left: 4, bottom: 0 }} {...handlers}>
            {single && <DotPositions points={dots} into={positions} />}
            <CartesianGrid {...gridProps} />
            <XAxis dataKey="t" type="number" scale="time" domain={["dataMin", "dataMax"]} {...axisProps} tickFormatter={(v) => shortDate(v)} minTickGap={36} />
            {drag && <ReferenceArea x1={data[drag.lo].t!} x2={data[drag.hi].t!} {...zoomArea} />}
            <YAxis {...yAxisProps} width={48} domain={["auto", "auto"]} tickFormatter={(v) => formatMetric(metric, v)} />
            <Tooltip
              cursor={single ? false : cursorLine}
              content={(p: TooltipContentProps) => {
                const d = p.payload?.[0]?.payload as Record<string, number | null> | undefined;
                if (single || !p.active || !d) return null;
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
            {single && (
              <Scatter
                dataKey={`${series[0].puuid}:value`}
                fill={accountColor(slot(series[0].puuid))}
                fillOpacity={few ? 0.45 : 0.22}
                shape={<Dot r={few ? 3.5 : 2.5} />}
                isAnimationActive={false}
              />
            )}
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
            {targeted && (
              <ReferenceDot x={targeted.t} y={targeted.value} r={5.5} fill={accountColor(slot(series[0].puuid))} stroke="var(--surface)" strokeWidth={2} ifOverflow="hidden" />
            )}
          </ComposedChart>
        </ResponsiveContainer>
        </div>
      )}
      {target && targeted && (
        <PointerTip x={target.x} y={target.y}>
          <TooltipBox
            title={`${championName(statics, targeted.championId)} · ${dateTime(targeted.t)}`}
            rows={[
              { key: "v", label: t.progress.thisGame, value: formatMetric(metric, targeted.value) },
              ...(targeted.rolling !== null
                ? [{ key: "r", color: accountColor(slot(series[0].puuid)), dashed: accountDashed(slot(series[0].puuid)), label: t.progress.rollingLower(WINDOW), value: formatMetric(metric, targeted.rolling) }]
                : []),
            ]}
            footer={targeted.win ? t.common.victory : t.common.defeat}
          />
        </PointerTip>
      )}
    </ChartCard>
  );
}

function Dot({ cx = 0, cy = 0, r = 2.5, fill, fillOpacity }: { cx?: number; cy?: number; r?: number; fill?: string; fillOpacity?: number }) {
  return <circle cx={cx} cy={cy} r={r} fill={fill} fillOpacity={fillOpacity} />;
}
