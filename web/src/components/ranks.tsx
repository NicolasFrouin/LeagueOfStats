import { ladderParts, type PlayerRank, type RankedQueueType } from "@los/shared";
import { ladderName, rankName, useT } from "../i18n/index.tsx";
import { pct } from "../lib/format.ts";
import { rankIn } from "../lib/ranks.ts";
import { GameIcon, rankCrest } from "./gameIcons.tsx";

/** A player's crest and rank, with the season's record when there is room for it; null is a rank Riot could not be asked for. */
export function RankCell({ ranks, queue, record = false }: { ranks: PlayerRank[] | null; queue: RankedQueueType; record?: boolean }) {
  const t = useT();
  const size = record ? 28 : 24;
  if (!ranks) {
    return (
      <span className="text-ink-3" title={t.ranks.unknown}>
        –
      </span>
    );
  }
  const rank = rankIn(ranks, queue);
  if (!rank) {
    return (
      <span className="flex items-center gap-2 text-ink-3">
        <GameIcon src={rankCrest(null)} size={size} />
        {t.ranks.unranked}
      </span>
    );
  }
  const lp = t.common.lpValue(rank.lp);
  const season = `${t.common.record(rank.wins, rank.losses)} · ${pct(rank.wins / Math.max(1, rank.wins + rank.losses))}`;
  const other = rank.queueType !== queue && `${t.ranked.queues[rank.queueType as RankedQueueType]} · `;
  return (
    <div className="flex items-center gap-2" title={record ? undefined : season}>
      <GameIcon src={rankCrest(rank.tier)} size={size} />
      <div className="min-w-0 whitespace-nowrap">
        <div className="text-ink">
          {rankName(t, rank.tier, rank.division)}
          {record && <span className="text-ink-2"> · {lp}</span>}
        </div>
        <div className="text-xs text-ink-2">
          {other}
          {record ? season : lp}
        </div>
      </div>
    </div>
  );
}

/** "Gold II" with its crest, for the average of a team. */
export function AverageRank({ value, children }: { value: number; children: (rank: string) => string }) {
  const t = useT();
  return (
    <span className="inline-flex items-center gap-1.5">
      <GameIcon src={rankCrest(ladderParts(value).tier)} size={18} />
      {children(ladderName(t, value, { withLp: false }))}
    </span>
  );
}
