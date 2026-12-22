import type { Multikills } from "@los/shared";
import clsx from "clsx";
import type { ReactNode } from "react";
import { useT } from "../i18n/index.tsx";
import { Badge } from "./ui.tsx";

/** A game's biggest multikill, how many times it happened when it was several, and all of them on hover. */
export function MultikillBadge({ counts, short, className }: { counts: Multikills | null; short?: boolean; className?: string }) {
  const t = useT();
  const best = counts?.findLastIndex((n) => n > 0) ?? -1;
  if (!counts || best < 0) return null;
  const all = counts.flatMap((n, i) => (n > 0 ? [t.multikills.count[i](n)] : [])).reverse();
  return (
    // Quadras and pentas stand out.
    <Badge strong={best >= 2} className={clsx("tnum whitespace-nowrap", className)}>
      <span title={all.length > 1 ? `${all.join(" · ")}. ${t.feats.nested}` : undefined}>
        {(short ? t.multikills.short : t.multikills.names)[best]}
        {counts[best] > 1 && ` ×${counts[best]}`}
      </span>
    </Badge>
  );
}

/** The four counts side by side; `children` draws one, so a page can link it or add to it. */
export function MultikillTiles({ children }: { children: (index: number) => { value: ReactNode; sub?: ReactNode } }) {
  const t = useT();
  return (
    <>
      <dl className="grid grid-cols-2 gap-px border-y border-line bg-line sm:grid-cols-4">
        {[t.recap.doubles, t.recap.triples, t.recap.quadras, t.recap.pentas].map((label, i) => {
          const { value, sub } = children(i);
          return (
            <div key={label} className="bg-surface px-4 py-2">
              <dt className="text-xs text-ink-2">{label}</dt>
              <dd className="tnum text-lg font-semibold text-ink">{value}</dd>
              {sub !== undefined && <dd className="tnum text-xs text-ink-3">{sub}</dd>}
            </div>
          );
        })}
      </dl>
      <p className="px-4 pt-1.5 text-xs text-ink-3">{t.feats.nested}</p>
    </>
  );
}
