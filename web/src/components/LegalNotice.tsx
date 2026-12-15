import clsx from "clsx";
import { useT } from "../i18n/index.tsx";

/** AGPL-3.0 §13: users of a network deployment must be offered its source. A fork points this at its own. */
export const SOURCE_URL = "https://github.com/NicolasFrouin/LeagueOfStats";

/** Riot's required notice for products built on its API, and the link to the source code. */
export function LegalNotice({ className }: { className?: string }) {
  const t = useT();
  return (
    <footer className={clsx("text-xs leading-relaxed text-ink-3", className)}>
      <p>{t.legal.riot}</p>
      <p className="mt-1.5">
        <a href={SOURCE_URL} target="_blank" rel="noreferrer" className="underline decoration-line underline-offset-2 hover:text-ink-2">
          {t.legal.source}
        </a>
        {" · "}
        <a href={`${SOURCE_URL}/blob/main/LICENSE`} target="_blank" rel="noreferrer" className="underline decoration-line underline-offset-2 hover:text-ink-2">
          {t.legal.license}
        </a>
      </p>
    </footer>
  );
}
