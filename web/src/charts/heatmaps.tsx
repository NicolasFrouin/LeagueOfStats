import { useMemo, useState } from "react";
import { Segmented } from "../components/ui.tsx";
import { useT } from "../i18n/index.tsx";
import { date, hourOfDay, int, monthName, pct, weekdays } from "../lib/format.ts";
import { ChartCard, diverging, sequential, TooltipBox, useHoverTip } from "./kit.tsx";

type Cell = { games: number; wins: number };

export function HourHeatmap({ grid, stale }: { grid: Cell[][]; stale?: boolean }) {
  const t = useT();
  const WEEKDAYS = weekdays();
  const [mode, setMode] = useState<"games" | "winRate">("games");
  const tip = useHoverTip();
  const max = Math.max(1, ...grid.flat().map((c) => c.games));
  const MIN_FOR_RATE = 3;

  return (
    <ChartCard
      title={t.charts.whenTitle}
      subtitle={mode === "games" ? t.charts.whenGames : t.charts.whenWinRate(MIN_FOR_RATE)}
      stale={stale}
      actions={
        <Segmented
          label={t.charts.heatmapValue}
          value={mode}
          onChange={setMode}
          options={[
            { value: "games", label: t.charts.games },
            { value: "winRate", label: t.common.winRate },
          ]}
        />
      }
      table={{
        columns: [t.common.day, ...Array.from({ length: 24 }, (_, h) => t.charts.hourColumn(h))],
        rows: grid.map((row, d) => [WEEKDAYS[d], ...row.map((c) => (mode === "games" ? c.games : c.games ? pct(c.wins / c.games) : "–"))]),
      }}
    >
      <div className="overflow-x-auto px-2">
        <div className="grid min-w-[520px] gap-[2px]" style={{ gridTemplateColumns: "32px repeat(24, minmax(0, 1fr))" }}>
          {grid.map((row, d) => (
            <div key={d} className="contents">
              <div className="pr-1 text-right text-[11px] leading-[18px] text-ink-2">{WEEKDAYS[d]}</div>
              {row.map((c, h) => {
                const rate = c.games >= MIN_FOR_RATE ? c.wins / c.games : null;
                const bg = mode === "games" ? sequential(c.games / max) : rate === null ? "var(--surface-2)" : diverging(rate);
                return (
                  <div
                    key={h}
                    tabIndex={0}
                    className="h-[18px] rounded-[3px] outline-none hover:ring-2 hover:ring-ink-2 focus-visible:ring-2 focus-visible:ring-accent"
                    style={{ background: bg }}
                    onPointerMove={(e) =>
                      tip.show(e, <TooltipBox title={`${WEEKDAYS[d]} ${hourOfDay(h)}–${hourOfDay((h + 1) % 24)}`} rows={[{ key: "g", label: t.charts.gamesLower, value: int(c.games) }, { key: "w", label: t.charts.winRateLower, value: c.games ? pct(c.wins / c.games) : "–" }]} />)
                    }
                    onFocus={(e) => tip.showAt(e.currentTarget, <TooltipBox title={`${WEEKDAYS[d]} ${hourOfDay(h)}`} rows={[{ key: "g", label: t.charts.gamesLower, value: int(c.games) }]} />)}
                    onPointerLeave={tip.hide}
                    onBlur={tip.hide}
                  />
                );
              })}
            </div>
          ))}
          <div />
          {Array.from({ length: 24 }, (_, h) => (
            <div key={h} className="text-center text-[10px] text-ink-3">
              {h % 3 === 0 ? h : ""}
            </div>
          ))}
        </div>
        <ScaleLegend mode={mode} max={max} />
      </div>
      {tip.node}
    </ChartCard>
  );
}

