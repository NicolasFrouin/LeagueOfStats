import { PALETTE_COLORS, type AccountDto } from "@los/shared";
import clsx from "clsx";
import { Lock, LockOpen, NotebookPen } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useT } from "../i18n/index.tsx";
import { useAccountMutations } from "../lib/api.ts";
import { errorOf } from "../lib/errors.ts";
import { accountColor, Button } from "./ui.tsx";

/** The "#rrggbb" a color shows as right now: a palette color is read from the theme. */
function hexOf(color: string) {
  if (color.startsWith("#")) return color;
  const value = getComputedStyle(document.documentElement).getPropertyValue(`--${color}`).trim();
  return /^#[0-9a-f]{6}$/i.test(value) ? value : "#888888";
}

/**
 * An account's color: one of the eight palette colors (they follow the light or dark theme) or a custom one. The
 * custom picker saves once the pointer settles, not at every step of a drag.
 */
export function ColorPicker({ account, disabled }: { account: AccountDto; disabled?: boolean }) {
  const t = useT();
  const { update } = useAccountMutations();
  const [open, setOpen] = useState(false);
  const [custom, setCustom] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const label = t.settings.color(account.gameName);
  const save = (color: string) => color !== account.color && update.mutate({ puuid: account.puuid, color }, { onSuccess: () => setCustom((c) => (c === color ? null : c)) });

  // Only the value the pointer settled on is saved; the list refetch then shows it and the draft is dropped.
  useEffect(() => {
    if (custom === null) return;
    const timer = window.setTimeout(() => save(custom), 400);
    return () => window.clearTimeout(timer);
  }, [custom]);

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  const shown = custom ?? account.color;
  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-label={label}
        title={label}
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        className="flex size-8 items-center justify-center rounded-lg hover:bg-surface-2 disabled:cursor-not-allowed disabled:hover:bg-transparent"
      >
        <span className="size-5 rounded-full ring-2 ring-surface ring-offset-1 ring-offset-line" style={{ background: accountColor(shown) }} />
      </button>
      {open && (
        <div role="group" aria-label={label} className="absolute right-0 z-30 mt-1 w-48 rounded-lg border border-line bg-surface p-2 shadow-lg">
          <div className="grid grid-cols-4 gap-1.5">
            {PALETTE_COLORS.map((color, i) => (
              <button
                key={color}
                type="button"
                aria-pressed={shown === color}
                aria-label={t.settings.palette[i]}
                title={t.settings.palette[i]}
                onClick={() => {
                  setCustom(null);
                  save(color);
                  setOpen(false);
                }}
                className={clsx("aspect-square rounded-md outline-none focus-visible:ring-2 focus-visible:ring-accent", shown === color && "ring-2 ring-ink ring-offset-2 ring-offset-surface")}
                style={{ background: accountColor(color) }}
              />
            ))}
          </div>
          <label className="mt-2 flex cursor-pointer items-center gap-2 rounded-md px-1 py-1 text-xs text-ink-2 hover:bg-surface-2">
            <input type="color" value={hexOf(shown)} onChange={(e) => setCustom(e.target.value)} className="h-7 w-9 cursor-pointer rounded border border-line bg-transparent" />
            {t.settings.customColor}
          </label>
          {update.error && <p className="mt-1 px-1 text-xs text-bad-text">{errorOf(t, update.error)}</p>}
        </div>
      )}
    </div>
  );
}

/** The admin's lock: members can no longer change a locked color. */
export function LockToggle({ account }: { account: AccountDto }) {
  const t = useT();
  const { update } = useAccountMutations();
  const label = account.colorLocked ? t.settings.unlockColor : t.settings.lockColor;
  const Icon = account.colorLocked ? Lock : LockOpen;
  return (
    <button
      type="button"
      aria-pressed={account.colorLocked}
      aria-label={label}
      title={account.colorLocked ? `${t.settings.colorLockedHint}. ${label}` : label}
      onClick={() => update.mutate({ puuid: account.puuid, colorLocked: !account.colorLocked })}
      className={clsx("flex size-8 items-center justify-center rounded-lg hover:bg-surface-2", account.colorLocked ? "text-ink" : "text-ink-3")}
    >
      <Icon size={15} />
    </button>
  );
}

/** The admin's note on an account, shown under it; members never get it. */
export function AccountNote({ account, editing, onDone }: { account: AccountDto; editing: boolean; onDone: () => void }) {
  const t = useT();
  const { update } = useAccountMutations();
  const [draft, setDraft] = useState(account.note ?? "");
  useEffect(() => {
    if (editing) setDraft(account.note ?? "");
  }, [editing, account.note]);
  const save = () => update.mutate({ puuid: account.puuid, note: draft.trim() }, { onSuccess: onDone });

  if (!editing) return account.note ? <p className="mt-1.5 rounded-md bg-surface-2 px-2.5 py-1.5 text-xs whitespace-pre-wrap text-ink-2">{account.note}</p> : null;
  return (
    <div className="mt-1.5 space-y-1.5">
      <textarea
        autoFocus
        aria-label={t.settings.noteLabel(account.gameName)}
        value={draft}
        maxLength={2000}
        rows={3}
        placeholder={t.settings.notePlaceholder}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) save();
          if (e.key === "Escape") onDone();
        }}
        className="w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 text-sm outline-none placeholder:text-ink-3 focus-visible:ring-2 focus-visible:ring-accent"
      />
      {update.error && <p className="text-xs text-bad-text">{errorOf(t, update.error)}</p>}
      <div className="flex gap-2">
        <Button variant="primary" onClick={save} disabled={update.isPending}>
          {t.settings.editNote}
        </Button>
        <Button variant="ghost" onClick={onDone}>
          {t.settings.cancel}
        </Button>
      </div>
    </div>
  );
}

export function NoteButton({ account, onClick }: { account: AccountDto; onClick: () => void }) {
  const t = useT();
  return (
    <button
      type="button"
      aria-label={t.settings.noteLabel(account.gameName)}
      title={t.settings.noteLabel(account.gameName)}
      onClick={onClick}
      className={clsx("flex size-8 items-center justify-center rounded-lg hover:bg-surface-2", account.note ? "text-ink" : "text-ink-3")}
    >
      <NotebookPen size={15} />
    </button>
  );
}
