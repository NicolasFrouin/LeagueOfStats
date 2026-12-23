import clsx from "clsx";
import { useT } from "../i18n/index.tsx";
import { useStatic } from "../lib/api.ts";
import { runeResults } from "../lib/runes.ts";
import { RuneIcon } from "./icons.tsx";

/** One game's runes in a line: keystone, the other primary runes, the secondary ones, then the stat shards. */
export function RuneRow({ runes, shards, size = 22 }: { runes: number[]; shards: number[]; size?: number }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <RuneIcon id={runes[0]} size={size + 8} />
      {runes.slice(1, 4).map((id, i) => (
        <RuneIcon key={`p${i}`} id={id} size={size} />
      ))}
      <span className="mx-1 h-4 w-px bg-line" aria-hidden />
      {runes.slice(4).map((id, i) => (
        <RuneIcon key={`s${i}`} id={id} size={size} />
      ))}
      {!!shards.length && <span className="mx-1 h-4 w-px bg-line" aria-hidden />}
      {shards.map((id, i) => (
        <RuneIcon key={`f${i}`} id={id} size={size - 6} className="rounded-full bg-surface-3 p-0.5" />
      ))}
    </span>
  );
}

/**
 * A whole rune page as the client's end of game has it: each rune with what it did, tree by tree, then the shards. `vars`
 * are the numbers Riot keeps for each rune, in the same order.
 */
export function RunePage({ primaryStyle, subStyle, runes, shards, vars }: { primaryStyle: number; subStyle: number; runes: number[]; shards: number[]; vars: number[][] }) {
  const t = useT();
  const { data } = useStatic();
  const name = (id: number) => data?.runes[id]?.name ?? "";
  const line = (id: number, keystone: boolean) => {
    const results = runeResults(id, data?.runes[id]?.stats, vars[runes.indexOf(id)]);
    return (
      <li key={id} className="flex items-center gap-3 border-t border-line py-2">
        <span className="flex w-10 shrink-0 justify-center">
          <RuneIcon id={id} size={keystone ? 40 : 28} />
        </span>
        <div className="grid min-w-0 flex-1 items-center gap-x-4 gap-y-0.5 @sm:grid-cols-[2fr_3fr]">
          <span className={clsx("text-sm", keystone ? "font-semibold text-ink" : "text-ink")}>{name(id)}</span>
          {results.length ? (
            <ul className="text-xs text-ink-2">
              {results.map((r) => (
                <li key={r.label} className="flex justify-between gap-3 leading-5">
                  <span>{r.label}</span>
                  <span className={clsx("tnum shrink-0 whitespace-nowrap", r.value ? "font-semibold text-ink" : "text-ink-3")}>{r.value ?? t.runes.never}</span>
                </li>
              ))}
            </ul>
          ) : (
            <span className="text-right text-xs text-ink-3 max-@sm:hidden" title={t.runes.notCounted}>
              –
            </span>
          )}
        </div>
      </li>
    );
  };
  const tree = (id: number, of: number[]) => (
    <div>
      <div className="mb-1.5 flex items-center gap-2 text-xs font-semibold tracking-wide text-ink-3 uppercase">
        <RuneIcon id={id} size={16} />
        {name(id)}
      </div>
      <ul>{of.map((rune) => line(rune, rune === runes[0]))}</ul>
    </div>
  );
  return (
    <div className="@container space-y-4">
      {tree(primaryStyle, runes.slice(0, 4))}
      {tree(subStyle, runes.slice(4))}
      {!!shards.length && (
        <ul className="flex flex-wrap gap-x-4 gap-y-1.5 border-t border-line pt-3">
          {shards.map((id, i) => (
            <li key={i} className="flex items-center gap-2 text-xs text-ink-2">
              <RuneIcon id={id} size={18} className="rounded-full bg-surface-3 p-0.5" />
              {name(id)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
