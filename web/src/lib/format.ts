/**
 * Number and date formatting in the viewer's language. The I18nProvider sets the locale before the app renders
 * (and remounts the app when it changes), so these stay plain functions.
 */
let locale = "en-GB";
let words = { perfect: "Perfect" };
let formats = makeFormats(locale);

function makeFormats(tag: string) {
  return {
    int: new Intl.NumberFormat(tag, { maximumFractionDigits: 0 }),
    one: new Intl.NumberFormat(tag, { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
    two: new Intl.NumberFormat(tag, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    compact: new Intl.NumberFormat(tag, { notation: "compact", maximumFractionDigits: 1 }),
    percent: new Intl.NumberFormat(tag, { style: "percent", maximumFractionDigits: 0 }),
    relative: new Intl.RelativeTimeFormat(tag, { numeric: "auto" }),
    date: new Intl.DateTimeFormat(tag, { day: "numeric", month: "short", year: "numeric" }),
    shortDate: new Intl.DateTimeFormat(tag, { day: "numeric", month: "short" }),
    dateTime: new Intl.DateTimeFormat(tag, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }),
    month: new Intl.DateTimeFormat(tag, { month: "short" }),
    // 1 January 2024 was a Monday.
    weekdays: Array.from({ length: 7 }, (_, i) =>
      new Intl.DateTimeFormat(tag, { weekday: "short" }).format(new Date(2024, 0, 1 + i)).replace(/\.$/, ""),
    ),
  };
}

export function setFormatLocale(tag: string, translated: { perfect: string }) {
  words = translated;
  if (tag === locale) return;
  locale = tag;
  formats = makeFormats(tag);
}

export const int = (n: number) => formats.int.format(n);
export const one = (n: number) => formats.one.format(n);
export const two = (n: number) => formats.two.format(n);
export const compact = (n: number) => (Math.abs(n) < 10_000 ? formats.int.format(n) : formats.compact.format(n));
export const pct = (ratio: number) => formats.percent.format(ratio);
export const signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : "±"}${formats.int.format(Math.abs(n))}`;

export function kdaRatio(k: number, d: number, a: number) {
  return d === 0 ? (k + a > 0 ? words.perfect : two(0)) : two((k + a) / d);
}

export function clock(seconds: number) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

/** A length of time for people: "37 min", "2 h 05". */
export function span(ms: number) {
  const minutes = Math.round(ms / 60_000);
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")}`;
}

export function hours(seconds: number) {
  const h = seconds / 3600;
  return h < 10 ? `${one(h)} h` : `${int(h)} h`;
}

export function timeAgo(ms: number) {
  const rtf = formats.relative;
  const diff = (ms - Date.now()) / 1000;
  const abs = Math.abs(diff);
  if (abs < 60) return rtf.format(Math.round(diff), "second");
  if (abs < 3600) return rtf.format(Math.round(diff / 60), "minute");
  if (abs < 86_400) return rtf.format(Math.round(diff / 3600), "hour");
  if (abs < 86_400 * 30) return rtf.format(Math.round(diff / 86_400), "day");
  if (abs < 86_400 * 365) return rtf.format(Math.round(diff / (86_400 * 30)), "month");
  return rtf.format(Math.round(diff / (86_400 * 365)), "year");
}

export const date = (ms: number) => formats.date.format(ms);
export const shortDate = (ms: number) => formats.shortDate.format(ms);
export const dateTime = (ms: number) => formats.dateTime.format(ms);
export const monthName = (ms: number) => formats.month.format(ms);

/** Short weekday names, Monday first. */
export const weekdays = () => formats.weekdays;
