import { useState } from "react";
import { Link } from "react-router";
import { useT } from "../i18n/index.tsx";
import { useStatic } from "../lib/api.ts";
import { matchLink } from "../lib/filters.ts";
import { pct } from "../lib/format.ts";
import type { RuneAverages as Row } from "../lib/runes.ts";
import { RuneIcon } from "./icons.tsx";
import { Button, Card, CardHeader } from "./ui.tsx";

const ROWS = 6;
const COLUMNS = "grid grid-cols-[minmax(0,1fr)_4.5rem_4.5rem] gap-x-3";

/** What each rune does per game, and the best game: a click opens it on its runes. */
export function RuneAverages({ title, rows, search }: { title: string; rows: Row[]; search: string }) {
  const t = useT();
  const { data } = useStatic();
  const [all, setAll] = useState(false);
  if (!rows.length) return null;
  return (
    <Card className="flex flex-col">
      <CardHeader title={title} subtitle={t.runes.averagesSubtitle} />
      <div className="@container flex-1 px-4 pb-2">
        <div aria-hidden className="grid gap-x-4 pb-1.5 text-xs text-ink-2 @lg:grid-cols-[2fr_3fr]">
          <span className={`${COLUMNS} pl-10 text-right @lg:col-start-2 @lg:pl-0`}>
            <span className="col-start-2">{t.runes.average}</span>
            <span>{t.runes.best}</span>
          </span>
        </div>
        <ul>
          {(all ? rows : rows.slice(0, ROWS)).map((r) => (
            <li key={r.id} className="grid items-center gap-x-4 gap-y-1 border-t border-line py-2 @lg:grid-cols-[2fr_3fr]">
              <div className="flex min-w-0 items-center gap-3">
                <RuneIcon id={r.id} size={28} />
                <span className="min-w-0">
                  <span className="block truncate text-sm text-ink">{data?.runes[r.id]?.name ?? t.icons.rune}</span>
                  <span className="tnum block text-xs text-ink-3">{t.runes.games(r.games)}</span>
                </span>
              </div>
              <ul className="space-y-0.5 pl-10 text-xs @lg:pl-0">
                {r.lines.map((l) => (
                  <li key={l.label} className={`${COLUMNS} tnum items-baseline leading-5`}>
                    <span className="text-ink-2">
                      {l.label} {l.reached !== null && <span className="inline-block text-ink-3">{t.runes.reached(pct(l.reached))}</span>}
                    </span>
                    <span className="text-right font-semibold text-ink">
                      <span className="sr-only">{t.runes.average} </span>
                      {l.average ?? "–"}
                    </span>
                    <span className="text-right">
                      <span className="sr-only">{t.runes.best} </span>
                      {l.best ? (
                        <Link to={gameRunes(l.best.matchId, l.best.puuid, search)} title={t.runes.openBest} className="text-accent hover:underline">
                          {l.best.value}
                        </Link>
                      ) : (
                        "–"
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </div>
      {rows.length > ROWS && (
        <div className="border-t border-line px-2 py-1.5">
          <Button variant="ghost" onClick={() => setAll(!all)}>
            {all ? t.items.showLess : t.items.showAll(rows.length)}
          </Button>
        </div>
      )}
    </Card>
  );
}

/** The game's tab with the player's runes. */
function gameRunes(matchId: string, puuid: string, search: string) {
  const link = matchLink(matchId, puuid, search);
  return { ...link, pathname: `${link.pathname}/player` };
}
