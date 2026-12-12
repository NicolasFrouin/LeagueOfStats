import { isApex, ladderParts, LANGUAGES, type Language } from "@los/shared";
import { createContext, Fragment, useContext, useEffect, useState, type ReactNode } from "react";
import { CLOCKS, DATE_FORMATS, setFormatLocale, type Clock, type DateFormat } from "../lib/format.ts";
import { en, type Messages } from "./en.tsx";
import { fr } from "./fr.tsx";

const MESSAGES: Record<Language, Messages> = { en, fr };
const STORAGE_KEY = "los-prefs";
const OLD_LANGUAGE_KEY = "los-language";

/** Display preferences, kept in this browser. "auto" follows the browser. */
export interface Prefs {
  language: Language | "auto";
  dateFormat: DateFormat;
  clock: Clock;
}

const DEFAULTS: Prefs = { language: "auto", dateFormat: "auto", clock: "auto" };

function browserLanguages(): readonly string[] {
  return typeof navigator === "undefined" ? [] : navigator.languages?.length ? navigator.languages : [navigator.language];
}

/** The first browser language the app speaks, else English. */
export function browserLanguage(): Language {
  for (const tag of browserLanguages()) {
    const code = tag.toLowerCase().split("-")[0];
    if (code in LANGUAGES) return code as Language;
  }
  return "en";
}

/** Dates and numbers use the browser's own regional variant when it matches the language (en-US, fr-CA...). */
function intlTag(language: Language): string {
  const regional = browserLanguages().find((tag) => tag.toLowerCase().split("-")[0] === language && tag.includes("-"));
  return regional ?? LANGUAGES[language].intl;
}

function loadPrefs(): Prefs {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as Partial<Prefs> | null;
    const oldLanguage = localStorage.getItem(OLD_LANGUAGE_KEY);
    const language = saved?.language ?? oldLanguage;
    return {
      language: language === "auto" || (language && language in LANGUAGES) ? (language as Prefs["language"]) : "auto",
      dateFormat: DATE_FORMATS.includes(saved?.dateFormat as DateFormat) ? (saved!.dateFormat as DateFormat) : "auto",
      clock: CLOCKS.includes(saved?.clock as Clock) ? (saved!.clock as Clock) : "auto",
    };
  } catch {
    return DEFAULTS;
  }
}

interface I18n {
  /** The language in use: the chosen one, or the browser's. */
  language: Language;
  t: Messages;
  /** Data Dragon locale for champion, item, rune and spell names. */
  ddragonLocale: string;
  /** Locale tag for dates and numbers. */
  intl: string;
  prefs: Prefs;
  setPrefs: (patch: Partial<Prefs>) => void;
}

const I18nContext = createContext<I18n | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefsState] = useState<Prefs>(loadPrefs);
  const language = prefs.language === "auto" ? browserLanguage() : prefs.language;
  const t = MESSAGES[language];
  const intl = intlTag(language);
  // Formatting helpers are plain functions: set their locale before anything below renders.
  setFormatLocale(intl, { perfect: t.common.perfectKda }, prefs);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const setPrefs = (patch: Partial<Prefs>) => {
    const next = { ...prefs, ...patch };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      localStorage.removeItem(OLD_LANGUAGE_KEY);
    } catch {
      // Storage can be off (private window): the choice still applies for this visit.
    }
    setPrefsState(next);
  };

  return (
    <I18nContext.Provider value={{ language, t, ddragonLocale: LANGUAGES[language].ddragon, intl, prefs, setPrefs }}>
      {/* Remount on change, so every date, number and name is formatted again. */}
      <Fragment key={`${language}|${prefs.dateFormat}|${prefs.clock}`}>{children}</Fragment>
    </I18nContext.Provider>
  );
}

export function useI18n(): I18n {
  const context = useContext(I18nContext);
  if (!context) throw new Error("useI18n needs an I18nProvider above it");
  return context;
}

export const useT = () => useI18n().t;

export function rankName(t: Messages, tier: string, division: string | null): string {
  const name = t.tiers[tier as keyof Messages["tiers"]] ?? tier;
  return isApex(tier) || !division ? name : `${name} ${division}`;
}

/** "Gold II 54 LP" / "Or II 54 PL"; the apex tiers share one scale and read "Master+". */
export function ladderName(t: Messages, value: number, { withLp = true } = {}): string {
  const { tier, division, lp } = ladderParts(value);
  const name = division === null ? t.apexTiers : rankName(t, tier, division);
  return withLp ? `${name} ${t.common.lpValue(lp)}` : name;
}

export type { Messages };
