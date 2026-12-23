import type { ParticipantDetail } from "@los/shared";
import clsx from "clsx";
import { ChampionIcon } from "../../components/icons.tsx";
import { AccountDot } from "../../components/ui.tsx";
import { useT } from "../../i18n/index.tsx";
import { useStatic } from "../../lib/api.ts";
import { championName } from "../../lib/ddragon.ts";

/** Every player of the game, team by team, to choose whose game the tabs show. Followed accounts have their name written out. */
export function PlayerPicker({ players, focus, onFocus }: { players: ParticipantDetail[]; focus: ParticipantDetail; onFocus: (id: number) => void }) {
  const t = useT();
  const { data: statics } = useStatic();
  const teams = [...new Set(players.map((p) => p.teamId))];
  return (
    <div role="group" aria-label={t.match.pickPlayer} className="flex flex-wrap gap-x-4 gap-y-1.5 text-sm">
      {teams.map((teamId) => (
        <div key={teamId} role="group" aria-label={teamId === focus.teamId ? t.common.yourTeam : t.common.enemyTeam} className="flex flex-wrap gap-1 not-first:border-l not-first:border-line not-first:pl-4 max-sm:not-first:border-0 max-sm:not-first:pl-0">
          {players
            .filter((p) => p.teamId === teamId)
            .map((p) => {
              const name = `${p.gameName ? `${p.gameName} · ` : ""}${championName(statics, p.championId)}`;
              const picked = p === focus;
              return (
                <button
                  key={p.participantId}
                  type="button"
                  aria-pressed={picked}
                  aria-label={name}
                  title={name}
                  onClick={() => onFocus(p.participantId)}
                  className={clsx("flex items-center gap-1.5 rounded-lg p-1 ring-inset", picked ? "bg-surface-3 text-ink ring-2 ring-accent" : "text-ink-2 hover:bg-surface-2 hover:text-ink")}
                >
                  <ChampionIcon id={p.championId} size={26} />
                  {p.color !== null && (
                    <span className="flex items-center gap-1.5 pr-1">
                      <AccountDot color={p.color} />
                      {p.gameName}
                    </span>
                  )}
                </button>
              );
            })}
        </div>
      ))}
    </div>
  );
}
