import { beats, deathDamage, FEAT_GROUPS, type Feat, type FeatGroup, type ParticipantDetail } from "@los/shared";
import { FeatName, featValue } from "../../components/FeatName.tsx";
import { DeathDamageCard, KillDamageCard } from "../../components/Feats.tsx";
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
  const groups = (Object.entries(FEAT_GROUPS) as [FeatGroup, readonly Feat[]][])
    .map(([group, feats]) => ({
      group,
      rows: feats
        .filter((feat) => of(focus, feat) > 0)
        // The focused player keeps a tie.
        .map((feat) => ({ feat, value: of(focus, feat), best: players.reduce((best, p) => (beats(feat, of(p, feat), of(best, feat)) ? p : best), focus) })),
    }))
    .filter((g) => g.rows.length);
  return (
    <Card className="pb-2">
      <CardHeader title={t.match.feats(label(focus))} subtitle={[t.match.featsSubtitle, feats.form && t.feats.forms[feats.form]].filter(Boolean).join(" · ")} />
      {multikills && <MultikillTiles>{(i) => ({ value: int(multikills[i]) })}</MultikillTiles>}
      {groups.length ? (
        <div className="overflow-x-auto px-4">
          <table className="w-full text-sm">
            {groups.map(({ group, rows }, i) => (
              <tbody key={group} className="tnum">
                <tr className="text-xs text-ink-2">
                  <th scope="colgroup" className="pt-3 pb-1.5 text-left text-[11px] font-semibold tracking-wide text-ink-3 uppercase">
                    {t.feats.groups[group]}
                  </th>
                  <th className="pt-3 text-right font-medium">{i === 0 && t.match.thisGame}</th>
                  <th className="pt-3 pl-3 text-right font-medium">{i === 0 && t.match.gameBest}</th>
                </tr>
                {rows.map(({ feat, value, best }) => (
                  <tr key={feat} className="border-t border-line">
                    <td className="py-1.5 pr-2 text-ink">
                      <FeatName feat={feat} />
                    </td>
                    <td className="text-right font-medium text-ink">{featValue(feat, value)}</td>
                    <td className="pl-3 text-right">
                      <button
                        type="button"
                        onClick={() => onFocus(best.participantId)}
                        title={`${label(best)} · ${championName(statics, best.championId)}`}
                        className="inline-flex items-center gap-1.5 text-ink-2 hover:text-ink"
                      >
                        {featValue(feat, of(best, feat))}
                        <ChampionIcon id={best.championId} size={18} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            ))}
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
      deaths={{ n: deaths?.n ?? 0, ...deathDamage(deaths?.damage ?? [], 6) }}
      game={{ name: focus.gameName || championName(statics, focus.championId), deaths: focus.deaths }}
    />
  );
}
