import clsx from "clsx";
import { Check, Minus, X } from "lucide-react";
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from "react";
import { useT } from "../i18n/index.tsx";
import { int, one } from "../lib/format.ts";

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  // min-w-0: a card in a grid or flex row may shrink below its content; wide content scrolls inside it.
  return <section className={clsx("min-w-0 rounded-xl border border-line bg-surface", className)}>{children}</section>;
}

export function CardHeader({ title, subtitle, actions }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="flex items-start justify-between gap-3 px-4 pt-4 pb-2">
      <div className="min-w-0">
        <h2 className="text-sm font-semibold text-ink">{title}</h2>
        {subtitle && <p className="mt-0.5 text-xs text-ink-2">{subtitle}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
    </header>
  );
}

export function StatTile({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: "good" | "bad" }) {
  return (
    <Card className="px-4 py-3">
      <div className="text-xs text-ink-2">{label}</div>
      <div className={clsx("mt-1 text-2xl font-semibold", tone === "good" && "text-good-text", tone === "bad" && "text-bad-text")}>{value}</div>
      {sub && <div className="mt-0.5 truncate text-xs text-ink-2">{sub}</div>}
    </Card>
  );
}

export function Button({ className, variant = "default", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "default" | "primary" | "ghost" | "danger" }) {
  return (
    <button
      {...props}
      className={clsx(
        "inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50",
        variant === "default" && "border border-line bg-surface-2 text-ink hover:bg-surface-3",
        variant === "primary" && "bg-accent text-white hover:brightness-110",
        variant === "ghost" && "text-ink-2 hover:bg-surface-2 hover:text-ink",
        variant === "danger" && "text-bad-text hover:bg-bad-soft",
        className,
      )}
    />
  );
}

/** A text input with its label above, for forms. */
export function Field({ label, hint, className, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: ReactNode; hint?: ReactNode }) {
  return (
    <label className={clsx("flex flex-col gap-1 text-sm", className)}>
      <span className="text-xs text-ink-2">{label}</span>
      <input
        {...props}
        className="h-9 rounded-lg border border-line bg-surface px-2.5 text-sm text-ink outline-none placeholder:text-ink-3 focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50"
      />
      {hint && <span className="text-xs text-ink-3">{hint}</span>}
    </label>
  );
}

export function Select({ className, children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className={clsx(
        "h-8 rounded-lg border border-line bg-surface px-2.5 text-sm text-ink outline-none hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-accent",
        className,
      )}
    >
      {children}
    </select>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  /** None is checked when null (the date range while zoomed in): clicking any option still picks it. */
  value: T | null;
  options: { value: T; label: ReactNode }[];
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex h-8 items-center rounded-lg border border-line bg-surface p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
          className={clsx(
            "h-full rounded-md px-2.5 text-xs font-medium whitespace-nowrap transition",
            o.value === value ? "bg-surface-3 text-ink" : "text-ink-2 hover:text-ink",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Badge({ children, className, strong }: { children: ReactNode; className?: string; strong?: boolean }) {
  return <span className={clsx("inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs", strong ? "bg-accent font-semibold text-white" : "bg-surface-2 text-ink-2", className)}>{children}</span>;
}

/** Status is never color alone: an icon and a word ride with it. In Arena the word is the team's place. */
export function Result({ win, remake, short, place }: { win: boolean; remake?: boolean; short?: boolean; place?: number | null }) {
  const t = useT();
  if (remake)
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-ink-2">
        <Minus size={14} strokeWidth={2.5} />
        {short ? t.common.remakeLetter : t.common.remake}
      </span>
    );
  return (
    <span className={clsx("inline-flex items-center gap-1 text-xs font-semibold", win ? "text-good-text" : "text-bad-text")}>
      {win ? <Check size={14} strokeWidth={3} /> : <X size={14} strokeWidth={3} />}
      {place ? (short ? t.arena.placeShort : t.arena.place)(place) : short ? (win ? t.common.winLetter : t.common.lossLetter) : win ? t.common.victory : t.common.defeat}
    </span>
  );
}

export function Delta({ value, suffix = "", digits = 0 }: { value: number | null; suffix?: string; digits?: 0 | 1 }) {
  if (value === null || Number.isNaN(value)) return <span className="text-ink-3">–</span>;
  const rounded = Math.round(value * 10 ** digits) / 10 ** digits;
  return (
    <span className={clsx("tnum", rounded > 0 ? "text-good-text" : rounded < 0 ? "text-bad-text" : "text-ink-2")}>
      {rounded > 0 ? "+" : rounded < 0 ? "−" : "±"}
      {(digits ? one : int)(Math.abs(rounded))}
      {suffix}
    </span>
  );
}

/** An account's color as CSS: a palette color follows the light or dark theme; a custom one is used as it is. */
export const accountColor = (color: string | null | undefined) => (!color ? "var(--ink-3)" : color.startsWith("#") ? color : `var(--${color})`);

export function AccountDot({ color, size = 8 }: { color: string | null | undefined; size?: number }) {
  if (!color) return null;
  return <span aria-hidden className="inline-block shrink-0 rounded-full" style={{ width: size, height: size, background: accountColor(color) }} />;
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      <div className="text-sm font-medium text-ink">{title}</div>
      {children && <div className="mt-1 max-w-md text-sm text-ink-2">{children}</div>}
    </div>
  );
}

export function Spinner() {
  return <div className="mx-auto my-10 size-6 animate-spin rounded-full border-2 border-surface-3 border-t-accent" />;
}

export function PageTitle({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold text-ink">{title}</h1>
        {subtitle && <p className="mt-0.5 text-sm text-ink-2">{subtitle}</p>}
      </div>
      {actions}
    </div>
  );
}

/** Win rate with a thin meter; the number carries the value, the bar only helps scanning. */
export function WinRate({ wins, games }: { wins: number; games: number }) {
  const ratio = games ? wins / games : 0;
  return (
    <div className="flex items-center gap-2">
      <span className={clsx("tnum w-9 text-right", ratio >= 0.5 ? "text-ink" : "text-ink-2")}>{Math.round(ratio * 100)}%</span>
      <span className="relative h-1 w-14 overflow-hidden rounded-full bg-surface-3">
        <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${ratio * 100}%`, background: ratio >= 0.5 ? "var(--good)" : "var(--bad)" }} />
      </span>
    </div>
  );
}
