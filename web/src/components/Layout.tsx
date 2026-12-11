import { POSITION_LABELS, POSITIONS, QUEUE_GROUPS, type Position, type QueueGroup } from "@los/shared";
import clsx from "clsx";
import { Activity, BarChart3, Crown, LayoutDashboard, ListOrdered, Map as MapIcon, Monitor, Moon, Settings, Sun, Swords, Users, X } from "lucide-react";
import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router";
import { useAccounts, useLive, useStatic, useStatus } from "../lib/api.ts";
import { championName } from "../lib/ddragon.ts";
import { RANGES, useFilters, type RangeKey } from "../lib/filters.ts";
import { ChampionIcon, ProfileIcon } from "./icons.tsx";
import { AccountDot, Segmented, Select } from "./ui.tsx";

const NAV = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard },
  { to: "/matches", label: "Matches", icon: ListOrdered },
  { to: "/champions", label: "Champions", icon: Swords },
  { to: "/ranked", label: "Ranked", icon: Crown },
  { to: "/activity", label: "Activity", icon: Activity },
  { to: "/teammates", label: "Teammates", icon: Users },
  { to: "/map", label: "Map", icon: MapIcon },
];

type Theme = "system" | "light" | "dark";

function useTheme() {
  const [theme, setTheme] = useState<Theme>(() => {
    try {
      const saved = localStorage.getItem("los-theme");
      return saved === "light" || saved === "dark" ? saved : "system";
    } catch {
      return "system";
    }
  });
  useEffect(() => {
    if (theme === "system") delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = theme;
    try {
      if (theme === "system") localStorage.removeItem("los-theme");
      else localStorage.setItem("los-theme", theme);
    } catch {
      // Private windows can refuse storage; the theme still applies for this visit.
    }
  }, [theme]);
  return [theme, setTheme] as const;
}

export function Layout() {
  const { pathname } = useLocation();
  const { search, filters, set } = useFilters();
  const accounts = useAccounts();
  const live = useLive();
  const status = useStatus(30_000);
  const [theme, setTheme] = useTheme();
  const liveSet = new Set((live.data ?? []).map((g) => g.puuid));
  const showFilters = !pathname.startsWith("/settings") && !/^\/matches\/./.test(pathname);
  const nextTheme: Record<Theme, Theme> = { system: "light", light: "dark", dark: "system" };
  const ThemeIcon = theme === "system" ? Monitor : theme === "light" ? Sun : Moon;

  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-line bg-surface px-3 py-4 lg:flex">
        <div className="mb-5 flex items-center gap-2 px-2">
          <BarChart3 size={20} className="text-accent" />
          <span className="text-[15px] font-semibold tracking-tight">LeagueOfStats</span>
          {status.data?.demo && <span className="rounded bg-surface-3 px-1.5 py-0.5 text-[10px] font-semibold text-ink-2 uppercase">Demo</span>}
        </div>
        <nav className="space-y-0.5">
          {NAV.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={{ pathname: to, search }}
              end={to === "/"}
              className={({ isActive }) =>
                clsx("flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-sm", isActive ? "bg-accent-soft font-medium text-ink" : "text-ink-2 hover:bg-surface-2 hover:text-ink")
              }
            >
              <Icon size={16} />
              {label}
            </NavLink>
          ))}
        </nav>

        <div className="mt-6 mb-1.5 px-2.5 text-[11px] font-semibold tracking-wide text-ink-3 uppercase">Accounts</div>
        <div className="space-y-0.5">
          <button
            onClick={() => set({ account: null })}
            className={clsx("flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-sm", !filters.account ? "bg-surface-2 text-ink" : "text-ink-2 hover:bg-surface-2")}
          >
            <Users size={16} />
            All accounts
          </button>
          {accounts.data?.map((a) => (
            <button
              key={a.puuid}
              onClick={() => set({ account: a.puuid })}
              className={clsx("flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-sm", filters.account === a.puuid ? "bg-surface-2 text-ink" : "text-ink-2 hover:bg-surface-2")}
            >
              <span className="relative">
                <ProfileIcon id={a.profileIconId} size={22} />
                <span className="absolute -right-0.5 -bottom-0.5 rounded-full ring-2 ring-surface">
                  <AccountDot slot={a.colorSlot} size={8} />
                </span>
              </span>
              <span className="min-w-0 flex-1 truncate">{a.gameName}</span>
              {liveSet.has(a.puuid) && (
                <span className="flex items-center gap-1 text-[10px] font-semibold text-good-text uppercase">
                  <span className="size-1.5 animate-pulse rounded-full bg-good" />
                  Live
                </span>
              )}
            </button>
          ))}
        </div>

        <div className="mt-auto space-y-0.5">
          <NavLink
            to={{ pathname: "/settings", search }}
            className={({ isActive }) => clsx("flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-sm", isActive ? "bg-accent-soft text-ink" : "text-ink-2 hover:bg-surface-2 hover:text-ink")}
          >
            <Settings size={16} />
            Settings
            {status.data && !status.data.demo && status.data.queue.pending > 0 && <span className="tnum ml-auto text-xs text-ink-3">{status.data.queue.pending} to fetch</span>}
          </NavLink>
          <button onClick={() => setTheme(nextTheme[theme])} className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-sm text-ink-2 hover:bg-surface-2 hover:text-ink">
            <ThemeIcon size={16} />
            Theme: {theme}
          </button>
        </div>
      </aside>

      <main className="min-w-0 flex-1">
        <MobileNav search={search} />
        {showFilters && <FilterBar />}
        <div className="mx-auto max-w-[1400px] px-4 py-5 md:px-6">
          <Outlet />
        </div>
      </main>
    </div>
  );
}