function ScaleLegend({ mode, max }: { mode: "games" | "winRate"; max: number }) {
  const t = useT();
  const steps = [0, 0.25, 0.5, 0.75, 1];
  return (
    <div className="mt-3 flex items-center gap-2 text-[11px] text-ink-2">
      <span>{mode === "games" ? "0" : `≤${pct(0.25)}`}</span>
      <div className="flex gap-[2px]">
        {steps.map((s) => (
          <span key={s} className="h-2.5 w-6 rounded-[2px]" style={{ background: mode === "games" ? sequential(s === 0 ? 0.0001 : s) : diverging(0.25 + s * 0.5) }} />
        ))}
      </div>
      <span>{mode === "games" ? t.charts.maxGames(max) : `≥${pct(0.75)}`}</span>
    </div>
  );
}

/** One year of days, GitHub-style, Monday first. */
export function CalendarHeatmap({ days, stale }: { days: Map<number, { games: number; wins: number; seconds: number }>; stale?: boolean }) {
  const t = useT();
  const WEEKDAYS = weekdays();
  const tip = useHoverTip();
  const { weeks, max, months } = useMemo(() => {
    const end = new Date();
    end.setHours(0, 0, 0, 0);
    const start = new Date(end);
    start.setDate(start.getDate() - 7 * 52 - ((start.getDay() + 6) % 7));
    const weeks: { t: number; games: number; wins: number; seconds: number; future: boolean }[][] = [];
    const months: { index: number; label: string }[] = [];
    for (const d = new Date(start); d <= end || weeks.at(-1)!.length < 7; d.setDate(d.getDate() + 1)) {
      if ((d.getDay() + 6) % 7 === 0) weeks.push([]);
      const t = d.getTime();
      const day = days.get(t);
      weeks.at(-1)!.push({ t, games: day?.games ?? 0, wins: day?.wins ?? 0, seconds: day?.seconds ?? 0, future: d > end });
      if (d.getDate() === 1) months.push({ index: weeks.length - 1, label: monthName(d.getTime()) });
    }
    return { weeks, max: Math.max(1, ...[...days.values()].map((v) => v.games)), months };
  }, [days]);

  const total = [...days.values()].reduce((s, d) => s + d.games, 0);
  return (
    <ChartCard
      title={t.charts.calendarTitle}
      subtitle={t.charts.calendarSubtitle(total)}
      stale={stale}
      table={{
        columns: [t.common.day, t.charts.games, t.charts.winsLegend],
        rows: [...days.entries()].sort((a, b) => b[0] - a[0]).map(([t, d]) => [date(t), d.games, d.wins]),
      }}
    >
      <div className="overflow-x-auto px-2">
        <div className="inline-flex flex-col gap-1">
          <div className="relative h-3 text-[10px] text-ink-3">
            {months.map((m) => (
              <span key={`${m.index}-${m.label}`} className="absolute" style={{ left: 28 + m.index * 14 }}>
                {m.label}
              </span>
            ))}
          </div>
          <div className="flex gap-[2px]">
            <div className="flex w-[26px] flex-col gap-[2px] text-[10px] leading-[12px] text-ink-3">
              {WEEKDAYS.map((d, i) => (
                <span key={d} className="h-3">{i % 2 === 0 ? d : ""}</span>
              ))}
            </div>
            {weeks.map((week, w) => (
              <div key={w} className="flex flex-col gap-[2px]">
                {week.map((day) => (
                  <div
                    key={day.t}
                    tabIndex={day.future ? -1 : 0}
                    className="size-3 rounded-[2px] outline-none hover:ring-1 hover:ring-ink-2 focus-visible:ring-2 focus-visible:ring-accent"
                    style={{ background: day.future ? "transparent" : sequential(day.games / max) }}
                    onPointerMove={(e) =>
                      !day.future &&
                      tip.show(e, <TooltipBox title={date(day.t)} rows={[{ key: "g", label: t.charts.gamesLower, value: day.games }, { key: "w", label: t.charts.winsLower, value: day.wins }]} />)
                    }
                    onFocus={(e) => tip.showAt(e.currentTarget, <TooltipBox title={date(day.t)} rows={[{ key: "g", label: t.charts.gamesLower, value: day.games }]} />)}
                    onPointerLeave={tip.hide}
                    onBlur={tip.hide}
                  />
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
      {tip.node}
    </ChartCard>
  );
}
