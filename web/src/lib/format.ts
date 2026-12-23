/**
 * Number and date formatting. The I18nProvider sets the locale and the date preferences before the app renders
 * (and remounts the app when they change), so these stay plain functions.
 */
export const DATE_FORMATS = ["auto", "dmy", "mdy", "ymd"] as const;
export type DateFormat = (typeof DATE_FORMATS)[number];
export const CLOCKS = ["auto", "24", "12"] as const;
export type Clock = (typeof CLOCKS)[number];

export interface DatePrefs {
  dateFormat: DateFormat;
  clock: Clock;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Year-month-day has no locale that formats both full and short dates that way, so it is built by hand. */
const isoDate = { format: (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; } };
const isoShort = { format: (ms: number) => { const d = new Date(ms); return `${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; } };

function makeDateFormats(tag: string, { dateFormat, clock }: DatePrefs) {
  const hour12 = clock === "auto" ? undefined : clock === "12";
  const time = new Intl.DateTimeFormat(tag, { hour: "2-digit", minute: "2-digit", hour12 });
  if (dateFormat === "auto") {
    return {
      date: new Intl.DateTimeFormat(tag, { day: "numeric", month: "short", year: "numeric" }),
      shortDate: new Intl.DateTimeFormat(tag, { day: "numeric", month: "short" }),
      dateTime: new Intl.DateTimeFormat(tag, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12 }),
      hour: new Intl.DateTimeFormat(tag, { hour: "numeric", hour12 }),
      time,
    };
  }
  const numeric = dateFormat === "dmy" ? "en-GB" : "en-US";
  const date = dateFormat === "ymd" ? isoDate : new Intl.DateTimeFormat(numeric, { day: "2-digit", month: "2-digit", year: "numeric" });
  const shortDate = dateFormat === "ymd" ? isoShort : new Intl.DateTimeFormat(numeric, { day: "2-digit", month: "2-digit" });
  return {
    date,
    shortDate,
    dateTime: { format: (ms: number) => `${shortDate.format(ms)} ${time.format(ms)}` },
    hour: new Intl.DateTimeFormat(tag, { hour: "numeric", hour12 }),
    time,
  };
}

function makeFormats(tag: string, prefs: DatePrefs) {
  return {
    int: new Intl.NumberFormat(tag, { maximumFractionDigits: 0 }),
    one: new Intl.NumberFormat(tag, { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
    two: new Intl.NumberFormat(tag, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    compact: new Intl.NumberFormat(tag, { notation: "compact", maximumFractionDigits: 1 }),
    percent: new Intl.NumberFormat(tag, { style: "percent", maximumFractionDigits: 0 }),
    relative: new Intl.RelativeTimeFormat(tag, { numeric: "auto" }),
    month: new Intl.DateTimeFormat(tag, { month: "short" }),
    // 1 January 2024 was a Monday.
    weekdays: Array.from({ length: 7 }, (_, i) => new Intl.DateTimeFormat(tag, { weekday: "short" }).format(new Date(2024, 0, 1 + i)).replace(/\.$/, "")),
    ...makeDateFormats(tag, prefs),
  };
}

const DEFAULT_PREFS: DatePrefs = { dateFormat: "auto", clock: "auto" };
let current = { tag: "en-GB", prefs: DEFAULT_PREFS };
let words = { perfect: "Perfect" };
let formats = makeFormats(current.tag, current.prefs);

export function setFormatLocale(tag: string, translated: { perfect: string }, prefs: DatePrefs = DEFAULT_PREFS) {
  words = translated;
  if (tag === current.tag && prefs.dateFormat === current.prefs.dateFormat && prefs.clock === current.prefs.clock) return;
  current = { tag, prefs };
  formats = makeFormats(tag, prefs);
}

/** How a date would read with given preferences, for the Settings previews: 25 March, 21:30, so day, month and clock all show. */
export function sampleDate(tag: string, prefs: DatePrefs) {
  const f = makeDateFormats(tag, prefs);
  const ms = new Date(new Date().getFullYear(), 2, 25, 21, 30).getTime();
  return `${f.date.format(ms)}, ${f.time.format(ms)}`;
}

export const int = (n: number) => formats.int.format(n);
export const one = (n: number) => formats.one.format(n);
/** A dash when there is nothing to average. */
export const oneOrDash = (n: number | null) => (n === null ? "–" : one(n));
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
/** An hour of the day with the chosen clock: "15", "3 pm", "15 h". */
export const hourOfDay = (h: number) => formats.hour.format(new Date(2024, 0, 1, h));

/** Short weekday names, Monday first. */
export const weekdays = () => formats.weekdays;
