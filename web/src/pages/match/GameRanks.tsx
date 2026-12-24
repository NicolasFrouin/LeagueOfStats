import type { MatchDetailDto } from "@los/shared";
import { Button } from "../../components/ui.tsx";
import { useT } from "../../i18n/index.tsx";
import { useCan, type useRanksToday } from "../../lib/api.ts";
import { errorOf } from "../../lib/errors.ts";
import { date, span } from "../../lib/format.ts";
import { rankedQueueOf } from "../../lib/ranks.ts";

const HOUR = 60 * 60_000;

/**
 * Over the scoreboards, when the ranks they show were read; or, for a game whose ranks were not kept, the button that asks
 * Riot for today's.
 */
export function GameRanksNote({ match: m, today }: { match: MatchDetailDto; today: ReturnType<typeof useRanksToday> }) {
  const t = useT();
  const mayAsk = useCan()("liveScout");
  const queue = t.ranked.queues[rankedQueueOf(m.queueId)];
  if (m.ranks) {
    const delay = m.ranks.takenAt - (m.start + m.duration * 1000);
    return <p className="px-1 text-xs text-ink-2">{delay < HOUR ? t.ranks.readAfter(queue) : t.ranks.readLater(queue, span(delay))}</p>;
  }
  if (!today.data && !mayAsk) return null;
  return (
    <div className="flex min-h-8.5 flex-wrap items-center gap-x-3 gap-y-2 px-1 text-xs text-ink-2">
      {!today.data && (
        <Button onClick={() => void today.refetch()} disabled={today.isFetching}>
          {today.isFetching ? t.ranks.asking : t.ranks.button}
        </Button>
      )}
      <span role="status">
        {today.data ? t.ranks.readToday(queue, date(m.start)) : today.error && !today.isFetching ? <span className="text-bad-text">{errorOf(t, today.error)}</span> : t.ranks.note}
      </span>
    </div>
  );
}
