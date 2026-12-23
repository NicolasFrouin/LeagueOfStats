import { Radar } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { useT } from "../i18n/index.tsx";
import { useAccounts, useCan, useLive, useStatic } from "../lib/api.ts";
import { isArena } from "../lib/arena.ts";
import { championName, queueName } from "../lib/ddragon.ts";
import { useFilters } from "../lib/filters.ts";
import { clock } from "../lib/format.ts";
import { ChampionIcon } from "./icons.tsx";
import { AccountDot } from "./ui.tsx";

/** "Now playing": one strip per tracked account currently in a game (spectator-v5). */
export function LiveBanner({ accounts: picked }: { accounts: string[] }) {
  const t = useT();
  const live = useLive();
  const accounts = useAccounts();
  const { data: statics } = useStatic();
  const { search } = useFilters();
  const scout = useCan()("liveScout");
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const games = (live.data ?? []).filter((g) => !picked.length || picked.includes(g.puuid));
  if (!games.length) return null;

  return (
    <div className="mb-4 space-y-2">
      {games.map((g) => {
        const a = accounts.data?.find((x) => x.puuid === g.puuid);
        const me = g.participants.find((p) => p.puuid === g.puuid);
        return (
          <div key={g.puuid} className="flex flex-wrap items-center gap-4 rounded-xl border border-line bg-surface px-4 py-3">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-good-text uppercase">
              <span className="size-2 animate-pulse rounded-full bg-good" />
              {t.live.inGame}
            </span>
            <ChampionIcon id={g.championId} size={36} className="rounded-lg" />
            <div>
              <div className="flex items-center gap-1.5 text-sm font-semibold">
                <AccountDot color={a?.color} />
                {a?.gameName ?? t.live.account} · {championName(statics, g.championId)}
              </div>
              <div className="text-xs text-ink-2">
                {queueName(t, statics, g.queueId, g.gameMode)} · {g.gameStartTime ? clock((now - g.gameStartTime) / 1000) : t.live.loading}
              </div>
            </div>
            {scout && (
              <Link
                to={{ pathname: `/live/${g.puuid}`, search }}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line px-2.5 text-sm text-ink hover:bg-surface-2"
              >
                <Radar size={15} />
                {t.live.scout}
              </Link>
            )}
            <div className="ml-auto flex gap-4">
              {/* Riot does not tell Arena's teams before the end. */}
              {(isArena(g) ? [null] : [100, 200]).map((team) => (
                <div key={team} className="flex flex-wrap gap-0.5" title={team === null ? t.arena.players : team === me?.teamId ? t.common.yourTeam : t.common.enemyTeam}>
                  {g.participants
                    .filter((p) => team === null || p.teamId === team)
                    .map((p, i) => (
                      <ChampionIcon key={`${p.championId}-${i}`} id={p.championId} size={24} className={p.puuid === g.puuid ? "ring-2 ring-accent" : ""} />
                    ))}
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