function MobileNav({ search }: { search: string }) {
  return (
    <nav className="flex gap-1 overflow-x-auto border-b border-line bg-surface px-3 py-2 lg:hidden">
      {[...NAV, { to: "/settings", label: "Settings", icon: Settings }].map(({ to, label, icon: Icon }) => (
        <NavLink
          key={to}
          to={{ pathname: to, search }}
          end={to === "/"}
          className={({ isActive }) => clsx("flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm", isActive ? "bg-accent-soft text-ink" : "text-ink-2")}
        >
          <Icon size={15} />
          {label}
        </NavLink>
      ))}
    </nav>
  );
}

/** One row of filters above everything they scope. Date range first. */
function FilterBar() {
  const { filters, set } = useFilters();
  const accounts = useAccounts();
  const { data: statics } = useStatic();

  return (
    <div className="sticky top-0 z-20 border-b border-line bg-page/85 backdrop-blur">
      <div className="mx-auto flex max-w-[1400px] flex-wrap items-center gap-2 px-4 py-2.5 md:px-6">
        <Segmented
          label="Date range"
          value={filters.range}
          onChange={(range: RangeKey) => set({ range })}
          options={Object.entries(RANGES).map(([value, r]) => ({ value: value as RangeKey, label: r.label }))}
        />
        <Select aria-label="Account" value={filters.account ?? ""} onChange={(e) => set({ account: e.target.value || null })}>
          <option value="">All accounts</option>
          {accounts.data?.map((a) => (
            <option key={a.puuid} value={a.puuid}>
              {a.gameName}#{a.tagLine}
            </option>
          ))}
        </Select>
        <Select aria-label="Queue" value={filters.queue} onChange={(e) => set({ queue: e.target.value as QueueGroup })}>
          {Object.entries(QUEUE_GROUPS).map(([value, g]) => (
            <option key={value} value={value}>
              {g.label}
            </option>
          ))}
        </Select>
        <Select aria-label="Role" value={filters.role ?? ""} onChange={(e) => set({ role: (e.target.value || null) as Position | null })}>
          <option value="">All roles</option>
          {POSITIONS.map((p) => (
            <option key={p} value={p}>
              {POSITION_LABELS[p]}
            </option>
          ))}
        </Select>
        {filters.champion && (
          <button onClick={() => set({ champion: null })} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-accent-soft pr-2 pl-1 text-sm text-ink" title="Remove the champion filter">
            <ChampionIcon id={filters.champion} size={22} />
            {championName(statics, filters.champion)}
            <X size={14} className="text-ink-2" />
          </button>
        )}
      </div>
    </div>
  );
}
