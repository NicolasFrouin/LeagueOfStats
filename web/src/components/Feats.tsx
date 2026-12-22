import { CHAMPION_SOURCES, FEAT_GROUPS, RECORD_FEATS, TIME_FEATS, type ChampionSpellsDto, type DamageSource, type Feat, type FeatGroup, type FeatsDto, type FeatSums, type FeatTotal } from "@los/shared";
import { Flame, Package, PawPrint, Sparkles, Sword, Users, type LucideIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import { BarList, type BarListRow } from "../charts/BarList.tsx";
import { ChartCard } from "../charts/kit.tsx";
import { useT } from "../i18n/index.tsx";
import type { Messages } from "../i18n/en.tsx";
import { useChampionSpells, useStatic } from "../lib/api.ts";
import { abilityIcon, championName, passiveIcon } from "../lib/ddragon.ts";
import { matchLink } from "../lib/filters.ts";
import { clock, compact, date, int, one, pct, two } from "../lib/format.ts";
import { FeatName, featValue } from "./FeatName.tsx";
import { GAME_ICONS, GameIcon } from "./gameIcons.tsx";
import { ChampionIcon, ChampionLabel } from "./icons.tsx";
import { MultikillTiles } from "./Multikills.tsx";
import { Card, CardHeader, EmptyState, Segmented } from "./ui.tsx";

const ABILITIES: readonly DamageSource[] = ["q", "w", "e", "r"];

/** Rare things need their decimals ("0.08 per game"), common ones do not; the rarest must not read as never. */
export const average = (n: number) => (n >= 100 ? int(n) : n >= 1 ? one(n) : n > 0 && n < 0.005 ? `<${two(0.01)}` : two(n));

/** A best game, one click away. */
export function BestGame({ best, search, children }: { best: NonNullable<FeatTotal["best"]>; search: string; children: ReactNode }) {
  const t = useT();
  return (
    <Link to={matchLink(best.matchId, best.puuid, search)} title={t.feats.openGame(date(best.start))} className="text-ink underline decoration-line underline-offset-2 hover:decoration-accent">
      {children}
    </Link>
  );
}

/** A feat's average over the games Riot sent it for. */
export const featAverage = (feat: Feat, sum: FeatTotal) => (TIME_FEATS.includes(feat) ? clock(sum.total / sum.games) : average(sum.total / sum.games));

/** Multikills, then every feat that happened at least once, by subject: total, average and best game. */
export function FeatsCard({ data, forms = [], search, subtitle }: { data: FeatSums; forms?: FeatsDto["forms"]; search: string; subtitle: string }) {
  const t = useT();
  const groups = (Object.entries(FEAT_GROUPS) as [FeatGroup, readonly Feat[]][])
    .map(([group, feats]) => ({
      group,
      rows: feats.flatMap((feat) => {
        const sum = data.feats[feat];
        return sum?.best ? [{ feat, sum, best: sum.best }] : [];
      }),
    }))
    .filter((g) => g.rows.length);
  return (
    <Card className="@container pb-2">
      <CardHeader title={t.feats.title} subtitle={subtitle} />
      <MultikillTiles>
        {(i) => {
          const m = data.multikills[i];
          return {
            value: m.best ? <BestGame best={m.best} search={search}>{int(m.total)}</BestGame> : int(0),
            sub: m.total ? (m.games / m.total < 1.5 ? t.feats.perGame(average(m.total / m.games)) : t.feats.oneEvery(int(Math.round(m.games / m.total)))) : "\u00a0",
          };
        }}
      </MultikillTiles>
      {forms.length > 0 && (
        <p className="tnum px-4 pt-2 text-sm text-ink-2">
          {forms.map((f) => t.feats.form(t.feats.forms[f.form], f.games, pct(f.wins / f.games))).join(" · ")}
        </p>
      )}
      {groups.length ? (
        <div className="gap-8 px-4 @4xl:columns-2">
          {groups.map(({ group, rows }) => (
            <table key={group} className="w-full break-inside-avoid text-sm">
              <thead className="text-xs text-ink-2">
                <tr>
                  <th className="pt-3 pb-1.5 text-left text-[11px] font-semibold tracking-wide text-ink-3 uppercase">{t.feats.groups[group]}</th>
                  <th className="w-16 pt-3 text-right font-medium">{t.feats.total}</th>
                  <th className="w-20 pt-3 pl-3 text-right font-medium">{t.feats.average}</th>
                  <th className="w-28 pt-3 pl-3 text-right font-medium whitespace-nowrap">{t.feats.best}</th>
                </tr>
              </thead>
              <tbody className="tnum">
                {rows.map(({ feat, sum, best }) => (
                  <tr key={feat} className="border-t border-line">
                    <td className="py-1.5 pr-2 text-ink">
                      <FeatName feat={feat} />
                    </td>
                    <td className="text-right font-medium text-ink">{RECORD_FEATS.includes(feat) ? "–" : compact(sum.total)}</td>
                    <td className="pl-3 text-right text-ink-2">{featAverage(feat, sum)}</td>
                    <td className="pl-3 text-right">
                      <BestGame best={best} search={search}>
                        {featValue(feat, best.value)}
                      </BestGame>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ))}
        </div>
      ) : (
        <EmptyState title={t.feats.none} />
      )}
    </Card>
  );
}

/** What a damage source is called, for a champion's own abilities once Data Dragon answered. */
function sourceName(t: Messages, source: DamageSource, spells: ChampionSpellsDto | undefined) {
  const slot = ABILITIES.indexOf(source);
  if (slot >= 0) return spells?.spells[slot] ? `${"QWER"[slot]} · ${spells.spells[slot].name}` : "QWER"[slot];
  if (source === "passive" && spells?.passive) return spells.passive.name;
  return t.feats.sources[source as Exclude<DamageSource, "q" | "w" | "e" | "r">];
}

/** The sources without a piece of game art. */
const DRAWN: Partial<Record<DamageSource, LucideIcon>> = { attack: Sword, passive: Sparkles, summoner: Flame, other: Package, minion: Users, monster: PawPrint };

function SourceIcon({ source, spells, size = 22 }: { source: DamageSource; spells: ChampionSpellsDto | undefined; size?: number }) {
  const slot = ABILITIES.indexOf(source);
  const src = !spells ? null : slot >= 0 && spells.spells[slot] ? abilityIcon(spells.version, spells.spells[slot].image) : source === "passive" && spells.passive ? passiveIcon(spells.version, spells.passive.image) : null;
  if (src) return <img src={src} alt="" width={size} height={size} loading="lazy" className="shrink-0 rounded bg-surface-3" style={{ width: size, height: size }} />;
  if (source === "tower") return <GameIcon src={GAME_ICONS.tower} size={size} />;
  const Icon = DRAWN[source];
  return (
    <span aria-hidden className="flex shrink-0 items-center justify-center rounded bg-surface-3 text-ink-2" style={{ width: size, height: size }}>
      {Icon ? <Icon size={size * 0.6} /> : <span className="text-[11px] font-semibold">{"QWER"[slot]}</span>}
    </span>
  );
}

/**
 * The share of each of the champion's sources in the damage dealt to those they killed (or helped kill); champion 0
 * stands for all of them, whose abilities are then only Q, W, E and R.
 * `game` words it for one player's single game, whose kills and assists tell "none" from "none detailed".
 */
export function KillDamageCard({
  championId,
  data,
  stale,
  game,
}: {
  championId: number;
  data: Pick<FeatsDto, "kills" | "assists" | "casts">;
  stale?: boolean;
  game?: { name: string; kills: number; assists: number };
}) {
  const t = useT();
  const spells = useChampionSpells(championId).data;
  const [scope, setScope] = useState<"kills" | "takedowns">(game && !data.kills.n && data.assists.n ? "takedowns" : "kills");
  const n = data.kills.n + (scope === "takedowns" ? data.assists.n : 0);
  const damage = CHAMPION_SOURCES.map((_, i) => (data.kills.damage[i] ?? 0) + (scope === "takedowns" ? (data.assists.damage[i] ?? 0) : 0));
  const total = damage.reduce((a, b) => a + b, 0);
  const casts = (source: DamageSource) => {
    const slot = ABILITIES.indexOf(source);
    return slot >= 0 && data.casts.games ? data.casts.total[slot] / data.casts.games : null;
  };
  const rows = CHAMPION_SOURCES.map((source, i) => ({ source, damage: damage[i], casts: casts(source) }))
    .filter((r) => r.damage > 0)
    .sort((a, b) => b.damage - a.damage);
  const casted = game ? int : average;
  const text = game
    ? { title: t.match.killsTitle(game.name), kills: t.match.killsSubtitle(n), takedowns: t.match.takedownsSubtitle(n), casts: t.match.casts, castsColumn: t.match.castsColumn }
    : { title: t.feats.killsTitle, kills: t.feats.killsSubtitle(int(n)), takedowns: t.feats.takedownsSubtitle(int(n)), casts: t.feats.casts, castsColumn: t.feats.castsPerGame };
  const name = (source: DamageSource) => (championId || !ABILITIES.includes(source) ? sourceName(t, source, spells) : t.feats.slot(sourceName(t, source, undefined)));
  const nothing = game && !game.kills && (scope === "kills" || !game.assists);
  return (
    <ChartCard
      title={text.title}
      subtitle={n ? text[scope] : undefined}
      stale={stale}
      actions={
        <Segmented
          label={t.feats.scope}
          value={scope}
          onChange={setScope}
          options={[
            { value: "kills", label: t.common.kills },
            { value: "takedowns", label: t.feats.withAssists },
          ]}
        />
      }
      table={{
        columns: [t.feats.source, t.common.damage, t.feats.share, text.castsColumn],
        rows: rows.map((r) => [name(r.source), int(r.damage), pct(r.damage / total), r.casts === null ? "–" : casted(r.casts)]),
      }}
    >
      {rows.length ? (
        <BarList
          labels="long"
          rows={rows.map((r) => ({
            key: r.source,
            label: (
              <span className="flex items-center gap-2" title={name(r.source)}>
                <SourceIcon source={r.source} spells={spells} />
                <span className="truncate">{name(r.source)}</span>
              </span>
            ),
            value: r.damage,
            display: pct(r.damage / total),
            detail: r.casts === null ? undefined : text.casts(casted(r.casts)),
          }))}
        />
      ) : (
        <EmptyState title={!nothing ? t.feats.noDamage : scope === "kills" ? t.match.noKills : t.match.noTakedowns}>{game ? undefined : t.feats.noDamageBody}</EmptyState>
      )}
    </ChartCard>
  );
}

/** An enemy ability, attack or tower: each row asks for its own champion's ability names. */
function DeathSourceLabel({ championId, source }: { championId: number; source: DamageSource }) {
  const t = useT();
  const { data: statics } = useStatic();
  const spells = useChampionSpells(championId).data;
  const name = sourceName(t, source, spells);
  return (
    <span className="flex items-center gap-2" title={championId ? `${championName(statics, championId)} · ${name}` : name}>
      <span className="relative shrink-0">
        <SourceIcon source={source} spells={spells} size={24} />
        {championId > 0 && (
          <span className="absolute -right-1.5 -bottom-1 rounded-full ring-2 ring-surface">
            <ChampionIcon id={championId} size={14} className="rounded-full" />
          </span>
        )}
      </span>
      <span className="truncate pl-0.5">{name}</span>
    </span>
  );
}

type DeathView = "abilities" | "enemies" | "types";

/** What dealt the most before these deaths: the enemies' abilities, the enemies themselves, or the kinds of damage. */
export function DeathDamageCard({ deaths, stale, game, first = "abilities" }: { deaths: FeatsDto["deaths"]; stale?: boolean; game?: { name: string; deaths: number }; first?: DeathView }) {
  const t = useT();
  const { data: statics } = useStatic();
  const [view, setView] = useState<DeathView>(first);
  const who = (championId: number) => (championId ? championName(statics, championId) : "");
  const share = (damage: number) => pct(damage / deaths.total);
  const named = (source: DamageSource) => (ABILITIES.includes(source) ? t.feats.slot(sourceName(t, source, undefined)) : sourceName(t, source, undefined));
  const views: Record<DeathView, { columns: string[]; table: string[][]; rows: BarListRow[] }> = {
    abilities: {
      columns: [t.common.champion, t.feats.source, t.common.damage, t.feats.share],
      table: deaths.sources.map((s) => [who(s.championId) || "–", sourceName(t, s.source, undefined), int(s.damage), share(s.damage)]),
      rows: deaths.sources.map((s) => ({ key: `${s.championId}:${s.source}`, label: <DeathSourceLabel championId={s.championId} source={s.source} />, value: s.damage, display: compact(s.damage), detail: who(s.championId) })),
    },
    enemies: {
      columns: [t.common.champion, t.common.damage, t.feats.share],
      table: deaths.champions.map((c) => [who(c.championId), int(c.damage), share(c.damage)]),
      rows: deaths.champions.map((c) => ({ key: c.championId, label: <ChampionLabel id={c.championId} size={24} />, value: c.damage, display: compact(c.damage), detail: share(c.damage) })),
    },
    types: {
      columns: [t.feats.source, t.common.damage, t.feats.share],
      table: deaths.types.map((k) => [named(k.source), int(k.damage), share(k.damage)]),
      rows: deaths.types.map((k) => ({
        key: k.source,
        label: (
          <span className="flex items-center gap-2" title={named(k.source)}>
            <SourceIcon source={k.source} spells={undefined} size={24} />
            <span className="truncate">{named(k.source)}</span>
          </span>
        ),
        value: k.damage,
        display: share(k.damage),
        detail: compact(k.damage),
      })),
    },
  };
  const { columns, table, rows } = views[view];
  return (
    <ChartCard
      title={game ? t.match.deathsTitle(game.name) : t.feats.deathsTitle}
      subtitle={deaths.n ? (game ? t.match.deathsSubtitle(deaths.n) : t.feats.deathsSubtitle(int(deaths.n))) + (view === "abilities" ? t.feats.withoutItems : "") : undefined}
      stale={stale}
      actions={
        <Segmented
          label={t.feats.deathView}
          value={view}
          onChange={setView}
          options={(["abilities", "enemies", "types"] as const).map((value) => ({ value, label: t.feats.deathViews[value] }))}
        />
      }
      table={{ columns, rows: table }}
    >
      {rows.length ? (
        <BarList labels="long" color="var(--s2)" rows={rows} />
      ) : (
        <EmptyState title={game && !game.deaths ? t.match.noDeaths : t.feats.noDamage}>{game ? undefined : t.feats.noDamageBody}</EmptyState>
      )}
    </ChartCard>
  );
}
