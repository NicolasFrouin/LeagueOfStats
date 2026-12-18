import type { ReactNode } from "react";

/** One labelled number in a list of facts (inside a `<dl>`), with an optional icon and a line of detail. */
export function Fact({ label, value, sub, icon }: { label: ReactNode; value: ReactNode; sub?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-2 text-sm">
      <dt className="flex min-w-0 items-center gap-2.5 text-ink-2">
        {icon}
        <span className="min-w-0">
          {label}
          {sub && <span className="block text-xs text-ink-3">{sub}</span>}
        </span>
      </dt>
      <dd className="tnum shrink-0 font-semibold whitespace-nowrap text-ink">{value}</dd>
    </div>
  );
}

/** A number in a grid of tiles (inside a `<dl>` with `gap-px bg-line`), its icon on the left. */
export function Tile({ label, value, sub, icon }: { label: ReactNode; value: ReactNode; sub?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex items-center gap-3 bg-surface px-4 py-2">
      {icon}
      <div className="min-w-0">
        <dt className="text-xs text-ink-2">{label}</dt>
        <dd className="tnum text-lg leading-snug font-semibold text-ink">{value}</dd>
        {sub && <dd className="text-xs text-ink-3">{sub}</dd>}
      </div>
    </div>
  );
}
