import clsx from "clsx";
import type { LucideIcon } from "lucide-react";
import { useLayoutEffect, useRef } from "react";
import { NavLink, useLocation } from "react-router";

export interface TabDef<K extends string = string> {
  key: K;
  label: string;
  icon: LucideIcon;
  /** Each tab has its own address, so a reload or a link keeps it. */
  pathname: string;
  /** Something waiting in this tab: a number, and its meaning for screen readers. */
  badge?: { count: number; label: string };
}

/**
 * A page's tab bar. It stays in reach while a long tab scrolls (unless something else is stuck at the top of the page),
 * and on a narrow screen it scrolls to the open tab. The tab's content comes right after it.
 */
export function Tabs<K extends string>({
  label,
  tabs,
  active,
  sticky = true,
  replace = false,
  onPick,
}: {
  label: string;
  tabs: TabDef<K>[];
  active: K;
  sticky?: boolean;
  /** Changing tabs adds nothing to the history: going back leaves the page. */
  replace?: boolean;
  onPick?: (key: K) => void;
}) {
  const { search } = useLocation();
  const nav = useRef<HTMLElement>(null);
  const row = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const link = row.current?.querySelector<HTMLElement>("[aria-current=page]");
    if (link && row.current) row.current.scrollLeft = link.offsetLeft - (row.current.clientWidth - link.offsetWidth) / 2;
    // Picked while the last tab was scrolled down: the new one starts at its top, under the bar.
    const bar = nav.current?.getBoundingClientRect();
    const content = nav.current?.nextElementSibling?.getBoundingClientRect();
    if (bar && content && content.top < bar.bottom) window.scrollBy({ top: content.top - bar.bottom - 16, behavior: "instant" });
  }, [active]);

  return (
    <nav ref={nav} aria-label={label} className={clsx("-mt-2 border-b border-line", sticky && "sticky top-0 z-10 bg-page/90 backdrop-blur")}>
      <div ref={row} className="flex overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {tabs.map(({ key, label, icon: Icon, pathname, badge }) => (
          <NavLink
            key={key}
            to={{ pathname, search }}
            replace={replace}
            onClick={() => onPick?.(key)}
            end
            className={({ isActive }) =>
              clsx(
                "relative flex shrink-0 items-center gap-2 px-3 py-2.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-inset",
                isActive ? "font-medium text-ink after:absolute after:inset-x-2 after:-bottom-px after:h-0.5 after:rounded-full after:bg-accent" : "text-ink-2 hover:text-ink",
              )
            }
          >
            <Icon size={15} aria-hidden className="max-sm:hidden" />
            {label}
            {!!badge?.count && (
              <span className="tnum rounded-full bg-accent px-1.5 text-[11px] leading-[18px] font-semibold text-white">
                {badge.count}
                <span className="sr-only"> {badge.label}</span>
              </span>
            )}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}
