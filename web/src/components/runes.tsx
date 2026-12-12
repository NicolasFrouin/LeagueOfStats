import { useStatic } from "../lib/api.ts";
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

/** A whole rune page with names: the primary tree and its four runes, the secondary tree and its two, the shards. */
export function RunePage({ primaryStyle, subStyle, runes, shards }: { primaryStyle: number; subStyle: number; runes: number[]; shards: number[] }) {
  const { data } = useStatic();
  const name = (id: number) => data?.runes[id]?.name ?? "";
  const line = (id: number, size: number) => (
    <li key={id} className="flex items-center gap-2.5 text-sm">
      <RuneIcon id={id} size={size} />
      <span className={size > 30 ? "font-medium text-ink" : "text-ink-2"}>{name(id)}</span>
    </li>
  );
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div>
        <div className="mb-2 flex items-center gap-2 text-xs font-semibold tracking-wide text-ink-3 uppercase">
          <RuneIcon id={primaryStyle} size={16} />
          {name(primaryStyle)}
        </div>
        <ul className="space-y-1.5">{runes.slice(0, 4).map((id, i) => line(id, i === 0 ? 36 : 26))}</ul>
      </div>
      <div className="space-y-4">
        <div>
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold tracking-wide text-ink-3 uppercase">
            <RuneIcon id={subStyle} size={16} />
            {name(subStyle)}
          </div>
          <ul className="space-y-1.5">{runes.slice(4).map((id) => line(id, 26))}</ul>
        </div>
        {!!shards.length && (
          <ul className="space-y-1">
            {shards.map((id, i) => (
              <li key={i} className="flex items-center gap-2.5 text-xs text-ink-2">
                <RuneIcon id={id} size={18} className="rounded-full bg-surface-3 p-0.5" />
                {name(id)}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
