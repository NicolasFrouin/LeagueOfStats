import { useId, useMemo, useState, type PointerEvent, type ReactNode } from "react";
import { Area, AreaChart, CartesianGrid, Line, LineChart, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { TooltipContentProps } from "recharts";
import { Segmented } from "../components/ui.tsx";
import { useT } from "../i18n/index.tsx";
import { MAP_BOUNDS, MAP_HEX_RADIUS, MAP_SIZE, toMapPixels, type HexBin } from "@los/shared";
import { MAP_IMAGE } from "../lib/ddragon.ts";
import { clock, compact, int, pct, signed } from "../lib/format.ts";
import { hexbin, hexPath } from "../lib/hexbin.ts";
import clsx from "clsx";
import { activeDot, axisProps, ChartCard, cursorLine, gridProps, LegendItem, TooltipBox, useHoverTip, useZoomDrag, yAxisProps, zoomArea } from "./kit.tsx";

/** Zooming a match chart only narrows that chart, to the minutes dragged across. */
function useMinuteZoom<T extends { minute: number }>(all: T[]) {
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

/** Gold lead of the given team over time: above zero in the diverging blue, below in red. */
export function GoldDiffChart({ points, team }: { points: { minute: number; diff: number }[]; team: number }) {
  const t = useT();
  const id = useId().replace(/:/g, "");
  const all = points.map((p) => ({ minute: p.minute, diff: team === 100 ? p.diff : -p.diff }));
  const final = all.at(-1)?.diff ?? 0;
  const { data, domain, zoom, handlers, area } = useMinuteZoom(all);
  const max = Math.max(0, ...data.map((d) => d.diff));
  const min = Math.min(0, ...data.map((d) => d.diff));
  const offset = max - min === 0 ? 0.5 : max / (max - min);

  return (
    <ChartCard
      title={t.charts.goldTitle}
      subtitle={t.charts.goldSubtitle(signed(final))}
      legend={
        <>
          <LegendItem color="var(--div-pos)" label={t.charts.ahead} />
          <LegendItem color="var(--div-neg)" label={t.charts.behind} />
        </>
      }
      table={{ columns: [t.common.minute, t.charts.goldLead], rows: all.map((d) => [d.minute, signed(d.diff)]) }}
      zoom={zoom}
    >
      <ResponsiveContainer width="100%" height={220}>
        <AreaChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }} {...handlers}>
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
          <XAxis dataKey="minute" type="number" domain={domain} allowDataOverflow {...axisProps} tickFormatter={(m) => `${m}'`} />
          <YAxis {...yAxisProps} width={48} tickFormatter={(v) => compact(v)} />
          <ReferenceLine y={0} stroke="var(--axis)" />
          {area}
          <Tooltip
            cursor={cursorLine}
            content={(p: TooltipContentProps) => {
              const d = p.payload?.[0]?.payload as { minute: number; diff: number } | undefined;
              if (!p.active || !d) return null;
              return <TooltipBox title={t.charts.minuteN(d.minute)} rows={[{ key: "d", color: d.diff >= 0 ? "var(--div-pos)" : "var(--div-neg)", label: d.diff >= 0 ? t.charts.goldAhead : t.charts.goldBehind, value: signed(d.diff) }]} />;
            }}
          />
          <Area type="monotone" dataKey="diff" stroke={`url(#stroke-${id})`} strokeWidth={2} fill={`url(#fill-${id})`} activeDot={activeDot} isAnimationActive={false} baseValue={0} />
        </AreaChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

type Frame = { minute: number; gold: number; cs: number; xp: number; level: number };
type LaneMetric = "gold" | "cs" | "xp";

/** One player against their lane opponent, minute by minute. */
export function LaneChart({ me, opponent, meLabel, opponentLabel }: { me: Frame[]; opponent: Frame[] | null; meLabel: string; opponentLabel: string }) {
  const t = useT();
  const METRICS = t.charts.laneMetrics;
  const [metric, setMetric] = useState<LaneMetric>("gold");
  const all = me.map((f, i) => ({ minute: f.minute, me: f[metric], opp: opponent?.[i]?.[metric] ?? null }));
  const { data, domain, zoom, handlers, area } = useMinuteZoom(all);
  return (
    <ChartCard
      title={opponent ? t.charts.laneTitle : t.charts.overTheGame}
      subtitle={t.charts.perMinuteOf(METRICS[metric])}
      actions={<Segmented label={t.common.metric} value={metric} onChange={setMetric} options={(["gold", "cs", "xp"] as const).map((value) => ({ value, label: METRICS[value] }))} />}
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

export interface MapPoint {
  key: string;
  x: number;
  y: number;
  kind: "kill" | "death";
  tooltip: ReactNode;
}

/** A place to point out on the map, such as the objective under the pointer in the match page's list. */
export interface MapHighlight {
  x: number;
  y: number;
  label: string;
  /** Taken by the focused player's team: drawn in the same blue as the list's dot, red otherwise. */
  ally: boolean;
}

/** From this many points, the map starts grouped in zones; a single game stays as points. */
const GROUP_FROM = 60;
const VIEW_KEY = "los.mapView";

function storedView(): "zones" | "points" | null {
  try {
    const v = localStorage.getItem(VIEW_KEY);
    return v === "zones" || v === "points" ? v : null;
  } catch {
    return null;
  }
}

/** A zone's color counts this many extra kills and deaths each, so a lone kill is no pattern: it stays near gray. */
const PRIOR = 3;

/**
 * Share of kills in a zone, from the deaths orange through gray to the kills blue (the colors of the points), full at
 * 25 % and 75 %.
 */
function zoneColor(kills: number, deaths: number) {
  const share = (kills + PRIOR) / (kills + deaths + 2 * PRIOR);
  const t = Math.max(-1, Math.min(1, (share - 0.5) / 0.25));
  return `color-mix(in oklab, var(${t >= 0 ? "--s1" : "--s2"}) ${Math.round(Math.abs(t) * 100)}%, var(--div-mid))`;
}

/**
 * Kills and deaths on the Summoner's Rift minimap: grouped in hexagonal zones (size for how many, color for the share of
 * kills), or one mark per event (blue dots, orange crosses). The zones and totals come from the server when it counted
 * more events than `points` holds (the newest ones); otherwise they are grouped here from the points.
 */
export function MapPlot({
  points,
  zones: counted,
  totals,
  title,
  subtitle,
  stale,
  highlight,
}: {
  points: MapPoint[];
  zones?: HexBin[];
  totals?: { kills: number; deaths: number };
  title?: string;
  subtitle?: ReactNode;
  stale?: boolean;
  highlight?: MapHighlight | null;
}) {
  const t = useT();
  const [show, setShow] = useState<"both" | "kill" | "death">("both");
  const kills = totals?.kills ?? points.filter((p) => p.kind === "kill").length;
  const deaths = totals?.deaths ?? points.length - kills;
  // Chosen here, or else from the data, which may arrive after the first render: a few points stay points.
  const [choice, setChoice] = useState<"zones" | "points" | null>(null);
  const view = choice ?? (kills + deaths > GROUP_FROM ? (storedView() ?? "zones") : "points");
  const setView = (v: "zones" | "points") => {
    setChoice(v);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {
      // A private window: the choice lasts until the page closes.
    }
  };
  const tip = useHoverTip();
  const size = MAP_SIZE;
  const toSvg = (x: number, y: number) => {
    const p = toMapPixels(x, y);
    return { cx: p.x, cy: p.y };
  };
  const toGame = (cx: number, cy: number) => ({
    x: Math.round((MAP_BOUNDS.minX + (cx / size) * (MAP_BOUNDS.maxX - MAP_BOUNDS.minX)) / 100) * 100,
    y: Math.round((MAP_BOUNDS.minY + ((size - cy) / size) * (MAP_BOUNDS.maxY - MAP_BOUNDS.minY)) / 100) * 100,
  });
  const visible = useMemo(() => points.filter((p) => show === "both" || p.kind === show), [points, show]);
  const zones = useMemo(() => {
    if (view !== "zones") return [];
    const bins = counted
      ? counted.map((z) => ({ ...z, kills: show === "death" ? 0 : z.kills, deaths: show === "kill" ? 0 : z.deaths })).filter((z) => z.kills + z.deaths > 0)
      : hexbin(
          visible.map((p) => {
            const { cx, cy } = toSvg(p.x, p.y);
            return { x: cx, y: cy, kind: p.kind };
          }),
          MAP_HEX_RADIUS,
        );
    return bins.sort((a, b) => b.kills + b.deaths - (a.kills + a.deaths));
  }, [visible, view, counted, show]);
  const maxZone = Math.max(1, ...zones.map((z) => z.kills + z.deaths));
  // The points view may hold only the newest of the events counted.
  const shownTotal = show === "both" ? kills + deaths : show === "kill" ? kills : deaths;
  const dense = visible.length > 300;

  const zoneTip = (z: (typeof zones)[number]) => (
    <TooltipBox
      title={t.charts.zone}
      rows={[
        ...(show !== "death" ? [{ key: "k", color: "var(--s1)", shape: "square" as const, label: t.common.kills, value: int(z.kills) }] : []),
        ...(show !== "kill" ? [{ key: "d", color: "var(--s2)", shape: "square" as const, label: t.common.deaths, value: int(z.deaths) }] : []),
      ]}
      footer={show === "both" ? t.charts.killShare(pct(z.kills / (z.kills + z.deaths))) : undefined}
    />
  );

  const viewToggle = (
    <span className="mr-2">
      <Segmented
        label={t.charts.mapView}
        value={view}
        onChange={setView}
        options={[
          { value: "zones", label: t.charts.zones },
          { value: "points", label: t.charts.points },
        ]}
      />
    </span>
  );

  return (
    <ChartCard
      title={title ?? t.charts.mapTitle}
      subtitle={subtitle ?? t.charts.mapSubtitle(kills, deaths)}
      stale={stale}
      actions={
        <Segmented
          label={t.charts.show}
          value={show}
          onChange={setShow}
          options={[
            { value: "both", label: t.common.both },
            { value: "kill", label: t.common.kills },
            { value: "death", label: t.common.deaths },
          ]}
        />
      }
      legend={
        view === "zones" ? (
          <>
            {viewToggle}
            {show === "both" ? (
              <span className="inline-flex items-center gap-1.5">
                {t.charts.moreDeaths}
                <span className="h-2 w-16 rounded-full" style={{ background: "linear-gradient(90deg, var(--s2), var(--div-mid), var(--s1))" }} aria-hidden />
                {t.charts.moreKills}
              </span>
            ) : (
              <LegendItem color={show === "kill" ? "var(--s1)" : "var(--s2)"} label={show === "kill" ? t.common.kills : t.common.deaths} shape="square" />
            )}
            <span className="text-ink-3">{show === "both" ? t.charts.sizeEvents : show === "kill" ? t.charts.sizeKills : t.charts.sizeDeaths}</span>
          </>
        ) : (
          <>
            {viewToggle}
            <LegendItem color="var(--s1)" label={t.common.kill} shape="circle" />
            <span className="inline-flex items-center gap-1.5">
              <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden>
                <path d="M1.5 1.5 L8.5 8.5 M8.5 1.5 L1.5 8.5" stroke="var(--s2)" strokeWidth="2.5" strokeLinecap="round" />
              </svg>
              {t.common.death}
            </span>
            {visible.length < shownTotal && <span className="text-ink-3">{t.charts.newestPoints(int(visible.length), int(shownTotal))}</span>}
          </>
        )
      }
      table={
        view === "zones"
          ? {
              columns: [t.charts.zone, ...(show !== "death" ? [t.common.kills] : []), ...(show !== "kill" ? [t.common.deaths] : [])],
              rows: zones.map((z) => {
                const g = toGame(z.x, z.y);
                return [t.charts.zoneAt(int(g.x), int(g.y)), ...(show !== "death" ? [z.kills] : []), ...(show !== "kill" ? [z.deaths] : [])];
              }),
            }
          : {
              columns: [t.charts.kind, "X", "Y"],
              rows: visible.slice(0, 500).map((p) => [p.kind === "kill" ? t.common.kill : t.common.death, p.x, p.y]),
            }
      }
    >
      <div className="mx-auto w-full max-w-[520px] px-2">
        <svg viewBox={`0 0 ${size} ${size}`} className="block w-full rounded-lg" role="img" aria-label={title ?? t.charts.mapTitle}>
          <image href={MAP_IMAGE} width={size} height={size} opacity={0.55} />
          <g opacity={highlight ? 0.3 : 1}>
            {view === "zones"
              ? zones.map((z) => {
                  const total = z.kills + z.deaths;
                  const fill = show === "both" ? zoneColor(z.kills, z.deaths) : show === "kill" ? "var(--s1)" : "var(--s2)";
                  return (
                    <g key={z.key} onPointerMove={(e: PointerEvent) => tip.show(e, zoneTip(z))} onPointerLeave={tip.hide}>
                      <path d={hexPath(z.x, z.y, MAP_HEX_RADIUS)} fill="transparent" />
                      <path
                        d={hexPath(z.x, z.y, MAP_HEX_RADIUS * (0.4 + 0.55 * Math.sqrt(total / maxZone)))}
                        fill={fill}
                        stroke="var(--surface)"
                        strokeWidth={1.5}
                        opacity={0.6 + 0.35 * Math.sqrt(total / maxZone)}
                      />
                    </g>
                  );
                })
              : visible.map((p) => {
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
          </g>
          {highlight && <HighlightMark {...highlight} {...toSvg(highlight.x, highlight.y)} size={size} />}
        </svg>
      </div>
      {tip.node}
    </ChartCard>
  );
}

function HighlightMark({ cx, cy, label, ally, size }: { cx: number; cy: number; label: string; ally: boolean; size: number }) {
  const color = ally ? "var(--div-pos)" : "var(--div-neg)";
  const labelY = cy < 44 ? cy + 34 : cy - 26;
  const labelX = Math.max(70, Math.min(size - 70, cx));
  return (
    <g pointerEvents="none">
      <circle cx={cx} cy={cy} r={15} fill="none" stroke="var(--surface)" strokeWidth={6} />
      <circle cx={cx} cy={cy} r={15} fill="none" stroke={color} strokeWidth={2.5} />
      <circle cx={cx} cy={cy} r={5} fill={color} stroke="var(--surface)" strokeWidth={2} />
      <text x={labelX} y={labelY} textAnchor="middle" fontSize={14} fontWeight={600} fill="var(--ink)" stroke="var(--surface)" strokeWidth={4} paintOrder="stroke" strokeLinejoin="round">
        {label}
      </text>
    </g>
  );
}

export const mapTime = (ms: number) => clock(ms / 1000);

export interface DamageRow {
  key: string;
  /** Champion icon and name. */
  label: ReactNode;
  name: string;
  focus: boolean;
  /** First row of the second team. */
  newTeam: boolean;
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
            <div
              key={r.key}
              className={clsx("grid grid-cols-[minmax(0,10rem)_1fr_3rem] items-center gap-3 rounded-md px-2 py-1", r.focus && "bg-accent-soft", r.newTeam && "mt-2 border-t border-line pt-2")}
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
          );
        })}
      </div>
      {tip.node}
    </ChartCard>
  );
}
