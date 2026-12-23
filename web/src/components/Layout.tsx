import { LANGUAGES, POSITIONS, QUEUE_GROUPS, type Position, type QueueGroup } from "@los/shared";
import clsx from "clsx";
import { Activity, BarChart3, CalendarHeart, Crown, Languages, LayoutDashboard, ListOrdered, Gem, LogOut, Map as MapIcon, Medal, Monitor, Moon, Package, Settings, Sun, Swords, Users, X } from "lucide-react";
import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router";
import { browserLanguage, useI18n, useT, type Messages, type Prefs } from "../i18n/index.tsx";
import { useAccounts, useAuth, useCan, useLive, useMe, useStatus } from "../lib/api.ts";
import { periodName, RANGES, toggleAccount, useFilters, type RangeKey } from "../lib/filters.ts";
import { AccountFilter } from "./AccountFilter.tsx";
import { ChampionFilter } from "./ChampionFilter.tsx";
import { ProfileIcon } from "./icons.tsx";
import { LegalNotice } from "./LegalNotice.tsx";
import { Bone, Loading, LoadingBar } from "./Skeleton.tsx";
import { AccountDot, Segmented, Select } from "./ui.tsx";

const NAV = [
  { to: "/", key: "dashboard", icon: LayoutDashboard },
  { to: "/matches", key: "matches", icon: ListOrdered },
  { to: "/champions", key: "champions", icon: Swords },
  { to: "/ranked", key: "ranked", icon: Crown },
  { to: "/activity", key: "activity", icon: Activity },
  { to: "/teammates", key: "teammates", icon: Users },
  { to: "/items", key: "items", icon: Package },
  { to: "/runes", key: "runes", icon: Gem },
  { to: "/feats", key: "feats", icon: Medal },
  { to: "/recap", key: "recap", icon: CalendarHeart },
  { to: "/map", key: "map", icon: MapIcon },
] as const satisfies { to: string; key: keyof Messages["nav"]; icon: unknown }[];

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

/** Automatic (follows the browser), then each language by its own name. */
export function LanguageSelect({ className, short = false }: { className?: string; short?: boolean }) {
  const { t, prefs, setPrefs } = useI18n();
  return (
    <select value={prefs.language} onChange={(e) => setPrefs({ language: e.target.value as Prefs["language"] })} aria-label={t.language.label} className={className}>
      <option value="auto">{short ? "Auto" : t.language.auto(LANGUAGES[browserLanguage()].label)}</option>
      {Object.entries(LANGUAGES).map(([code, l]) => (
        <option key={code} value={code}>
          {short ? code.toUpperCase() : l.label}
        </option>
      ))}
    </select>
  );
}

