import clsx from "clsx";
import { Table2, BarChart3 } from "lucide-react";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Card, CardHeader } from "../components/ui.tsx";
import { useT } from "../i18n/index.tsx";

/** Shared Recharts chrome: hairline solid grid, recessive axes, ticks in the secondary ink. */
export const axisTick = { fill: "var(--ink-2)", fontSize: 11 };
export const axisProps = {
  tick: axisTick,
  tickLine: false,
  axisLine: { stroke: "var(--axis)" },
} as const;
export const yAxisProps = { tick: axisTick, tickLine: false, axisLine: false, width: 40 } as const;
export const gridProps = { stroke: "var(--grid)", strokeDasharray: undefined, vertical: false } as const;
export const cursorLine = { stroke: "var(--axis)", strokeWidth: 1 };
export const activeDot = { r: 4, stroke: "var(--surface)", strokeWidth: 2 };

export interface TooltipRow {
  key: string;
  color?: string;
  /** Short line key for lines, square for bars. */
  shape?: "line" | "square";
  dashed?: boolean;
  label: ReactNode;
  value: ReactNode;
}

/** Values lead, names follow; series keyed with a short stroke of their color. */
export function TooltipBox({ title, rows, footer }: { title?: ReactNode; rows: TooltipRow[]; footer?: ReactNode }) {
  return (
    <div className="pointer-events-none min-w-36 rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow-lg">
      {title && <div className="mb-1 text-ink-2">{title}</div>}
      <div className="space-y-0.5">
        {rows.map((r) => (
          <div key={r.key} className="flex items-center gap-2">
            {r.color &&
              (r.dashed ? (
                <span className="w-3 shrink-0 border-t-2 border-dashed" style={{ borderColor: r.color }} />
              ) : (
                <span className={clsx("shrink-0", r.shape === "square" ? "size-2 rounded-sm" : "h-0.5 w-3 rounded-full")} style={{ background: r.color }} />
              ))}
            <span className="tnum font-semibold text-ink">{r.value}</span>
            <span className="text-ink-2">{r.label}</span>
          </div>
        ))}
      </div>
      {footer && <div className="mt-1 text-ink-2">{footer}</div>}
    </div>
  );
}

export interface TableView {
  columns: string[];
  rows: (string | number)[][];
}

/** Every chart has a table twin, one click away. */
export function ChartCard({
  title,
  subtitle,
  table,
  actions,
  legend,
  className,
  stale,
  children,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  table?: TableView;
  actions?: ReactNode;
  legend?: ReactNode;
  className?: string;
  stale?: boolean;
  children: ReactNode;
}) {
  const [showTable, setShowTable] = useState(false);
  const t = useT();
  return (
    <Card className={clsx("flex flex-col", className)}>
      <CardHeader
        title={title}
        subtitle={subtitle}
        actions={
          <>
            {actions}
            {table && (
              <button
                onClick={() => setShowTable((v) => !v)}
                className="rounded-md p-1.5 text-ink-3 hover:bg-surface-2 hover:text-ink"
                aria-label={showTable ? t.common.showChart : t.common.showTable}
                title={showTable ? t.common.showChart : t.common.showTable}
              >
                {showTable ? <BarChart3 size={15} /> : <Table2 size={15} />}
              </button>
            )}
          </>
        }
      />
      {legend && !showTable && <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 pb-1 text-xs text-ink-2">{legend}</div>}
      <div className="fade-stale min-h-0 flex-1 px-2 pb-3" data-stale={stale ? "true" : "false"}>
        {showTable && table ? <DataTable table={table} /> : children}
      </div>
    </Card>
  );
}

function DataTable({ table }: { table: TableView }) {
  return (
    <div className="max-h-80 overflow-auto px-2">
      <table className="w-full text-xs">
        <thead className="sticky top-0 bg-surface text-ink-2">
          <tr>
            {table.columns.map((c, i) => (
              <th key={c} className={clsx("py-1.5 font-medium", i === 0 ? "text-left" : "text-right")}>
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="tnum">
          {table.rows.map((row, i) => (
            <tr key={i} className="border-t border-line">
              {row.map((cell, j) => (
                <td key={j} className={clsx("py-1", j === 0 ? "text-left text-ink" : "text-right text-ink-2")}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function LegendItem({ color, label, shape = "square", dashed }: { color: string; label: ReactNode; shape?: "square" | "line" | "circle"; dashed?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      {dashed ? (
        <span className="w-3.5 shrink-0 border-t-2 border-dashed" style={{ borderColor: color }} />
      ) : (
        <span
          className={clsx("shrink-0", shape === "line" ? "h-0.5 w-3.5 rounded-full" : shape === "circle" ? "size-2.5 rounded-full" : "size-2.5 rounded-sm")}
          style={{ background: color }}
        />
      )}
      {label}
    </span>
  );
}

/** Floating tooltip for the HTML charts (heatmaps, map): follows the pointer, stays inside the viewport. */
export function useHoverTip() {
  const [tip, setTip] = useState<{ x: number; y: number; content: ReactNode } | null>(null);
  const show = (event: { clientX: number; clientY: number }, content: ReactNode) => setTip({ x: event.clientX, y: event.clientY, content });
  const showAt = (el: HTMLElement, content: ReactNode) => {
    const r = el.getBoundingClientRect();
    setTip({ x: r.left + r.width / 2, y: r.top, content });
  };
  const hide = () => setTip(null);
  const node = tip ? (
    <PointerTip x={tip.x} y={tip.y}>
      {tip.content}
    </PointerTip>
  ) : null;
  return { show, showAt, hide, node };
}

/** Above and right of the pointer; below or left of it when that side would leave the window. Measured on every move. */
function PointerTip({ x, y, children }: { x: number; y: number; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const { offsetWidth: w, offsetHeight: h } = el;
    const left = x + 12 + w <= window.innerWidth - 8 ? x + 12 : Math.max(8, x - 12 - w);
    const top = y - 12 - h >= 8 ? y - 12 - h : Math.min(y + 16, window.innerHeight - h - 8);
    setPlace((p) => (p && p.left === left && p.top === top ? p : { left, top }));
  }, [x, y, children]);
  return (
    <div ref={ref} className="pointer-events-none fixed z-50" style={{ left: place?.left ?? x, top: place?.top ?? y, visibility: place ? undefined : "hidden" }}>
      {children}
    </div>
  );
}

/** Color for a cell on the one-hue sequential scale; 0 stays on the empty-cell gray. */
export function sequential(ratio: number) {
  if (ratio <= 0) return "var(--surface-2)";
  const p = Math.round(15 + Math.min(1, ratio) * 85);
  return `color-mix(in oklab, var(--seq-hi) ${p}%, var(--seq-lo))`;
}

/** Diverging red - gray - blue around a midpoint (win rate around 50%). */
export function diverging(value: number, mid = 0.5, spread = 0.25) {
  const t = Math.max(-1, Math.min(1, (value - mid) / spread));
  const p = Math.round(Math.abs(t) * 100);
  return `color-mix(in oklab, var(${t >= 0 ? "--div-pos" : "--div-neg"}) ${p}%, var(--div-mid))`;
}
