import { TIME_FEATS, type Feat } from "@los/shared";
import { Info } from "lucide-react";
import { useT } from "../i18n/index.tsx";
import { clock, int } from "../lib/format.ts";
import { HoverCard } from "./HoverCard.tsx";

/** A feat's name, and what Riot counts under it on hover, focus or tap. */
export function FeatName({ feat }: { feat: Feat }) {
  const t = useT();
  const name = t.feats.names[feat];
  const help = t.feats.help[feat];
  return (
    <HoverCard
      content={() => (
        <div className="rounded-lg border border-line bg-surface p-3 text-xs shadow-lg">
          <div className="font-semibold text-ink">{name}</div>
          <p className="mt-1 leading-relaxed text-ink-2">{help}</p>
        </div>
      )}
    >
      <button type="button" aria-label={`${name}. ${help}`} className="group cursor-help text-left">
        {name}
        {/* Never alone on the next line. */}
        {"\u00a0"}
        <Info aria-hidden size={13} className="inline align-[-2px] text-ink-3 group-hover:text-ink-2 group-focus-visible:text-ink-2" />
      </button>
    </HoverCard>
  );
}

/** One game's count: a time for the feats that are a moment of the game. */
export const featValue = (feat: Feat, value: number) => (TIME_FEATS.includes(feat) ? clock(value) : int(value));