export function Layout() {
  const { t } = useI18n();
  const { pathname } = useLocation();
  const { search, filters, set } = useFilters();
  const accounts = useAccounts();
  const live = useLive();
  const status = useStatus(30_000);
  const me = useMe().data?.user;
  const { signOut } = useAuth();
  const [theme, setTheme] = useTheme();
  const liveSet = new Set((live.data ?? []).map((g) => g.puuid));
  const all = (accounts.data ?? []).map((a) => a.puuid);
  // Accounts no longer tracked (an old link, a removed account) do not count.
  const picked = filters.accounts.filter((p) => all.includes(p));
  const requests = status.data?.followRequests ?? 0;
  const scout = useCan()("liveScout");
  const showFilters = !pathname.startsWith("/settings") && !/^\/(matches|live)\/./.test(pathname);
  const nextTheme: Record<Theme, Theme> = { system: "light", light: "dark", dark: "system" };
  const ThemeIcon = theme === "system" ? Monitor : theme === "light" ? Sun : Moon;

  return (
    <div className="flex min-h-screen">
      {/* The pages and accounts scroll between a fixed top and bottom, so settings and sign-out stay in reach however many accounts there are. */}
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-line bg-surface lg:flex">
        <div className="flex shrink-0 items-center gap-2 px-5 pt-4 pb-4">
          <BarChart3 size={20} className="text-accent" />
          <span className="text-[15px] font-semibold tracking-tight">LeagueOfStats</span>
          {status.data?.demo && <span className="rounded bg-surface-3 px-1.5 py-0.5 text-[10px] font-semibold text-ink-2 uppercase">{t.nav.demo}</span>}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-3">
          <nav className="space-y-0.5">
            {NAV.map(({ to, key, icon: Icon }) => (
              <NavLink
                key={to}
                to={{ pathname: to, search }}
                end={to === "/"}
                className={({ isActive }) =>
                  clsx("flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-sm", isActive ? "bg-accent-soft font-medium text-ink" : "text-ink-2 hover:bg-surface-2 hover:text-ink")
                }
              >
                <Icon size={16} />
                {t.nav[key]}
              </NavLink>
            ))}
          </nav>

          <div className="mt-6 mb-1.5 px-2.5 text-[11px] font-semibold tracking-wide text-ink-3 uppercase">{t.nav.accounts}</div>
          <div className="space-y-0.5">
            <button
              onClick={() => set({ accounts: [] })}
              aria-pressed={!picked.length}
              className={clsx("flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-sm", !picked.length ? "bg-surface-2 text-ink" : "text-ink-2 hover:bg-surface-2")}
            >
              <Users size={16} />
              {t.nav.allAccounts}
            </button>
            {!accounts.data && (
              <Loading className="space-y-2 px-2.5 py-2">
                {["w-24", "w-32", "w-28"].map((width) => (
                  <span key={width} className="flex h-6 items-center gap-2.5">
                    <Bone className="size-5.5 rounded-full" />
                    <Bone className={clsx("h-3", width)} />
                  </span>
                ))}
              </Loading>
            )}
            {accounts.data?.map((a) => (
              <div key={a.puuid} className={clsx("flex items-center rounded-lg", picked.includes(a.puuid) ? "bg-surface-2 text-ink" : "text-ink-2 hover:bg-surface-2")}>
                {/* A click keeps only this account; with Ctrl, Cmd or Shift it joins or leaves the selection. */}
                <button
                  onClick={(e) => set({ accounts: e.ctrlKey || e.metaKey || e.shiftKey ? toggleAccount(picked, a.puuid, all) : [a.puuid] })}
                  aria-pressed={picked.includes(a.puuid)}
                  title={t.nav.multiSelect}
                  className="flex min-w-0 flex-1 items-center gap-2.5 px-2.5 py-1.5 text-left text-sm"
                >
                  <span className="relative">
                    <ProfileIcon id={a.profileIconId} size={22} />
                    <span className="absolute -right-0.5 -bottom-0.5 rounded-full ring-2 ring-surface">
                      <AccountDot color={a.color} size={8} />
                    </span>
                  </span>
                  <span className="min-w-0 flex-1 truncate">{a.gameName}</span>
                </button>
                {liveSet.has(a.puuid) &&
                  (scout ? (
                    <NavLink
                      to={{ pathname: `/live/${a.puuid}`, search }}
                      title={t.live.scout}
                      className="mr-1.5 flex items-center gap-1 rounded px-1 py-0.5 text-[10px] font-semibold text-good-text uppercase hover:bg-good-soft"
                    >
                      <span className="size-1.5 animate-pulse rounded-full bg-good" />
                      {t.nav.live}
                    </NavLink>
                  ) : (
                    <span className="mr-1.5 flex items-center gap-1 px-1 py-0.5 text-[10px] font-semibold text-good-text uppercase">
                      <span className="size-1.5 animate-pulse rounded-full bg-good" />
                      {t.nav.live}
                    </span>
                  ))}
              </div>
            ))}
          </div>
        </div>

        <div className="shrink-0 space-y-0.5 border-t border-line px-3 py-3">
          <NavLink
            to={{ pathname: "/settings", search }}
            className={({ isActive }) => clsx("flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-sm", isActive ? "bg-accent-soft text-ink" : "text-ink-2 hover:bg-surface-2 hover:text-ink")}
          >
            <Settings size={16} />
            {t.nav.settings}
            <span className="ml-auto flex items-center gap-2">
              {status.data && !status.data.demo && status.data.queue.pending > 0 && <span className="tnum text-xs text-ink-3">{t.nav.toFetch(status.data.queue.pending)}</span>}
              {requests > 0 && <RequestsBadge count={requests} />}
            </span>
          </NavLink>
          <label className="flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-sm text-ink-2 hover:bg-surface-2 hover:text-ink">
            <Languages size={16} />
            <span className="sr-only">{t.language.label}</span>
            <LanguageSelect className="min-w-0 flex-1 cursor-pointer bg-transparent outline-none" />
          </label>
          <button onClick={() => setTheme(nextTheme[theme])} className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-sm text-ink-2 hover:bg-surface-2 hover:text-ink">
            <ThemeIcon size={16} />
            {t.theme.label(t.theme[theme])}
          </button>
          {me && !status.data?.demo && (
            <div className="mt-2 flex items-center gap-2 border-t border-line px-2.5 pt-2.5 text-sm">
              <span className="min-w-0 flex-1 truncate text-ink-2">
                {me.username}
                <span className="ml-1.5 text-xs text-ink-3">{t.auth.roles[me.role]}</span>
              </span>
              <button onClick={() => signOut.mutate()} title={t.auth.signOut} aria-label={t.auth.signOut} className="rounded-md p-1 text-ink-2 hover:bg-surface-2 hover:text-ink">
                <LogOut size={15} />
              </button>
            </div>
          )}
        </div>
      </aside>

      <main className="min-w-0 flex-1">
        <LoadingBar />
        <MobileNav search={search} themeLabel={t.theme.label(t.theme[theme])} ThemeIcon={ThemeIcon} onTheme={() => setTheme(nextTheme[theme])} requests={requests} />
        {showFilters && <FilterBar />}
        <div className="mx-auto max-w-[1400px] px-4 py-5 md:px-6">
          <Outlet />
          <LegalNotice className="mt-10 max-w-3xl border-t border-line pt-4" />
        </div>
      </main>
    </div>
  );
}

