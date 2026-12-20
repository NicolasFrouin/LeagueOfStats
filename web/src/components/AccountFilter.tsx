import clsx from "clsx";
import { Check, ChevronDown, Users, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { useT } from "../i18n/index.tsx";
import { useAccounts } from "../lib/api.ts";
import { toggleAccount, useFilters } from "../lib/filters.ts";
import { ProfileIcon } from "./icons.tsx";
import { AccountDot } from "./ui.tsx";

const PANEL_WIDTH = 320;
/** Dots stacked in the button; the count says the rest. */
const STACK = 4;

/**
 * The account filter of the filter bar: every account ticked means all of them; untick the ones to leave out, or
 * keep only one. The button shows what is picked; its × goes back to every account.
 */
export function AccountFilter() {
  const t = useT();
  const { filters, set } = useFilters();
  const accounts = useAccounts().data ?? [];
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<{ top: number; left: number; maxHeight: number } | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  const all = accounts.map((a) => a.puuid);
  // Accounts no longer tracked (an old link, a removed account) do not count.
  const picked = accounts.filter((a) => filters.accounts.includes(a.puuid));
  const filtered = picked.length > 0;
  const shown = filtered ? picked : accounts;
  const label = picked.length === 1 ? picked[0].gameName : filtered ? t.filters.accountCount(picked.length) : t.nav.allAccounts;

  const place = () => {
    const r = trigger.current?.getBoundingClientRect();
    if (!r) return;
    const width = Math.min(PANEL_WIDTH, window.innerWidth - 32);
    const maxHeight = Math.max(200, Math.min(448, window.innerHeight - r.bottom - 6 - 12));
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

  useEffect(() => {
    if (open) panel.current?.querySelector<HTMLButtonElement>("[data-option]")?.focus();
  }, [open, position === null]);

  const onListKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const options = [...(panel.current?.querySelectorAll<HTMLButtonElement>("[data-option]") ?? [])];
    const at = options.indexOf(document.activeElement as HTMLButtonElement);
    options[Math.max(0, Math.min(at + (e.key === "ArrowDown" ? 1 : -1), options.length - 1))]?.focus();
  };

  return (
    <>
      <span className="inline-flex items-center">
        <button
          ref={trigger}
          type="button"
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-label={`${t.filters.accounts}: ${label}`}
          onClick={() => setOpen((v) => !v)}
          title={picked.length > 1 ? picked.map((a) => a.gameName).join(", ") : undefined}
          className={clsx(
            "inline-flex h-8 items-center gap-1.5 border pl-2 text-sm outline-none hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-accent",
            filtered ? "rounded-l-lg border-accent bg-accent-soft pr-2 text-ink" : "rounded-lg border-line bg-surface pr-2.5 text-ink",
          )}
        >
          {filtered ? (
            <span className="flex -space-x-0.5" aria-hidden>
              {picked.slice(0, STACK).map((a) => (
                <span key={a.puuid} className="rounded-full ring-2 ring-surface">
                  <AccountDot color={a.color} size={9} />
                </span>
              ))}
            </span>
          ) : (
            <Users size={15} className="text-ink-2" />
          )}
          <span className="max-w-40 truncate">{label}</span>
          <ChevronDown size={14} className="text-ink-2" />
        </button>
        {filtered && (
          <button
            type="button"
            onClick={() => set({ accounts: [] })}
            title={t.nav.allAccounts}
            aria-label={t.nav.allAccounts}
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
            aria-label={t.filters.accounts}
            className="fixed z-50 flex flex-col rounded-xl border border-line bg-surface shadow-xl"
            style={{ top: position.top, left: position.left, width: Math.min(PANEL_WIDTH, window.innerWidth - 32), maxHeight: position.maxHeight }}
          >
            <div className="min-h-0 flex-1 overflow-y-auto p-1.5" onKeyDown={onListKey}>
              {accounts.map((a) => {
                const on = shown.includes(a);
                const only = picked.length === 1 && picked[0] === a;
                return (
                  <div key={a.puuid} className={clsx("group relative flex items-center rounded-lg hover:bg-surface-2", on && filtered && "bg-accent-soft")}>
                    <button
                      type="button"
                      data-option
                      aria-pressed={on}
                      onClick={() => set({ accounts: toggleAccount(filters.accounts, a.puuid, all) })}
                      className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-sm outline-none focus-visible:bg-surface-2"
                    >
                      <span className={clsx("flex size-4 shrink-0 items-center justify-center rounded border", on ? "border-accent bg-accent text-white" : "border-line")} aria-hidden>
                        {on && <Check size={12} strokeWidth={3} />}
                      </span>
                      <span className="relative shrink-0">
                        <ProfileIcon id={a.profileIconId} size={24} />
                        <span className="absolute -right-0.5 -bottom-0.5 rounded-full ring-2 ring-surface">
                          <AccountDot color={a.color} size={8} />
                        </span>
                      </span>
                      <span className="min-w-0 flex-1 truncate text-ink">
                        {a.gameName}
                        <span className="text-ink-3">#{a.tagLine}</span>
                      </span>
                    </button>
                    {!only && accounts.length > 1 && (
                      <button
                        type="button"
                        onClick={() => set({ accounts: [a.puuid] })}
                        aria-label={`${t.filters.onlyThis}: ${a.gameName}`}
                        className="absolute right-1 rounded-md bg-surface-3 px-1.5 py-1 text-xs text-ink-2 opacity-0 pointer-events-none group-focus-within:pointer-events-auto group-focus-within:opacity-100 group-hover:pointer-events-auto group-hover:opacity-100 hover:text-ink focus-visible:opacity-100"
                      >
                        {t.filters.onlyThis}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="flex items-center gap-2 border-t border-line px-3 py-2 text-xs text-ink-2">
              <span className="tnum">{filtered ? t.filters.accountCount(picked.length) : t.nav.allAccounts}</span>
              {filtered && (
                <button type="button" onClick={() => set({ accounts: [] })} className="ml-auto rounded px-1.5 py-1 hover:bg-surface-2 hover:text-ink">
                  {t.nav.allAccounts}
                </button>
              )}
              <button type="button" onClick={() => setOpen(false)} className={clsx("rounded bg-accent px-2.5 py-1 font-medium text-white hover:opacity-90", !filtered && "ml-auto")}>
                {t.filters.done}
              </button>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
