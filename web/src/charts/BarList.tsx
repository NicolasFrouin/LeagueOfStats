import clsx from "clsx";
import type { ReactNode } from "react";
import { Link } from "react-router";

export interface BarListRow {
  key: string | number;
  label: ReactNode;
  value: number;
  /** The one number printed at the bar end. */
  display: string;
  /** Secondary detail on the right (win rate, KDA). */
  detail?: ReactNode;
  to?: string;
}

/** Widths follow the card, not the window: in a narrow one the labels give some room back to the bars. */
const LABELS = { short: "w-16", normal: "w-32 @sm:w-36", long: "w-32 @md:w-48" };

/** Ranked horizontal bars: thin marks, value at the tip, label on the left. `labels` fits their column to short or long labels. */
export function BarList({ rows, color = "var(--s1)", labels = "normal" }: { rows: BarListRow[]; color?: string; labels?: keyof typeof LABELS }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  // Every row keeps the detail's room once one has it: bars only compare on tracks of the same width.
  const detailed = rows.some((r) => r.detail);
  return (
    <ul className="@container space-y-1 px-2">
      {rows.map((r) => {
        const content = (
          <>
            <div className={clsx("min-w-0 shrink-0 text-sm text-ink", LABELS[labels])}>{r.label}</div>
            <div className="flex min-w-0 flex-1 items-center gap-2">
              {/* The number keeps its own room, so the longest bars are not squeezed and lengths stay true to the values. */}
              <div className="h-2 min-w-0.5 shrink-0 rounded-r-[4px]" style={{ width: `calc((100% - 2.75rem) * ${r.value / max})`, background: color }} />
              <span className="tnum shrink-0 text-xs font-medium text-ink">{r.display}</span>
            </div>
            {detailed && <div className={clsx("shrink-0 text-right text-xs text-ink-2", labels === "long" ? "hidden w-32 @md:block" : "w-24 @sm:w-28")}>{r.detail}</div>}
          </>
        );
        return (
          <li key={r.key}>
            {r.to ? (
              <Link to={r.to} className="flex items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-surface-2">
                {content}
              </Link>
            ) : (
              <div className="flex items-center gap-3 px-2 py-1.5">{content}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
