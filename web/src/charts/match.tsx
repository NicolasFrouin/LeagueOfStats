import clsx from "clsx";
import { Fragment, useState, type ReactNode } from "react";
import { CartesianGrid, Line, LineChart, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps } from "recharts";
import { Segmented } from "../components/ui.tsx";
import { useT } from "../i18n/index.tsx";
import { compact, int, signed } from "../lib/format.ts";
import { activeDot, axisProps, ChartCard, cursorLine, gridProps, LegendItem, TooltipBox, useHoverTip, useZoomDrag, yAxisProps, zoomArea } from "./kit.tsx";

/** Zooming a match chart only narrows that chart, to the minutes dragged across. */
export function useMinuteZoom<T extends { minute: number }>(all: T[]) {
  const [range, setRange] = useState<[number, number] | null>(null);
  const data = range ? all.filter((d) => d.minute >= range[0] && d.minute <= range[1]) : all;
  const { drag, handlers } = useZoomDrag((lo, hi) => setRange([data[lo].minute, data[hi].minute]));
  return {
    data,
    domain: (range ?? [0, "dataMax"]) as [number, number | "dataMax"],
    zoom: { zoomed: range !== null, reset: () => setRange(null) },
    handlers,
    area: drag && <ReferenceArea x1={data[drag.lo].minute} x2={data[drag.hi].minute} {...zoomArea} />,
  };
}

type Frame = { minute: number; gold: number; cs: number; xp: number; level: number };
type LaneMetric = "gold" | "cs" | "xp";

const LANE_METRICS: LaneMetric[] = ["gold", "cs", "xp"];

/** One player against their lane opponent, or against what `title` says, minute by minute. */
export function LaneChart({
  me,
  opponent,
  meLabel,
  opponentLabel,
  title,
  metrics = LANE_METRICS,
}: {
  me: Frame[];
  opponent: Frame[] | null;
  meLabel: string;
  opponentLabel: string;
  title?: string;
  metrics?: LaneMetric[];
}) {
  const t = useT();
  const METRICS = t.charts.laneMetrics;
  const [metric, setMetric] = useState<LaneMetric>("gold");
  const all = me.map((f, i) => ({ minute: f.minute, me: f[metric], opp: opponent?.[i]?.[metric] ?? null }));
  const { data, domain, zoom, handlers, area } = useMinuteZoom(all);
  return (
    <ChartCard
      title={title ?? (opponent ? t.charts.laneTitle : t.charts.overTheGame)}
      subtitle={t.charts.perMinuteOf(METRICS[metric])}
      actions={<Segmented label={t.common.metric} value={metric} onChange={setMetric} options={metrics.map((value) => ({ value, label: METRICS[value] }))} />}
      legend={
        <>
          <LegendItem color="var(--s1)" label={meLabel} shape="line" />
          {opponent && <LegendItem color="var(--s2)" label={opponentLabel} shape="line" />}
        </>
      }
      table={{ columns: [t.common.minute, meLabel, ...(opponent ? [opponentLabel, t.charts.diff] : [])], rows: all.map((d) => [d.minute, d.me, ...(d.opp !== null ? [d.opp, signed(d.me - d.opp)] : [])]) }}
      zoom={zoom}
    >
      <ResponsiveContainer width="100%" height={220}>
        <LineChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }} {...handlers}>
          <CartesianGrid {...gridProps} />
          <XAxis dataKey="minute" type="number" domain={domain} allowDataOverflow {...axisProps} tickFormatter={(m) => `${m}'`} />
          {area}
          <YAxis {...yAxisProps} width={48} tickFormatter={(v) => compact(v)} />
          <Tooltip
            cursor={cursorLine}
            content={(p: TooltipContentProps) => {
              const d = p.payload?.[0]?.payload as (typeof data)[number] | undefined;
              if (!p.active || !d) return null;
              const rows = [{ key: "me", color: "var(--s1)", label: meLabel, value: int(d.me) }];
              if (d.opp !== null) rows.push({ key: "opp", color: "var(--s2)", label: opponentLabel, value: int(d.opp) });
              return <TooltipBox title={t.charts.minuteN(d.minute)} rows={rows} footer={d.opp !== null ? t.charts.difference(signed(d.me - d.opp)) : undefined} />;
            }}
          />
          <Line dataKey="me" stroke="var(--s1)" strokeWidth={2} dot={false} activeDot={activeDot} isAnimationActive={false} />
          {opponent && <Line dataKey="opp" stroke="var(--s2)" strokeWidth={2} dot={false} activeDot={activeDot} isAnimationActive={false} />}
        </LineChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

