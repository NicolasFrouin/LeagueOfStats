import type { Ping } from "@los/shared";
import { Eye } from "lucide-react";
import type { ReactNode } from "react";
import { Fact, Tile } from "../components/facts.tsx";
import { GAME_ICONS, GameIcon, pingIcon } from "../components/gameIcons.tsx";
import { Card, CardHeader, Delta } from "../components/ui.tsx";
import { useT } from "../i18n/index.tsx";
import { compact, int, one, two } from "../lib/format.ts";
import type { RecapExtras, VisionStat, VisionSummary } from "../lib/recap.ts";
import { ChartCard } from "./kit.tsx";

const CONTROL_WARD_GOLD = 75;

/** Ping types, most used first: each with its icon from the ping wheel, its count and a bar against the most used. */
export function PingTiles({ pings, detail }: { pings: { ping: Ping; count: number }[]; detail?: (count: number) => ReactNode }) {
  const t = useT();
  const max = Math.max(1, ...pings.map((p) => p.count));
  return (
    <ul className="grid grid-cols-2 gap-x-5 gap-y-3 px-4 pt-1 pb-3 sm:grid-cols-3">
      {pings.map((p) => (
        <li key={p.ping} className="flex min-w-0 items-center gap-2.5">
          <GameIcon src={pingIcon(p.ping)} size={30} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-xs text-ink-2">{t.pings[p.ping]}</div>
            <div className="flex items-baseline gap-1.5">
              <span className="tnum text-sm font-semibold text-ink">{int(p.count)}</span>
              {detail && <span className="tnum truncate text-[11px] text-ink-3">{detail(p.count)}</span>}
            </div>
            <div className="mt-1 h-1 rounded-full bg-surface-3">
              <div className="h-1 rounded-full" style={{ width: `${Math.max(2, (p.count / max) * 100)}%`, background: "var(--s1)" }} />
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Every ping type used, most used first, with its icon from the ping wheel and a bar against the most used. */
export function PingsCard({ x, stale }: { x: Pick<RecapExtras, "pings" | "pingGames" | "pingTotal">; stale?: boolean }) {
  const t = useT();
  const perGame = (n: number) => two(n / Math.max(1, x.pingGames));
  return (
    <ChartCard
      title={t.recap.pings}
      subtitle={x.pingGames ? t.recap.pingsSubtitle(x.pingTotal, perGame(x.pingTotal)) : undefined}
      stale={stale}
      table={{
        columns: [t.recap.ping, t.recap.pingCount, t.recap.perGame],
        rows: x.pings.map((p) => [t.pings[p.ping], p.count, perGame(p.count)]),
      }}
    >
      {x.pings.length ? (
        <PingTiles pings={x.pings} detail={(n) => t.recap.perGameValue(perGame(n))} />
      ) : (
        <p className="px-4 pb-3 text-sm text-ink-3">{t.recap.noPings}</p>
      )}
    </ChartCard>
  );
}

/**
 * Wards and vision on Summoner's Rift: the year's totals in the recap, the average game on the dashboard.
 * A counter Riot sent for none of the games is left out; the gap to the lane opponent is always an average.
 */
export function VisionCard({ v, mode, stale }: { v: VisionSummary; mode: "total" | "average"; stale?: boolean }) {
  const t = useT();
  const s = v.stats;
  const show = (stat: VisionStat) => {
    const { sum, games } = s[stat];
    if (!games) return "–";
    return mode === "total" ? int(sum) : one(sum / games);
  };
  const has = (stat: VisionStat) => s[stat].games > 0;
  return (
    <Card className="pb-2">
      <CardHeader title={t.vision.title} subtitle={mode === "total" ? t.vision.totalSubtitle(v.games) : t.vision.averageSubtitle(v.games)} />
      <div className="fade-stale" data-stale={stale}>
      {!v.games ? (
        <p className="border-t border-line px-4 py-3 text-sm text-ink-3">{t.vision.none}</p>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-px border-t border-line bg-line">
            <Tile
              icon={<Eye aria-hidden className="size-7 shrink-0 text-ink-2" />}
              label={t.vision.score}
              value={show("score")}
              sub={v.minutes > 0 && t.vision.perMinute(two(s.score.sum / v.minutes))}
            />
            <Tile icon={<GameIcon src={GAME_ICONS.ward} size={28} className="rounded-md" />} label={t.vision.wardsPlaced} value={show("wardsPlaced")} />
            <Tile icon={<GameIcon src={GAME_ICONS.controlWard} size={28} className="rounded-md" />} label={t.vision.controlWards} value={show("controlWards")} />
            <Tile icon={<GameIcon src={GAME_ICONS.sweeper} size={28} className="rounded-md" />} label={t.vision.wardsKilled} value={show("wardsKilled")} />
          </dl>
          <dl className="divide-y divide-line border-t border-line">
            {has("controlBought") && (
              <Fact
                label={t.vision.controlBought}
                value={show("controlBought")}
                sub={mode === "total" && t.vision.controlGold(compact(s.controlBought.sum * CONTROL_WARD_GOLD))}
              />
            )}
            {has("wardTakedowns") && (
              <Fact label={t.vision.takedowns} value={show("wardTakedowns")} sub={has("wardTakedownsEarly") && t.vision.takedownsEarly(show("wardTakedownsEarly"))} />
            )}
            {has("wardsGuarded") && <Fact label={t.vision.guarded} value={show("wardsGuarded")} />}
            {has("unseenRecalls") && <Fact label={t.vision.unseenRecalls} value={show("unseenRecalls")} />}
            {has("visionDiff") && (
              <Fact
                label={t.vision.vsOpponent}
                value={<Delta value={s.visionDiff.sum / s.visionDiff.games} />}
                sub={t.vision.vsOpponentSub(s.visionDiff.games)}
              />
            )}
          </dl>
        </>
      )}
      </div>
    </Card>
  );
}
