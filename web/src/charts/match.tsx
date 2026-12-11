import { useId, useMemo, useState, type PointerEvent, type ReactNode } from "react";
import { Area, AreaChart, CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { TooltipContentProps } from "recharts";
import { Segmented } from "../components/ui.tsx";
import { MAP_BOUNDS, MAP_IMAGE } from "../lib/ddragon.ts";
import { clock, compact, int, signed } from "../lib/format.ts";
import { activeDot, axisProps, ChartCard, cursorLine, gridProps, LegendItem, TooltipBox, useHoverTip, yAxisProps } from "./kit.tsx";

/** Gold lead of the given team over time: above zero in the diverging blue, below in red. */
export function GoldDiffChart({ points, team }: { points: { minute: number; diff: number }[]; team: number }) {
  const id = useId().replace(/:/g, "");
  const data = points.map((p) => ({ minute: p.minute, diff: team === 100 ? p.diff : -p.diff }));
  const max = Math.max(0, ...data.map((d) => d.diff));
  const min = Math.min(0, ...data.map((d) => d.diff));
  const offset = max - min === 0 ? 0.5 : max / (max - min);
  const final = data.at(-1)?.diff ?? 0;

  return (
    <ChartCard
      title="Team gold lead"
      subtitle={`Your team's gold minus the enemy's · ended ${signed(final)}`}
      legend={
        <>
          <LegendItem color="var(--div-pos)" label="Ahead" />
          <LegendItem color="var(--div-neg)" label="Behind" />
        </>
      }
      table={{ columns: ["Minute", "Gold lead"], rows: data.map((d) => [d.minute, signed(d.diff)]) }}
    >
      <ResponsiveContainer width="100%" height={220}>
        <AreaChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id={`fill-${id}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset={0} stopColor="var(--div-pos)" stopOpacity={0.14} />
              <stop offset={offset} stopColor="var(--div-pos)" stopOpacity={0.14} />
              <stop offset={offset} stopColor="var(--div-neg)" stopOpacity={0.14} />
              <stop offset={1} stopColor="var(--div-neg)" stopOpacity={0.14} />
            </linearGradient>
            <linearGradient id={`stroke-${id}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset={0} stopColor="var(--div-pos)" />
              <stop offset={offset} stopColor="var(--div-pos)" />
              <stop offset={offset} stopColor="var(--div-neg)" />
              <stop offset={1} stopColor="var(--div-neg)" />
            </linearGradient>
          </defs>
          <CartesianGrid {...gridProps} />
          <XAxis dataKey="minute" type="number" domain={[0, "dataMax"]} {...axisProps} tickFormatter={(m) => `${m}'`} />
          <YAxis {...yAxisProps} width={48} tickFormatter={(v) => compact(v)} />
          <ReferenceLine y={0} stroke="var(--axis)" />
          <Tooltip
            cursor={cursorLine}
            content={(p: TooltipContentProps) => {
              const d = p.payload?.[0]?.payload as { minute: number; diff: number } | undefined;
              if (!p.active || !d) return null;
              return <TooltipBox title={`Minute ${d.minute}`} rows={[{ key: "d", color: d.diff >= 0 ? "var(--div-pos)" : "var(--div-neg)", label: d.diff >= 0 ? "gold ahead" : "gold behind", value: signed(d.diff) }]} />;
            }}
          />
          <Area type="monotone" dataKey="diff" stroke={`url(#stroke-${id})`} strokeWidth={2} fill={`url(#fill-${id})`} activeDot={activeDot} isAnimationActive={false} baseValue={0} />
        </AreaChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

type Frame = { minute: number; gold: number; cs: number; xp: number; level: number };
const METRICS = { gold: "Gold", cs: "CS", xp: "XP" } as const;

/** One player against their lane opponent, minute by minute. */
export function LaneChart({ me, opponent, meLabel, opponentLabel }: { me: Frame[]; opponent: Frame[] | null; meLabel: string; opponentLabel: string }) {
  const [metric, setMetric] = useState<keyof typeof METRICS>("gold");
  const data = me.map((f, i) => ({ minute: f.minute, me: f[metric], opp: opponent?.[i]?.[metric] ?? null }));
  return (
    <ChartCard
      title={opponent ? "Against the lane opponent" : "Over the game"}
      subtitle={`${METRICS[metric]} per minute`}
      actions={<Segmented label="Metric" value={metric} onChange={setMetric} options={Object.entries(METRICS).map(([value, label]) => ({ value: value as keyof typeof METRICS, label }))} />}
      legend={
        <>
          <LegendItem color="var(--s1)" label={meLabel} shape="line" />
          {opponent && <LegendItem color="var(--s2)" label={opponentLabel} shape="line" />}
        </>
      }
      table={{ columns: ["Minute", meLabel, ...(opponent ? [opponentLabel, "Diff"] : [])], rows: data.map((d) => [d.minute, d.me, ...(d.opp !== null ? [d.opp, signed(d.me - d.opp)] : [])]) }}
    >
      <ResponsiveContainer width="100%" height={220}>
        <LineChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid {...gridProps} />
          <XAxis dataKey="minute" type="number" domain={[0, "dataMax"]} {...axisProps} tickFormatter={(m) => `${m}'`} />
          <YAxis {...yAxisProps} width={48} tickFormatter={(v) => compact(v)} />
          <Tooltip
            cursor={cursorLine}
            content={(p: TooltipContentProps) => {
              const d = p.payload?.[0]?.payload as (typeof data)[number] | undefined;
              if (!p.active || !d) return null;
              const rows = [{ key: "me", color: "var(--s1)", label: meLabel, value: int(d.me) }];
              if (d.opp !== null) rows.push({ key: "opp", color: "var(--s2)", label: opponentLabel, value: int(d.opp) });
              return <TooltipBox title={`Minute ${d.minute}`} rows={rows} footer={d.opp !== null ? `Difference ${signed(d.me - d.opp)}` : undefined} />;
            }}
          />
          <Line dataKey="me" stroke="var(--s1)" strokeWidth={2} dot={false} activeDot={activeDot} isAnimationActive={false} />
          {opponent && <Line dataKey="opp" stroke="var(--s2)" strokeWidth={2} dot={false} activeDot={activeDot} isAnimationActive={false} />}
        </LineChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

export interface MapPoint {
  key: string;
  x: number;
  y: number;
  kind: "kill" | "death";
  tooltip: ReactNode;
}

/** Kills (blue dots) and deaths (orange crosses) on the Summoner's Rift minimap. */
export function MapPlot({ points, title = "Kills and deaths on the map", subtitle, stale }: { points: MapPoint[]; title?: string; subtitle?: ReactNode; stale?: boolean }) {
  const [show, setShow] = useState<"both" | "kill" | "death">("both");
  const tip = useHoverTip();
  const size = 512;
  const toSvg = (x: number, y: number) => ({
    cx: ((x - MAP_BOUNDS.minX) / (MAP_BOUNDS.maxX - MAP_BOUNDS.minX)) * size,
    cy: size - ((y - MAP_BOUNDS.minY) / (MAP_BOUNDS.maxY - MAP_BOUNDS.minY)) * size,
  });
  const visible = useMemo(() => points.filter((p) => show === "both" || p.kind === show), [points, show]);
  const kills = points.filter((p) => p.kind === "kill").length;
  const deaths = points.length - kills;
  const dense = visible.length > 300;

  return (
    <ChartCard
      title={title}
      subtitle={subtitle ?? `${int(kills)} kills · ${int(deaths)} deaths`}
      stale={stale}
      actions={
        <Segmented
          label="Show"
          value={show}
          onChange={setShow}
          options={[
            { value: "both", label: "Both" },
            { value: "kill", label: "Kills" },
            { value: "death", label: "Deaths" },
          ]}
        />
      }
      legend={
        <>
          <LegendItem color="var(--s1)" label="Kill" shape="circle" />
          <span className="inline-flex items-center gap-1.5">
            <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden>
              <path d="M1.5 1.5 L8.5 8.5 M8.5 1.5 L1.5 8.5" stroke="var(--s2)" strokeWidth="2.5" strokeLinecap="round" />
            </svg>
            Death
          </span>
        </>
      }
      table={{
        columns: ["Kind", "X", "Y"],
        rows: visible.slice(0, 500).map((p) => [p.kind, p.x, p.y]),
      }}
    >
      <div className="mx-auto w-full max-w-[520px] px-2">
        <svg viewBox={`0 0 ${size} ${size}`} className="block w-full rounded-lg" role="img" aria-label={title}>
          <image href={MAP_IMAGE} width={size} height={size} opacity={0.55} />
          {visible.map((p) => {
            const { cx, cy } = toSvg(p.x, p.y);
            const handlers = {
              onPointerMove: (e: PointerEvent) => tip.show(e, p.tooltip),
              onPointerLeave: tip.hide,
            };
            return p.kind === "kill" ? (
              <g key={p.key} {...handlers}>
                <circle cx={cx} cy={cy} r={12} fill="transparent" />
                <circle cx={cx} cy={cy} r={dense ? 3.5 : 5} fill="var(--s1)" stroke="var(--surface)" strokeWidth={dense ? 1 : 2} opacity={dense ? 0.75 : 1} />
              </g>
            ) : (
              <g key={p.key} {...handlers} opacity={dense ? 0.75 : 1}>
                <circle cx={cx} cy={cy} r={12} fill="transparent" />
                <path d={`M${cx - 4},${cy - 4} L${cx + 4},${cy + 4} M${cx + 4},${cy - 4} L${cx - 4},${cy + 4}`} stroke="var(--surface)" strokeWidth={dense ? 3.5 : 5} strokeLinecap="round" />
                <path d={`M${cx - 4},${cy - 4} L${cx + 4},${cy + 4} M${cx + 4},${cy - 4} L${cx - 4},${cy + 4}`} stroke="var(--s2)" strokeWidth={dense ? 2 : 2.5} strokeLinecap="round" />
              </g>
            );
          })}
        </svg>
      </div>
      {tip.node}
    </ChartCard>
  );
}

export const mapTime = (ms: number) => clock(ms / 1000);