/** Below the sidebar's width: the pages in a scrolling row, then the language and the theme (the sidebar's other settings live in Settings). */
function MobileNav({ search, themeLabel, ThemeIcon, onTheme, requests }: { search: string; themeLabel: string; ThemeIcon: typeof Monitor; onTheme: () => void; requests: number }) {
  const t = useT();
  return (
    <nav className="flex items-center gap-1 overflow-x-auto border-b border-line bg-surface px-3 py-2 lg:hidden">
      {[...NAV, { to: "/settings", key: "settings", icon: Settings } as const].map(({ to, key, icon: Icon }) => (
        <NavLink
          key={to}
          to={{ pathname: to, search }}
          end={to === "/"}
          className={({ isActive }) => clsx("flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm", isActive ? "bg-accent-soft text-ink" : "text-ink-2")}
        >
          <Icon size={15} />
          {t.nav[key]}
          {key === "settings" && requests > 0 && <RequestsBadge count={requests} />}
        </NavLink>
      ))}
      <LanguageSelect short className="ml-auto shrink-0 rounded-lg bg-transparent px-2 py-1.5 text-sm text-ink-2 outline-none" />
      <button onClick={onTheme} title={themeLabel} aria-label={themeLabel} className="shrink-0 rounded-lg p-1.5 text-ink-2 hover:bg-surface-2 hover:text-ink">
        <ThemeIcon size={16} />
      </button>
    </nav>
  );
}

/** The admin's follow requests waiting for an answer: a number, and its meaning for screen readers. */
function RequestsBadge({ count }: { count: number }) {
  const t = useT();
  return (
    <span title={t.requests.waiting(count)} className="tnum rounded-full bg-accent px-1.5 text-[11px] leading-[18px] font-semibold text-white">
      {count}
      <span className="sr-only"> {t.requests.waiting(count)}</span>
    </span>
  );
}

/** One row of filters above everything they scope. Date range first. */
function FilterBar() {
  const t = useT();
  const { filters, set } = useFilters();
  // The recap picks a year instead.
  const { pathname } = useLocation();

  return (
    <div className="sticky top-0 z-20 border-b border-line bg-page/85 backdrop-blur">
      <div className="mx-auto flex max-w-[1400px] flex-wrap items-center gap-2 px-4 py-2.5 md:px-6">
        {!pathname.startsWith("/recap") && (
          <>
            <Segmented
              label={t.filters.dateRange}
              value={filters.zoom ? null : filters.range}
              onChange={(range: RangeKey) => set({ range })}
              options={(Object.keys(RANGES) as RangeKey[]).map((value) => ({ value, label: t.filters.ranges[value] }))}
            />
            {filters.zoom && (
              <button
                onClick={() => set({ zoom: null })}
                aria-label={`${t.zoom.active(periodName(filters.zoom))}. ${t.zoom.back(t.filters.ranges[filters.range])}`}
                title={t.zoom.back(t.filters.ranges[filters.range])}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-accent/40 bg-accent-soft px-2.5 text-xs font-medium text-ink hover:border-accent"
              >
                {periodName(filters.zoom)}
                <X size={13} aria-hidden className="text-ink-2" />
              </button>
            )}
          </>
        )}
        <AccountFilter />
        <Select aria-label={t.filters.queue} value={filters.queue} onChange={(e) => set({ queue: e.target.value as QueueGroup })}>
          {(Object.keys(QUEUE_GROUPS) as QueueGroup[]).map((value) => (
            <option key={value} value={value}>
              {t.queueGroups[value]}
            </option>
          ))}
        </Select>
        <Select aria-label={t.filters.role} value={filters.role ?? ""} onChange={(e) => set({ role: (e.target.value || null) as Position | null })}>
          <option value="">{t.filters.allRoles}</option>
          {POSITIONS.map((p) => (
            <option key={p} value={p}>
              {t.positions[p]}
            </option>
          ))}
        </Select>
        <ChampionFilter />
      </div>
    </div>
  );
}
