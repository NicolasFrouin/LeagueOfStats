import { deathSources, FEATS, type Feat, type ParticipantDetail } from "@los/shared";
import { DeathDamageCard, KillDamageCard } from "../../components/ChampionFeats.tsx";
import { ChampionIcon } from "../../components/icons.tsx";
import { MultikillTiles } from "../../components/Multikills.tsx";
import { Card, CardHeader, EmptyState } from "../../components/ui.tsx";
import { useT } from "../../i18n/index.tsx";
import { useStatic } from "../../lib/api.ts";
import { championName } from "../../lib/ddragon.ts";
import { int } from "../../lib/format.ts";

const NO_DAMAGE = { n: 0, damage: [] };

/** The focused player's multikills and feats in this one game, each feat beside the best of the ten players. */
export function GameFeats({ players, focus, onFocus }: { players: ParticipantDetail[]; focus: ParticipantDetail; onFocus: (id: number) => void }) {
  const t = useT();
  const { data: statics } = useStatic();
  const label = (p: ParticipantDetail) => p.gameName || championName(statics, p.championId);
  const { feats, multikills } = focus;
  if (!multikills && !feats.counts) return null;

  const of = (p: ParticipantDetail, feat: Feat) => p.feats.counts?.[feat] ?? 0;
  const rows = FEATS.filter((feat) => of(focus, feat) > 0).map((feat) => ({
    feat,
    value: of(focus, feat),
    // The focused player keeps a tie.
    best: players.reduce((best, p) => (of(p, feat) > of(best, feat) ? p : best), focus),
  }));
  return (
    <Card className="pb-2">
      <CardHeader title={t.match.feats(label(focus))} subtitle={[t.match.featsSubtitle, feats.form && t.feats.forms[feats.form]].filter(Boolean).join(" · ")} />
      {multikills && <MultikillTiles>{(i) => ({ value: int(multikills[i]) })}</MultikillTiles>}
      {rows.length ? (
        <div className="overflow-x-auto px-4 pt-2">
          <table className="w-full text-sm">
            <thead className="text-xs text-ink-2">
              <tr>
                <th className="py-1.5 text-left font-medium">{t.feats.feat}</th>
                <th className="text-right font-medium">{t.match.thisGame}</th>
                <th className="pl-3 text-right font-medium">{t.match.gameBest}</th>
              </tr>
            </thead>
            <tbody className="tnum">
              {rows.map(({ feat, value, best }) => (
                <tr key={feat} className="border-t border-line">
                  <td className="py-1.5 pr-2 text-ink">{t.feats.names[feat]}</td>
                  <td className="text-right font-medium text-ink">{int(value)}</td>
                  <td className="pl-3 text-right">
                    <button
                      type="button"
                      onClick={() => onFocus(best.participantId)}
                      title={`${label(best)} · ${championName(statics, best.championId)}`}
                      className="inline-flex items-center gap-1.5 text-ink-2 hover:text-ink"
                    >
                      {int(of(best, feat))}
                      <ChampionIcon id={best.championId} size={18} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState title={t.match.noFeats} />
      )}
    </Card>
  );
}

/** What the focused player's kills were made of, from the game's timeline. */
export function GameKills({ focus }: { focus: ParticipantDetail }) {
  const { data: statics } = useStatic();
  const { feats, stats } = focus;
  const casts = [stats.spell1Casts, stats.spell2Casts, stats.spell3Casts, stats.spell4Casts].map((n) => n ?? 0);
  return (
    <KillDamageCard
      // Another player starts over on the scope that has something to show.
      key={focus.participantId}
      championId={focus.championId}
      data={{ kills: feats.kills ?? NO_DAMAGE, assists: feats.assists ?? NO_DAMAGE, casts: { games: casts.some((n) => n > 0) ? 1 : 0, total: casts } }}
      game={{ name: focus.gameName || championName(statics, focus.championId), kills: focus.kills, assists: focus.assists }}
    />
  );
}

/** What hurt the focused player the most before their deaths. */
export function GameDeaths({ focus }: { focus: ParticipantDetail }) {
  const { data: statics } = useStatic();
  const { deaths } = focus.feats;
  return (
    <DeathDamageCard
      deaths={{ n: deaths?.n ?? 0, ...deathSources(deaths?.damage ?? [], 6) }}
      game={{ name: focus.gameName || championName(statics, focus.championId), deaths: focus.deaths }}
    />
  );
}
