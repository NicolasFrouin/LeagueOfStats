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

/** Ranked horizontal bars: thin marks, value at the tip, label on the left. */
export function BarList({ rows, color = "var(--s1)" }: { rows: BarListRow[]; color?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-1 px-2">
      {rows.map((r) => {
        const content = (
          <>
            <div className="w-36 min-w-0 shrink-0 text-sm text-ink">{r.label}</div>
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <div className="h-2 rounded-r-[4px]" style={{ width: `${Math.max(1.5, (r.value / max) * 100)}%`, background: color }} />
              <span className="tnum shrink-0 text-xs font-medium text-ink">{r.display}</span>
            </div>
            {r.detail && <div className="w-28 shrink-0 text-right text-xs text-ink-2">{r.detail}</div>}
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