export interface DamageRow {
  key: string;
  /** Champion icon and name. */
  label: ReactNode;
  name: string;
  focus: boolean;
  /** First row of another team than the row before. */
  newTeam: boolean;
  /** Over the team's first row, when the game has more than two teams. */
  heading?: ReactNode;
  /** Physical, magic, true. */
  dealt: [number, number, number];
  taken: [number, number, number];
}

/** One stacked bar per player: physical, magic and true damage, dealt to champions or taken. */
export function DamageByTypeChart({ rows }: { rows: DamageRow[] }) {
  const t = useT();
  const [view, setView] = useState<"dealt" | "taken">("dealt");
  const tip = useHoverTip();
  // Magic keeps the first color, physical the second (the game's own blue and orange), true the third.
  const types = [
    { label: t.damage.physical, color: "var(--s2)" },
    { label: t.damage.magic, color: "var(--s1)" },
    { label: t.damage.true, color: "var(--s3)" },
  ];
  const valuesOf = (r: DamageRow) => (view === "dealt" ? r.dealt : r.taken);
  const total = (v: number[]) => v.reduce((a, b) => a + b, 0);
  const max = Math.max(1, ...rows.map((r) => total(valuesOf(r))));
  return (
    <ChartCard
      title={t.damage.title}
      subtitle={t.damage.subtitle}
      actions={
        <Segmented
          label={t.damage.show}
          value={view}
          onChange={setView}
          options={[
            { value: "dealt", label: t.damage.dealt },
            { value: "taken", label: t.damage.taken },
          ]}
        />
      }
      legend={types.map((type) => <LegendItem key={type.label} color={type.color} label={type.label} />)}
      table={{
        columns: [t.common.player, ...types.map((type) => type.label), t.damage.total],
        rows: rows.map((r) => [r.name, ...valuesOf(r), total(valuesOf(r))]),
      }}
    >
      <div className="px-3 pb-3">
        {rows.map((r) => {
          const values = valuesOf(r);
          const sum = total(values);
          const last = values.findLastIndex((v) => v > 0);
          return (
            <Fragment key={r.key}>
              {r.heading && <div className={clsx("px-2 pb-0.5 text-[11px] text-ink-2", r.newTeam && "mt-2 border-t border-line pt-2")}>{r.heading}</div>}
              <div
                className={clsx("grid grid-cols-[minmax(0,10rem)_1fr_3rem] items-center gap-3 rounded-md px-2 py-1", r.focus && "bg-accent-soft", r.newTeam && !r.heading && "mt-2 border-t border-line pt-2")}
                onPointerMove={(e) =>
                  tip.show(
                    e,
                    <TooltipBox
                      title={r.name}
                      rows={[
                        ...types.map((type, i) => ({ key: type.label, color: type.color, shape: "square" as const, label: type.label, value: int(values[i]) })),
                        { key: "total", label: t.damage.total, value: int(sum) },
                      ]}
                    />,
                  )
                }
                onPointerLeave={tip.hide}
              >
                <div className="min-w-0 text-xs">{r.label}</div>
                <div className="flex h-2.5 gap-[2px]" style={{ width: `${(sum / max) * 100}%` }}>
                  {values.map((v, i) =>
                    v > 0 ? (
                      <div key={i} className={clsx("h-full", i === last && "rounded-r-[4px]")} style={{ flexGrow: v, flexBasis: 0, minWidth: 2, background: types[i].color }} />
                    ) : null,
                  )}
                </div>
                <div className="tnum text-right text-xs text-ink">{compact(sum)}</div>
              </div>
            </Fragment>
          );
        })}
      </div>
      {tip.node}
    </ChartCard>
  );
}
