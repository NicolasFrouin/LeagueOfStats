import clsx from "clsx";
import { Check, ChevronDown, Search, Swords, X } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { useT } from "../i18n/index.tsx";
import { useGames, useStatic } from "../lib/api.ts";
import { championName } from "../lib/ddragon.ts";
import { toApiQuery, useFilters } from "../lib/filters.ts";
import { ChampionIcon } from "./icons.tsx";

/** Icons stacked in the button; the count says the rest. */
const STACK = 4;
const PANEL_WIDTH = 320;

/** Accents, case, spaces and punctuation do not count: "kaisa" finds Kai'Sa, "nunu" finds Nunu & Willump. */
const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

/**
 * The champion filter of the filter bar: a picker listing the champions played in the current slice (most played
 * first, with a search that also finds the others), several at once. The button shows what is picked; its × clears it.
 */
export function ChampionFilter() {
  const t = useT();
  const { filters, set } = useFilters();
  const { data: statics } = useStatic();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [position, setPosition] = useState<{ top: number; left: number; maxHeight: number } | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const picked = filters.champions;

  // The same slice without its champion filter: what the picker offers. Usually already loaded by the page.
  const games = useGames(toApiQuery(filters, { champions: [] }), open);

  const name = (id: number) => championName(statics, id);
  const toggle = (id: number) => set({ champions: picked.includes(id) ? picked.filter((c) => c !== id) : [...picked, id] });

  const { played, others } = useMemo(() => {
    const counts = new Map<number, number>();
    for (const g of games.data ?? []) counts.set(g.championId, (counts.get(g.championId) ?? 0) + 1);
    for (const id of picked) if (!counts.has(id)) counts.set(id, 0);
    const query = fold(search);
    const matches = (id: number) => !query || fold(name(id)).includes(query) || fold(statics?.champions[id]?.key ?? "").includes(query);
    const played = [...counts].filter(([id]) => matches(id)).sort((a, b) => b[1] - a[1] || name(a[0]).localeCompare(name(b[0])));
    // Champions never played in this slice show only when searched for: the list stays short otherwise.
    const others = query
      ? Object.keys(statics?.champions ?? {})
          .map(Number)
          .filter((id) => !counts.has(id) && matches(id))
          .sort((a, b) => name(a).localeCompare(name(b)))
      : [];
    return { played, others };
  }, [games.data, picked, search, statics]);

  const place = () => {
    const r = trigger.current?.getBoundingClientRect();
    if (!r) return;
    const width = Math.min(PANEL_WIDTH, window.innerWidth - 32);
    // The panel stays fixed while the page scrolls, so it must end inside the window: its footer holds the OK button.
    const maxHeight = Math.max(220, Math.min(448, window.innerHeight - r.bottom - 6 - 12));
    setPosition({ top: r.bottom + 6, left: Math.max(16, Math.min(r.left, window.innerWidth - width - 16)), maxHeight });
  };

  useLayoutEffect(() => {
    if (open) place();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!panel.current?.contains(target) && !trigger.current?.contains(target)) setOpen(false);
    };
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", place);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", place);
    };
  }, [open]);

  const close = () => {
    setOpen(false);
    setSearch("");
  };

  // Enter picks the first result; the arrows move between results.
  const onInputKey = (e: KeyboardEvent<HTMLInputElement>) => {
    const first = played[0]?.[0] ?? others[0];
    if (e.key === "Enter" && first !== undefined) {
      e.preventDefault();
      toggle(first);
      setSearch("");
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      panel.current?.querySelector<HTMLButtonElement>("[data-option]")?.focus();
    }
  };
  const onListKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const options = [...(panel.current?.querySelectorAll<HTMLButtonElement>("[data-option]") ?? [])];
    const at = options.indexOf(document.activeElement as HTMLButtonElement);
    const next = at + (e.key === "ArrowDown" ? 1 : -1);
    if (next < 0) input.current?.focus();
    else options[Math.min(next, options.length - 1)]?.focus();
  };

  const option = (id: number, count: number | null) => {
    const on = picked.includes(id);
    return (
      <button
        key={id}
        type="button"
        data-option
        aria-pressed={on}
        onClick={() => toggle(id)}
        className={clsx("flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-sm outline-none hover:bg-surface-2 focus-visible:bg-surface-2", on && "bg-accent-soft")}
      >
        <span className={clsx("flex size-4 shrink-0 items-center justify-center rounded border", on ? "border-accent bg-accent text-white" : "border-line")} aria-hidden>
          {on && <Check size={12} strokeWidth={3} />}
        </span>
        <ChampionIcon id={id} size={24} />
        <span className="min-w-0 flex-1 truncate text-ink">{name(id)}</span>
        {count !== null && <span className="tnum text-xs text-ink-2">{t.common.games(count)}</span>}
      </button>
    );
  };

  return (
    <>
      <span className="inline-flex items-center">
        <button
          ref={trigger}
          type="button"
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => (open ? close() : setOpen(true))}
          title={picked.length > 1 ? t.filters.allChampionsPicked(picked.map(name).join(", ")) : undefined}
          className={clsx(
            "inline-flex h-8 items-center gap-1.5 border pl-1.5 text-sm outline-none hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-accent",
            picked.length ? "rounded-l-lg border-accent bg-accent-soft pr-2 text-ink" : "rounded-lg border-line bg-surface pr-2.5 text-ink",
          )}
        >
          {picked.length ? (
            <span className="flex -space-x-1.5">
              {picked.slice(0, STACK).map((id) => (
                <ChampionIcon key={id} id={id} size={22} className="rounded-full ring-2 ring-surface" />
              ))}
            </span>
          ) : (
            <Swords size={15} className="ml-1 text-ink-2" />
          )}
          {picked.length === 1 ? name(picked[0]) : picked.length ? t.filters.championCount(picked.length) : t.filters.allChampions}
          <ChevronDown size={14} className="text-ink-2" />
        </button>
        {picked.length > 0 && (
          <button
            type="button"
            onClick={() => set({ champions: [] })}
            title={t.filters.clearChampionFilter}
            aria-label={t.filters.clearChampionFilter}
            className="inline-flex h-8 items-center rounded-r-lg border border-l-0 border-accent bg-accent-soft px-1.5 text-ink-2 hover:bg-surface-2 hover:text-ink"
          >
            <X size={14} />
          </button>
        )}
      </span>

      {open &&
        position &&
        createPortal(
          <div
            ref={panel}
            role="dialog"
            aria-label={t.filters.champions}
            className="fixed z-50 flex flex-col rounded-xl border border-line bg-surface shadow-xl"
            style={{ top: position.top, left: position.left, width: Math.min(PANEL_WIDTH, window.innerWidth - 32), maxHeight: position.maxHeight }}
          >
            <div className="border-b border-line p-2">
              <label className="flex h-9 items-center gap-2 rounded-lg bg-surface-2 px-2.5 focus-within:ring-2 focus-within:ring-accent">
                <Search size={15} className="shrink-0 text-ink-3" />
                <input
                  ref={input}
                  autoFocus
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={onInputKey}
                  placeholder={t.filters.searchChampion}
                  aria-label={t.filters.searchChampion}
                  className="min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-ink-3"
                />
              </label>
              <p className="mt-1.5 px-1 text-xs text-ink-3">{t.filters.championHint}</p>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-1.5" onKeyDown={onListKey}>
              {games.isPending && !played.length ? (
                <p className="px-2 py-3 text-sm text-ink-3">…</p>
              ) : !played.length && !others.length ? (
                <p className="px-2 py-3 text-sm text-ink-3">{search ? t.filters.noChampion : t.filters.noGames}</p>
              ) : (
                <>
                  {played.length > 0 && <div className="px-2 pt-1 pb-1 text-[11px] font-semibold tracking-wide text-ink-3 uppercase">{t.filters.played}</div>}
                  {played.map(([id, n]) => option(id, n))}
                  {others.length > 0 && <div className="px-2 pt-3 pb-1 text-[11px] font-semibold tracking-wide text-ink-3 uppercase">{t.filters.otherChampions}</div>}
                  {others.map((id) => option(id, null))}
                </>
              )}
            </div>
            <div className="flex items-center gap-2 border-t border-line px-3 py-2 text-xs text-ink-2">
              <span className="tnum">{picked.length ? t.filters.championCount(picked.length) : t.filters.allChampions}</span>
              {picked.length > 0 && (
                <button type="button" onClick={() => set({ champions: [] })} className="ml-auto rounded px-1.5 py-1 hover:bg-surface-2 hover:text-ink">
                  {t.filters.clearChampions}
                </button>
              )}
              <button type="button" onClick={close} className={clsx("rounded bg-accent px-2.5 py-1 font-medium text-white hover:opacity-90", !picked.length && "ml-auto")}>
                {t.filters.done}
              </button>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
