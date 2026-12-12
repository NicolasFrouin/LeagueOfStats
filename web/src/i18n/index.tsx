import { isApex, ladderParts, LANGUAGES, type Language } from "@los/shared";
import { createContext, Fragment, useContext, useEffect, useState, type ReactNode } from "react";
import { setFormatLocale } from "../lib/format.ts";
import { en, type Messages } from "./en.tsx";
import { fr } from "./fr.tsx";

const MESSAGES: Record<Language, Messages> = { en, fr };
const STORAGE_KEY = "los-language";

function savedLanguage(): Language {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && saved in LANGUAGES) return saved as Language;
  } catch {
    // Storage can be off (private window): English it is.
  }
  return "en";
}

interface I18n {
  language: Language;
  t: Messages;
  /** Data Dragon locale for champion, item, rune and spell names. */
  ddragonLocale: string;
  setLanguage: (language: Language) => void;
}

const I18nContext = createContext<I18n | null>(null);

/** English unless the viewer picked another language; the choice is kept in this browser. */
export function I18nProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<Language>(savedLanguage);
  const t = MESSAGES[language];
  // Formatting helpers are plain functions: set their locale before anything below renders.
  setFormatLocale(LANGUAGES[language].intl, { perfect: t.common.perfectKda });

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const setLanguage = (next: Language) => {
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // The choice still applies for this visit.
    }
    setLanguageState(next);
  };

  return (
    <I18nContext.Provider value={{ language, t, ddragonLocale: LANGUAGES[language].ddragon, setLanguage }}>
      {/* Remount on change, so every date, number and name is formatted again. */}
      <Fragment key={language}>{children}</Fragment>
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
