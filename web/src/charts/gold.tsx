import clsx from "clsx";
import { Pin, X } from "lucide-react";
import { useId, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { Area, AreaChart, CartesianGrid, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useT } from "../i18n/index.tsx";
import { clock, compact, signed } from "../lib/format.ts";
import { axisProps, ChartCard, gridProps, LegendItem, PointerTip, TooltipBox, yAxisProps } from "./kit.tsx";
import { useMinuteZoom } from "./match.tsx";

/** Something a team did, under the minute whose gold it counts in. */
export interface GameEvent {
  key: string;
  minute: number;
  /** Done by the shown player's team. */
  ally: boolean;
}

/**
 * The minute a game's chart, map and objectives show: the one pointed at, else the one kept by a click; null is the whole
 * game. While one is kept, the chart no longer points: only a click moves it.
 */
export interface GameMinute {
  at: number | null;
  kept: number | null;
  point: (minute: number | null) => void;
  keep: (minute: number | null) => void;
}

export function useGameMinute(): GameMinute {
  const [pointed, point] = useState<number | null>(null);
  const [kept, keep] = useState<number | null>(null);
  return { at: pointed ?? kept, kept, point, keep };
}

/** Room the chart leaves on each side of its plot, so that the strips under it line up with its minutes. */
const LEFT = 48;
const RIGHT = 12;
const across = (share: number) => `calc(${LEFT}px + (100% - ${LEFT + RIGHT}px) * ${share})`;

/**
 * Gold lead of the given team over time: above zero in the diverging blue, below in red. With `events`, a strip per team
 * under it has a dot for each minute with kills or objectives, larger for more, and pointing anywhere sets the minute the
 * rest of the page shows. A click (or a tap, or the arrow keys) keeps it.
 */
export function GoldDiffChart({
  points,
  team,
  duration,
  events,
  story,
  minute,
  hint = null,
  className,
}: {
  points: { minute: number; diff: number }[];
  team: number;
  /** In seconds: the last point is the end of the game rather than a full minute. */
  duration: number;
  events?: GameEvent[];
  /** What happened in a minute, told under its gold in the tooltip. */
  story?: (minute: number) => ReactNode;
  minute: GameMinute;
  /** A minute to mark without showing it, such as the one of the kill under the pointer on the map. */
  hint?: number | null;
  className?: string;
}) {
  const t = useT();
  const id = useId().replace(/:/g, "");
  const all = points.map((p) => ({ minute: p.minute, diff: team === 100 ? p.diff : -p.diff }));
  const end = all.at(-1)?.minute ?? 0;
  const { data, domain, zoom, handlers, area } = useMinuteZoom(all);
  const max = Math.max(0, ...data.map((d) => d.diff));
  const min = Math.min(0, ...data.map((d) => d.diff));
  const offset = max - min === 0 ? 0.5 : max / (max - min);
  const from = data[0]?.minute ?? 0;
  const to = data.at(-1)?.minute ?? 0;
  const shareOf = (m: number) => (to === from ? 0.5 : (m - from) / (to - from));
  const time = (m: number) => (m === end ? clock(duration) : clock(m * 60));

  const box = useRef<HTMLDivElement>(null);
  const press = useRef<{ minute: number; mouse: boolean; dragged: boolean } | null>(null);
  /** What was kept before the first click of a double one. */
  const before = useRef<number | null>(null);
  const [tip, setTip] = useState<{ minute: number; x: number; y: number; right: number } | null>(null);

  const minuteUnder = (clientX: number) => {
    const r = box.current!.getBoundingClientRect();
    const share = (clientX - r.left - LEFT) / (r.width - LEFT - RIGHT);
    return Math.round(from + Math.max(0, Math.min(1, share)) * (to - from));
  };
  const follow = (e: PointerEvent) => {
    const m = minuteUnder(e.clientX);
    if (e.pointerType !== "mouse") minute.keep(m);
    else if (minute.kept === null) minute.point(m);
    if (tip?.minute === m) return;
    const r = box.current!.getBoundingClientRect();
    setTip({ minute: m, x: r.left + LEFT + shareOf(m) * (r.width - LEFT - RIGHT), y: r.top + r.height * 0.6, right: r.right });
  };
  const leave = () => {
    minute.point(null);
    setTip(null);
  };
  const click = (e: MouseEvent) => {
    // A drag zooms in, and a finger already chose its minute.
    if (!press.current?.mouse || press.current.dragged) return;
    // The second click of a double one: it zooms back out when zoomed in, and must not let go of the minute otherwise.
    if (e.detail > 1) {
      if (zoom.zoomed) minute.keep(before.current);
      return;
    }
    const m = minuteUnder(e.clientX);
    const release = minute.kept === m;
    before.current = minute.kept;
    minute.keep(release ? null : m);
    minute.point(release ? m : null);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const now = minute.kept ?? to;
    const next = { ArrowLeft: now - 1, ArrowRight: now + 1, Home: from, End: to }[e.key];
    if (e.key === "Escape") minute.keep(null);
    else if (next === undefined) return;
    else minute.keep(Math.max(from, Math.min(to, next)));
    e.preventDefault();
  };

  const of = (m: number) => (events ?? []).filter((e) => e.minute === m);
  const lead = (m: number) => all.find((d) => d.minute === m)?.diff ?? 0;
  const marked = minute.at ?? hint;
  const inSight = (m: number | null) => (m !== null && m >= from && m <= to ? m : null);
  const line = inSight(marked);
  // While a minute is kept, the one pointed at is only a second, lighter line.
  const second = minute.kept === null ? null : inSight(tip?.minute ?? hint);
  const kept = inSight(minute.kept);
  const sign = (diff: number) => (diff >= 0 ? "var(--div-pos)" : "var(--div-neg)");

  const tooltip = () => {
    if (!tip) return null;
    const diff = lead(tip.minute);
    return (
      <PointerTip x={tip.x} y={tip.y} right={tip.right}>
        <TooltipBox
          title={time(tip.minute)}
          rows={[{ key: "gold", color: sign(diff), label: diff >= 0 ? t.charts.goldAhead : t.charts.goldBehind, value: signed(diff) }]}
          footer={events && of(tip.minute).length > 0 ? story?.(tip.minute) : undefined}
        />
      </PointerTip>
    );
  };

  return (
    <ChartCard
      title={t.charts.goldTitle}
      subtitle={t.charts.goldSubtitle(signed(all.at(-1)?.diff ?? 0))}
      className={className}
      legend={
        <>
          <LegendItem color="var(--div-pos)" label={t.charts.ahead} />
          <LegendItem color="var(--div-neg)" label={t.charts.behind} />
        </>
      }
      table={{
        columns: [t.common.minute, t.charts.goldLead, ...(events ? [t.overview.strip(t.common.yourTeam), t.overview.strip(t.common.enemyTeam)] : [])],
        rows: all.map((d) => [d.minute, signed(d.diff), ...(events ? [of(d.minute).filter((e) => e.ally).length, of(d.minute).filter((e) => !e.ally).length] : [])]),
      }}
      zoom={zoom}
    >
      <div className="relative h-full">
        <div
          ref={box}
          role="slider"
          tabIndex={0}
          aria-label={t.overview.slider}
          aria-valuemin={from}
          aria-valuemax={to}
          aria-valuenow={minute.at ?? to}
          aria-valuetext={`${time(minute.at ?? to)}, ${signed(lead(minute.at ?? to))}`}
          onKeyDown={onKeyDown}
          onPointerDown={(e) => {
            press.current = { minute: minuteUnder(e.clientX), mouse: e.pointerType === "mouse", dragged: false };
            if (e.pointerType !== "mouse") follow(e);
          }}
          // Before the chart zooms on what was dragged across, which changes the minute under the pointer.
          onPointerUp={(e) => {
            if (press.current) press.current.dragged = minuteUnder(e.clientX) !== press.current.minute;
          }}
          onPointerMove={follow}
          onPointerLeave={leave}
          onPointerCancel={leave}
          onClick={click}
          className="relative flex h-full touch-pan-y flex-col rounded-lg"
        >
          <div className="relative min-h-55 flex-1">
            <div className="absolute inset-0">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data} margin={{ top: 8, right: RIGHT, left: 0, bottom: 0 }} accessibilityLayer={false} {...handlers}>
                  <defs>
                    <linearGradient id={`fill-${id}`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset={0} stopColor="var(--div-pos)" stopOpacity={0.2} />
                      <stop offset={offset} stopColor="var(--div-pos)" stopOpacity={0.2} />
                      <stop offset={offset} stopColor="var(--div-neg)" stopOpacity={0.2} />
                      <stop offset={1} stopColor="var(--div-neg)" stopOpacity={0.2} />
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
                  <YAxis {...yAxisProps} width={LEFT} tickFormatter={(v) => compact(v)} />
                  <ReferenceLine y={0} stroke="var(--axis)" />
                  {area}
                  {/* Only for the dragging handlers, which read its state: the text is in the tooltip below. */}
                  <Tooltip cursor={false} content={() => null} />
                  <Area
                    type="linear"
                    dataKey="diff"
                    stroke={`url(#stroke-${id})`}
                    strokeWidth={2}
                    fill={`url(#fill-${id})`}
                    dot={({ key, cx, cy, payload }) => <circle key={key} cx={cx} cy={cy} r={2.75} fill={sign((payload as { diff: number }).diff)} stroke="var(--surface)" strokeWidth={1} />}
                    activeDot={false}
                    isAnimationActive={false}
                    baseValue={0}
                  />
                  {line !== null && <ReferenceDot x={line} y={lead(line)} r={5} fill={sign(lead(line))} stroke="var(--surface)" strokeWidth={2} />}
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
          {events && [true, false].map((ally) => <Strip key={String(ally)} ally={ally} events={events} from={from} to={to} shareOf={shareOf} at={minute.at} />)}
          {second !== null && second !== line && <span aria-hidden className="pointer-events-none absolute inset-y-0 border-l border-dashed border-ink-3" style={{ left: across(shareOf(second)) }} />}
          {line !== null && <span aria-hidden className={clsx("pointer-events-none absolute inset-y-0 -translate-x-1/2", line === kept ? "w-0.5 bg-accent" : "w-px bg-ink-3")} style={{ left: across(shareOf(line)) }} />}
        </div>
        {kept !== null && (
          <button
            type="button"
            onClick={() => minute.keep(null)}
            aria-label={t.overview.wholeGame}
            title={t.overview.wholeGame}
            className="tnum absolute top-0 flex -translate-x-1/2 items-center gap-1 rounded-md bg-accent px-1.5 py-0.5 text-xs font-semibold text-white"
            style={{ left: `clamp(2.5rem, ${across(shareOf(kept))}, calc(100% - 2.25rem))` }}
          >
            <Pin aria-hidden size={11} />
            {time(kept)}
            <X aria-hidden size={12} />
          </button>
        )}
      </div>
      {tooltip()}
    </ChartCard>
  );
}

/** One team's kills and objectives, minute by minute; the minutes still to come fade when one is shown. */
function Strip({ ally, events, from, to, shareOf, at }: { ally: boolean; events: GameEvent[]; from: number; to: number; shareOf: (m: number) => number; at: number | null }) {
  const t = useT();
  const color = ally ? "var(--div-pos)" : "var(--div-neg)";
  const counts = new Map<number, number>();
  for (const e of events) if (e.ally === ally && e.minute >= from && e.minute <= to) counts.set(e.minute, (counts.get(e.minute) ?? 0) + 1);
  return (
    <div aria-hidden className="relative mt-1.5 h-12 shrink-0 rounded" style={{ background: `linear-gradient(to bottom, color-mix(in oklab, ${color} 18%, transparent), transparent)` }}>
      <span className="absolute top-1 left-2 text-[11px] text-ink-2">{t.overview.strip(ally ? t.common.yourTeam : t.common.enemyTeam)}</span>
      {[...counts].map(([m, n]) => {
        // The area says how many; a quiet minute stays large enough to be seen.
        const size = Math.min(20, 6 * Math.sqrt(n));
        return (
          <span
            key={m}
            className={clsx("absolute top-8 -translate-1/2 rounded-full transition-opacity", at !== null && m > at && "opacity-25")}
            style={{ left: across(shareOf(m)), width: size, height: size, background: color, boxShadow: m === at ? "0 0 0 2px var(--surface), 0 0 0 3.5px var(--ink)" : "0 0 0 1px var(--surface)" }}
          />
        );
      })}
    </div>
  );
}
