import { PARTICIPANT_STAT_GROUPS, PINGS, TIME_STATS, type ParticipantDetail, type ParticipantStatGroup, type Ping, type Position, type TeamDetail, type TimelineObjective } from "@los/shared";
import clsx from "clsx";
import { ArrowLeft, ChevronDown, Eye } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link, useParams } from "react-router";
import { PingTiles } from "../charts/game.tsx";
import { ChartCard, LegendItem, TooltipBox } from "../charts/kit.tsx";
import { MapPlot, mapTime, type MapHighlight, type MapPoint } from "../charts/map.tsx";
import { DamageByTypeChart, GoldDiffChart, LaneChart, type DamageRow } from "../charts/match.tsx";
import { GAME_ICONS, GameIcon, objectiveIcon, statIcon, type GameIconName } from "../components/gameIcons.tsx";
import { ChampionIcon, ItemIcon, QuestSlot, RuneIcon, SpellIcon } from "../components/icons.tsx";
import { RunePage } from "../components/runes.tsx";
import { AccountDot, Button, Card, CardHeader, Delta, EmptyState, Result, Spinner } from "../components/ui.tsx";
import { useT } from "../i18n/index.tsx";
import { useMatch, useStatic } from "../lib/api.ts";
import { championName, queueName } from "../lib/ddragon.ts";
import { clock, compact, dateTime, int, kdaRatio, one, pct } from "../lib/format.ts";
import { useFilters } from "../lib/filters.ts";

export function MatchDetail() {
  const t = useT();
  const { matchId = "" } = useParams();
  const { search } = useFilters();
  const match = useMatch(matchId);
  const { data: statics } = useStatic();
  const tracked = match.data?.participants.filter((p) => p.color !== null) ?? [];
  const [focusId, setFocusId] = useState<number | null>(null);
  const [hoveredObjective, setHoveredObjective] = useState<number | null>(null);
  const [pinnedObjective, setPinnedObjective] = useState<number | null>(null);

  if (match.isLoading) return <Spinner />;
  if (!match.data) return <EmptyState title={t.match.notFound}>{t.match.notFoundBody}</EmptyState>;

  const m = match.data;
  const focus = m.participants.find((p) => p.participantId === focusId) ?? tracked[0] ?? m.participants[0];
  const opponent = m.participants.find((p) => p.teamId !== focus.teamId && p.position && p.position === focus.position) ?? null;
  const teams = [...m.teams].sort((a, b) => (a.teamId === focus.teamId ? -1 : b.teamId === focus.teamId ? 1 : 0));
  const timeline = m.timeline;
  const name = (p: ParticipantDetail) => `${p.gameName || championName(statics, p.championId)}`;
  const onRift = m.gameMode === "CLASSIC";
  // Focus team first, everywhere players are listed.
  const players = [...m.participants].sort((a, b) => (a.teamId === b.teamId ? 0 : a.teamId === focus.teamId ? -1 : 1));

  const shown = timeline?.objectives[hoveredObjective ?? pinnedObjective ?? -1];
  const highlight: MapHighlight | null =
    shown && shown.x !== null && shown.y !== null
      ? { x: shown.x, y: shown.y, label: `${objectiveLabel(t, shown)} · ${clock(shown.t / 1000)}`, ally: shown.teamId === focus.teamId }
      : null;

  const damageRows: DamageRow[] = players.map((p, i) => ({
    key: String(p.participantId),
    name: `${name(p)} · ${championName(statics, p.championId)}`,
    label: (
      <span className="flex min-w-0 items-center gap-2">
        <ChampionIcon id={p.championId} size={20} />
        <span className="truncate">{name(p)}</span>
      </span>
    ),
    focus: p.participantId === focus.participantId,
    newTeam: i > 0 && p.teamId !== players[i - 1].teamId,
    dealt: [p.stats.physicalDamageDealtToChampions ?? 0, p.stats.magicDamageDealtToChampions ?? 0, p.stats.trueDamageDealtToChampions ?? 0],
    taken: [p.stats.physicalDamageTaken ?? 0, p.stats.magicDamageTaken ?? 0, p.stats.trueDamageTaken ?? 0],
  }));
  const hasDamageTypes = damageRows.some((r) => r.dealt.some((v) => v > 0));

  const mapPoints: MapPoint[] = (timeline?.kills ?? []).flatMap((k, i) => {
    const kind = k.killer === focus.participantId ? "kill" : k.victim === focus.participantId ? "death" : null;
    if (!kind) return [];
    const other = m.participants.find((p) => p.participantId === (kind === "kill" ? k.victim : k.killer));
    const label =
      kind === "kill" ? t.match.killed(other ? championName(statics, other.championId) : "?") : t.match.killedBy(other ? championName(statics, other.championId) : t.match.towerOrMonster);
    return [
      {
        key: String(i),
        x: k.x,
        y: k.y,
        kind,
        tooltip: <TooltipBox title={mapTime(k.t)} rows={[{ key: "k", label, value: kind === "kill" ? t.common.kill : t.common.death }]} />,
      },
    ];
  });

  return (
    <div className="space-y-4">
      <Link to={{ pathname: "/matches", search }} className="inline-flex items-center gap-1 text-sm text-ink-2 hover:text-ink">
        <ArrowLeft size={15} /> {t.nav.matches}
      </Link>

      <Card className="px-5 py-4">
        <div className="flex flex-wrap items-center gap-5">
          <ChampionIcon id={focus.championId} size={56} className="rounded-xl" />
          <div>
            <div className="flex items-center gap-3">
              <span className="text-lg font-semibold">{championName(statics, focus.championId)}</span>
              <Result win={focus.win} remake={m.remake} />
            </div>
            <div className="text-sm text-ink-2">
              {queueName(t, statics, m.queueId, m.gameMode)} · {dateTime(m.start)} · {clock(m.duration)} · {t.match.patch(m.patch)}
            </div>
          </div>
          <div className="ml-auto flex flex-wrap gap-6 text-sm">
            <Fact label={t.common.kda} value={`${focus.kills} / ${focus.deaths} / ${focus.assists}`} sub={t.match.ratio(kdaRatio(focus.kills, focus.deaths, focus.assists))} />
            <Fact label={t.common.cs} value={int(focus.cs)} sub={`${one(focus.cs / (m.duration / 60))} ${t.common.perMinute}`} />
            <Fact label={t.common.damage} value={compact(focus.damage)} sub={t.match.killPart(pct(focus.kp))} />
            <Fact label={t.common.vision} value={int(focus.vision)} sub={t.match.controlWards(focus.controlWards)} />
            {focus.questDone !== null && (
              <Fact
                label={t.quest.fact}
                value={focus.questDone ? (focus.questAt !== null ? clock(focus.questAt / 1000) : t.quest.done) : t.quest.notDone}
                sub={questGap(t, focus.questAt, opponent?.questAt ?? null)}
              />
            )}
            {m.lpDeltas[focus.puuid] !== undefined && <Fact label={t.common.lp} value={<Delta value={m.lpDeltas[focus.puuid]} />} />}
          </div>
        </div>
        {tracked.length > 1 && (
          <div className="mt-3 flex gap-2 border-t border-line pt-3 text-sm">
            {tracked.map((p) => (
              <button key={p.participantId} onClick={() => setFocusId(p.participantId)} className={clsx("flex items-center gap-1.5 rounded-lg px-2 py-1", p === focus ? "bg-surface-3" : "text-ink-2 hover:bg-surface-2")}>
                <AccountDot color={p.color} />
                {p.gameName}
              </button>
            ))}
          </div>
        )}
      </Card>

      {timeline ? (
        <div className="grid gap-4 xl:grid-cols-2 [&>*]:min-w-0">
          <GoldDiffChart points={timeline.goldDiff} team={focus.teamId} />
          <LaneChart
            me={timeline.frames[focus.participantId] ?? []}
            opponent={opponent ? (timeline.frames[opponent.participantId] ?? null) : null}
            meLabel={championName(statics, focus.championId)}
            opponentLabel={opponent ? championName(statics, opponent.championId) : ""}
          />
        </div>
      ) : (
        <Card>
          <EmptyState title={t.match.noTimeline}>{t.match.noTimelineBody}</EmptyState>
        </Card>
      )}

      {teams.map((team) => (
        <Scoreboard
          key={team.teamId}
          team={team}
          players={m.participants.filter((p) => p.teamId === team.teamId)}
          objectives={TEAM_OBJECTIVES.filter(([key]) => teams.some((x) => x.objectives[key] > 0))}
          focus={focus}
          onFocus={setFocusId}
          patch={m.patch}
          duration={m.duration}
          remake={m.remake}
        />
      ))}

      {timeline && (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <div className="min-w-0 space-y-4">
            <Card>
              <CardHeader title={t.match.build(name(focus))} subtitle={t.match.buildSubtitle} />
              <div className="flex flex-wrap gap-x-4 gap-y-3 px-4 pb-4">
                {groupByMinute(timeline.builds[focus.participantId] ?? []).map(([minute, items]) => (
                  <div key={minute}>
                    <div className="mb-1 text-[11px] text-ink-3">{minute}'</div>
                    <div className="flex gap-0.5">
                      {items.map((b, i) => (
                        <span key={i} className={clsx("relative", b.sold && "opacity-40")}>
                          <ItemIcon id={b.itemId} patch={m.patch} size={28} />
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </Card>
            <SkillOrder skills={timeline.skills[focus.participantId] ?? []} />
            {focus.keystone > 0 && (
              <Card>
                <CardHeader title={t.runes.of(name(focus))} />
                <div className="px-4 pb-4">
                  <RunePage primaryStyle={focus.primaryStyle} subStyle={focus.subStyle} runes={focus.runes} shards={focus.shards} />
                </div>
              </Card>
            )}
            <Objectives
              objectives={timeline.objectives}
              focusTeam={focus.teamId}
              participants={m.participants}
              mappable={onRift}
              active={hoveredObjective ?? pinnedObjective}
              pinned={pinnedObjective}
              onHover={setHoveredObjective}
              onPin={setPinnedObjective}
            />
          </div>
          <div className="min-w-0 space-y-4">
            {onRift ? (
              <MapPlot points={mapPoints} title={t.match.killsAndDeaths(name(focus))} highlight={highlight} />
            ) : (
              <Card>
                <EmptyState title={t.match.noMap}>{t.match.noMapBody}</EmptyState>
              </Card>
            )}
            {hasDamageTypes && <DamageByTypeChart rows={damageRows} />}
          </div>
        </div>
      )}
      {!timeline && hasDamageTypes && <DamageByTypeChart rows={damageRows} />}

      <MatchPings players={players} focus={focus} onFocus={setFocusId} />
      <AllStats players={players} focus={focus} onFocus={setFocusId} />
    </div>
  );
}

const pingCount = (p: ParticipantDetail, ping: Ping) => p.stats[`${ping}Pings`];

/** The focused player's pings in this game by type, and how much each of the ten players pinged; a player's row focuses them. */
function MatchPings({ players, focus, onFocus }: { players: ParticipantDetail[]; focus: ParticipantDetail; onFocus: (id: number) => void }) {
  const t = useT();
  const { data: statics } = useStatic();
  // Riot sends ping counts since 2023.
  if (!players.some((p) => PINGS.some((ping) => pingCount(p, ping) !== undefined))) return null;
  const label = (p: ParticipantDetail) => p.gameName || championName(statics, p.championId);
  const totals = players
    .map((p) => ({ p, total: PINGS.reduce((s, ping) => s + (pingCount(p, ping) ?? 0), 0) }))
    .sort((a, b) => b.total - a.total);
  const mine = PINGS.map((ping) => ({ ping, count: pingCount(focus, ping) ?? 0 }))
    .filter((x) => x.count > 0)
    .sort((a, b) => b.count - a.count);
  const total = mine.reduce((s, x) => s + x.count, 0);
  const rank = 1 + totals.filter((x) => x.total > total).length;
  const max = Math.max(1, totals[0].total);
  return (
    <ChartCard
      title={t.match.pings(label(focus))}
      subtitle={total ? t.match.pingsSubtitle(total, rank) : undefined}
      legend={
        <>
          <LegendItem color="var(--div-pos)" label={t.common.yourTeam} />
          <LegendItem color="var(--div-neg)" label={t.common.enemyTeam} />
        </>
      }
      table={{
        columns: [t.common.player, t.recap.pingCount, ...PINGS.map((ping) => t.pings[ping])],
        rows: totals.map(({ p, total }) => [label(p), total, ...PINGS.map((ping) => pingCount(p, ping) ?? "–")]),
      }}
    >
      <div className="grid gap-x-6 gap-y-3 xl:grid-cols-[3fr_2fr]">
        <div className="self-start">{mine.length ? <PingTiles pings={mine} /> : <p className="px-4 pb-3 text-sm text-ink-3">{t.match.noPings(label(focus))}</p>}</div>
        <div className="px-2">
          <h3 className="px-2 pb-1 text-xs font-medium text-ink-2">{t.match.pingsByPlayer}</h3>
          <ul>
            {totals.map(({ p, total }) => {
              const focused = p.participantId === focus.participantId;
              return (
                <li key={p.participantId}>
                  <button
                    type="button"
                    aria-pressed={focused}
                    onClick={() => onFocus(p.participantId)}
                    className={clsx("flex w-full items-center gap-2.5 rounded-md px-2 py-1 text-left text-sm", focused ? "bg-accent-soft" : "hover:bg-surface-2")}
                  >
                    <ChampionIcon id={p.championId} size={20} />
                    <span className="flex w-32 min-w-0 shrink-0 items-center gap-1.5 text-ink">
                      <AccountDot color={p.color} size={6} />
                      <span className="truncate">{label(p)}</span>
                    </span>
                    <span className="flex min-w-0 flex-1 items-center gap-2">
                      <span className="h-2 rounded-r-[4px]" style={{ width: `${Math.max(1.5, (total / max) * 100)}%`, background: p.teamId === focus.teamId ? "var(--div-pos)" : "var(--div-neg)" }} />
                      <span className="tnum shrink-0 text-xs font-medium text-ink">{int(total)}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </ChartCard>
  );
}

/** A team's objectives in the scoreboard header, with their icon; only those either team took are shown. */
const TEAM_OBJECTIVES = [
  ["tower", "tower"],
  ["inhibitor", "inhibitor"],
  ["horde", "voidgrub"],
  ["riftHerald", "herald"],
  ["dragon", "dragon"],
  ["baron", "baron"],
  ["atakhan", "atakhan"],
] as const satisfies readonly (readonly [Exclude<keyof TeamDetail["objectives"], "champion">, GameIconName])[];
type TeamObjective = (typeof TEAM_OBJECTIVES)[number];

/** Dragons by their element ("Infernal Drake"), buildings by lane and tier ("Bot outer tower"), the rest by type. */
function objectiveLabel(t: ReturnType<typeof useT>, o: TimelineObjective) {
  if (o.type === "TOWER_BUILDING" || o.type === "INHIBITOR_BUILDING") return t.match.building(o.type, o.lane, o.tower);
  return (o.subType ? t.objectives[o.subType] : undefined) ?? t.objectives[o.type] ?? o.type.replace(/_/g, " ").toLowerCase();
}

/** "1:20 before the lane opponent", when both completed their quest. */
function questGap(t: ReturnType<typeof useT>, mine: number | null, theirs: number | null) {
  if (mine === null || theirs === null) return undefined;
  return t.quest.vsOpponent(clock(Math.abs(mine - theirs) / 1000), mine <= theirs);
}

function Fact({ label, value, sub }: { label: string; value: ReactNode; sub?: string }) {
  return (
    <div>
      <div className="text-xs text-ink-2">{label}</div>
      <div className="tnum font-semibold">{value}</div>
      {sub && <div className="text-xs text-ink-3">{sub}</div>}
    </div>
  );
}

function groupByMinute(builds: { t: number; itemId: number; sold: boolean }[]) {
  const groups = new Map<number, typeof builds>();
  for (const b of builds) {
    const minute = Math.floor(b.t / 60_000);
    groups.set(minute, [...(groups.get(minute) ?? []), b]);
  }
  return [...groups.entries()];
}

function Scoreboard({
  team,
  players,
  objectives,
  focus,
  onFocus,
  patch,
  duration,
  remake,
}: {
  team: TeamDetail;
  players: ParticipantDetail[];
  objectives: TeamObjective[];
  focus: ParticipantDetail;
  onFocus: (id: number) => void;
  patch: string;
  duration: number;
  remake: boolean;
}) {
  const t = useT();
  const { data: statics } = useStatic();
  const maxDamage = Math.max(1, ...players.map((p) => p.damage));
  const o = team.objectives;
  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-b border-line px-4 py-2.5 text-sm">
        <Result win={team.win} remake={remake} />
        <span className="text-ink-2">{team.teamId === focus.teamId ? t.common.yourTeam : t.common.enemyTeam}</span>
        <span className="tnum text-ink-2">{t.match.kills(o.champion)}</span>
        {objectives.length > 0 && (
          <ul className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {objectives.map(([key, icon]) => (
              <li key={key} title={t.match.teamObjectives[key](o[key])} className={clsx("tnum inline-flex items-center gap-1 text-ink", !o[key] && "opacity-50")}>
                <GameIcon src={GAME_ICONS[icon]} size={24} className="-my-1" />
                <span aria-hidden>{o[key]}</span>
                <span className="sr-only">{t.match.teamObjectives[key](o[key])}</span>
              </li>
            ))}
          </ul>
        )}
        {team.bans.length > 0 && (
          <span className="ml-auto flex items-center gap-1 text-xs text-ink-3">
            {t.match.bans}
            {team.bans.map((id, i) => (
              <ChampionIcon key={`${id}-${i}`} id={id} size={18} className="grayscale" />
            ))}
          </span>
        )}
      </div>
      <div className="overflow-x-auto">
        {/* Fixed column widths, the same in both teams' tables, so their columns line up. */}
        <table className="w-full min-w-[1080px] table-fixed text-sm">
          <colgroup>
            <col />
            <col className="w-20" />
            <col className="w-20" />
            <col className="w-52" />
            <col className="w-16" />
            <col className="w-16" />
            <col className="w-20" />
            <col className="w-[272px]" />
          </colgroup>
          <thead className="text-xs text-ink-2">
            <tr>
              <th className="py-2 pl-4 text-left font-medium">{t.common.player}</th>
              <th className="text-right font-medium">{t.common.kda}</th>
              <th className="text-right font-medium">{t.common.cs}</th>
              <th className="pl-6 text-left font-medium">{t.match.damageToChampions}</th>
              <th className="text-right font-medium">{t.common.gold}</th>
              <th className="text-right font-medium">{t.common.vision}</th>
              <th className="pl-4 text-right font-medium">{t.quest.column}</th>
              <th className="pr-4 pl-4 text-left font-medium">{t.common.items}</th>
            </tr>
          </thead>
          <tbody className="tnum">
            {players.map((p) => (
              <tr key={p.participantId} onClick={() => onFocus(p.participantId)} className={clsx("cursor-pointer border-t border-line", p.participantId === focus.participantId ? "bg-accent-soft" : "hover:bg-surface-2")}>
                <td className="py-1.5 pl-4">
                  <div className="flex items-center gap-2">
                    <div className="relative">
                      <ChampionIcon id={p.championId} size={32} />
                      <span className="absolute -right-1 -bottom-1 rounded bg-surface-3 px-0.5 text-[9px] font-semibold">{p.champLevel}</span>
                    </div>
                    <div className="flex flex-col gap-0.5">
                      <SpellIcon id={p.spells[0]} size={15} />
                      <SpellIcon id={p.spells[1]} size={15} />
                    </div>
                    <div className="flex flex-col gap-0.5">
                      <RuneIcon id={p.keystone} size={15} />
                      <RuneIcon id={p.subStyle} size={15} />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 truncate font-medium text-ink">
                        <AccountDot color={p.color} />
                        {p.gameName}
                        <span className="font-normal text-ink-3">#{p.tagLine}</span>
                      </div>
                      <div className="text-xs text-ink-2">
                        {championName(statics, p.championId)}
                        {p.position ? ` · ${t.positions[p.position as Position] ?? p.position}` : ""}
                      </div>
                    </div>
                  </div>
                </td>
                <td className="text-right">
                  <div className="text-ink">
                    {p.kills}/{p.deaths}/{p.assists}
                  </div>
                  <div className="text-xs text-ink-2">{kdaRatio(p.kills, p.deaths, p.assists)}</div>
                </td>
                <td className="text-right">
                  <div className="text-ink">{p.cs}</div>
                  <div className="text-xs text-ink-2">
                    {one(p.cs / (duration / 60))}
                    {t.match.perMinShort}
                  </div>
                </td>
                <td className="pl-6">
                  <div className="flex items-center gap-2">
                    <div className="h-2 w-28 overflow-hidden rounded-full bg-surface-3">
                      <div className="h-full rounded-full" style={{ width: `${(p.damage / maxDamage) * 100}%`, background: "var(--s1)" }} />
                    </div>
                    <span className="text-xs text-ink">{compact(p.damage)}</span>
                  </div>
                </td>
                <td className="text-right text-ink">{compact(p.gold)}</td>
                <td className="text-right text-ink">{p.vision}</td>
                <td className="pl-4 text-right" title={p.questDone === null ? undefined : p.questDone ? t.quest.done : t.quest.notDone}>
                  {p.questDone === null ? <span className="text-ink-3">–</span> : p.questDone ? (
                    <span className="text-ink">{p.questAt !== null ? clock(p.questAt / 1000) : "✓"}</span>
                  ) : (
                    <span className="text-ink-3">✗</span>
                  )}
                </td>
                <td className="pr-4 pl-4">
                  <div className="flex items-center gap-0.5">
                    {p.items.map((id, i) => (
                      <ItemIcon key={i} id={id} patch={patch} size={24} />
                    ))}
                    <QuestSlot item={p.roleBoundItem} done={p.questDone} at={p.questAt} patch={patch} size={24} />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function SkillOrder({ skills }: { skills: number[] }) {
  const t = useT();
  const keys = ["Q", "W", "E", "R"];
  return (
    <Card>
      <CardHeader title={t.match.skillOrder} subtitle={t.match.skillOrderSubtitle} />
      <div className="overflow-x-auto px-4 pb-4">
        <div className="grid w-max gap-[3px]" style={{ gridTemplateColumns: `20px repeat(${Math.max(18, skills.length)}, 22px)` }}>
          {keys.map((key, slotIndex) => (
            <div key={key} className="contents">
              <div className="text-xs leading-[22px] font-semibold text-ink-2">{key}</div>
              {Array.from({ length: Math.max(18, skills.length) }, (_, level) => {
                const on = skills[level] === slotIndex + 1;
                return (
                  <div key={level} className={clsx("tnum flex h-[22px] items-center justify-center rounded text-[11px]", on ? "bg-accent font-semibold text-white" : "bg-surface-2 text-transparent")}>
                    {level + 1}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </Card>
  );
}

/**
 * Pointing at an objective (or focusing it) shows where it was on the map; a click keeps it shown, for touch screens.
 */
function Objectives({
  objectives,
  focusTeam,
  participants,
  mappable,
  active,
  pinned,
  onHover,
  onPin,
}: {
  objectives: TimelineObjective[];
  focusTeam: number;
  participants: ParticipantDetail[];
  mappable: boolean;
  active: number | null;
  pinned: number | null;
  onHover: (index: number | null) => void;
  onPin: (index: number | null) => void;
}) {
  const t = useT();
  const { data: statics } = useStatic();
  return (
    <ChartCard title={t.match.objectives} subtitle={mappable ? t.match.objectivesSubtitle : undefined}>
      {!objectives.length && <EmptyState title={t.match.noObjectives} />}
      <ul className="max-h-80 space-y-0.5 overflow-y-auto px-2 pb-2 text-sm">
        {objectives.map((o, i) => {
          const killer = o.killer ? participants.find((p) => p.participantId === o.killer) : undefined;
          const content = (
            <>
              <span className="tnum w-10 shrink-0 text-xs text-ink-3">{clock(o.t / 1000)}</span>
              <span className="inline-block size-2 shrink-0 rounded-full" style={{ background: o.teamId === focusTeam ? "var(--div-pos)" : "var(--div-neg)" }} />
              <GameIcon src={objectiveIcon(o.type, o.subType)} size={20} />
              <span className="min-w-0 truncate text-ink">{objectiveLabel(t, o)}</span>
              <span className="ml-auto flex shrink-0 items-center gap-2 text-xs text-ink-2">
                {killer ? (
                  <span title={t.match.lastHit(`${killer.gameName} · ${championName(statics, killer.championId)}`)} className="inline-flex">
                    <ChampionIcon id={killer.championId} size={18} />
                  </span>
                ) : (
                  o.type.endsWith("_BUILDING") && <span className="text-ink-3">{t.match.minions}</span>
                )}
                {o.teamId === focusTeam ? t.common.yourTeam : t.common.enemyTeam}
              </span>
            </>
          );
          const located = mappable && o.x !== null;
          return (
            <li key={i}>
              {located ? (
                <button
                  type="button"
                  aria-pressed={pinned === i}
                  onPointerEnter={() => onHover(i)}
                  onPointerLeave={() => onHover(null)}
                  onFocus={() => onHover(i)}
                  onBlur={() => onHover(null)}
                  onClick={() => onPin(pinned === i ? null : i)}
                  className={clsx("flex w-full items-center gap-3 rounded px-2 py-1 text-left", active === i ? "bg-surface-3" : "hover:bg-surface-2")}
                >
                  {content}
                </button>
              ) : (
                <div className="flex items-center gap-3 rounded px-2 py-1">{content}</div>
              )}
            </li>
          );
        })}
      </ul>
    </ChartCard>
  );
}

/** Every listed end-of-game stat for the ten players, folded away until asked for. */
function AllStats({ players, focus, onFocus }: { players: ParticipantDetail[]; focus: ParticipantDetail; onFocus: (id: number) => void }) {
  const t = useT();
  const { data: statics } = useStatic();
  const [open, setOpen] = useState(false);
  if (!players.some((p) => Object.keys(p.stats).length)) return null;
  const firstEnemy = players.findIndex((p) => p.teamId !== players[0].teamId);
  const cell = (i: number) => clsx(i === firstEnemy && "border-l border-line", players[i].participantId === focus.participantId && "bg-accent-soft");
  return (
    <Card>
      <CardHeader
        title={t.stats.title}
        subtitle={t.stats.subtitle}
        actions={
          <Button variant="ghost" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? t.stats.hide : t.stats.show}
            <ChevronDown size={15} className={clsx("transition", open && "rotate-180")} />
          </Button>
        }
      />
      {open && (
        <div className="overflow-x-auto pb-3">
          <table className="tnum w-full min-w-[820px] text-xs">
            <thead>
              <tr>
                <th scope="col" className="sticky left-0 z-10 bg-surface pl-4">
                  <span className="sr-only">{t.common.player}</span>
                </th>
                {players.map((p, i) => (
                  <th key={p.participantId} scope="col" className={clsx("px-1 py-2 font-normal", cell(i))}>
                    <button type="button" onClick={() => onFocus(p.participantId)} title={`${p.gameName} · ${championName(statics, p.championId)}`} className="mx-auto flex flex-col items-center gap-1">
                      <ChampionIcon id={p.championId} size={26} />
                      <span className="flex max-w-[4.5rem] items-center gap-1 text-[11px] text-ink-2">
                        <AccountDot color={p.color} size={6} />
                        <span className="truncate">{p.gameName || championName(statics, p.championId)}</span>
                      </span>
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            {(Object.entries(PARTICIPANT_STAT_GROUPS) as [ParticipantStatGroup, readonly (keyof ParticipantDetail["stats"])[]][]).map(([group, keys]) => {
              const rows = keys.filter((key) => players.some((p) => p.stats[key] !== undefined));
              if (!rows.length) return null;
              // A group with icons gives every row the room for one, so the labels line up.
              const iconed = rows.some((key) => statIcon(key));
              return (
                <tbody key={group}>
                  <tr>
                    <th scope="colgroup" colSpan={players.length + 1} className="px-4 pt-4 pb-1 text-left text-[11px] font-semibold tracking-wide text-ink-3 uppercase">
                      {t.stats.groups[group]}
                    </th>
                  </tr>
                  {rows.map((key) => {
                    const values = players.map((p) => p.stats[key]);
                    const max = Math.max(...values.map((v) => v ?? 0));
                    return (
                      <tr key={key} className="border-t border-line">
                        <th scope="row" className="sticky left-0 z-10 bg-surface py-1.5 pr-3 pl-4 text-left font-normal whitespace-nowrap text-ink-2">
                          <span className="flex items-center gap-1.5">
                            {iconed && (key === "visionScore" ? <Eye aria-hidden size={16} className="shrink-0 text-ink-3" /> : <GameIcon src={statIcon(key)} size={16} />)}
                            {t.stats.labels[key]}
                          </span>
                        </th>
                        {values.map((v, i) => {
                          const top = v !== undefined && max > 0 && v === max;
                          return (
                            <td key={i} className={clsx("px-1 text-center", cell(i), top ? "font-semibold text-ink" : "text-ink-2")} title={top ? t.stats.highest : undefined}>
                              {v === undefined ? "–" : TIME_STATS.includes(key) ? clock(v) : int(v)}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              );
            })}
          </table>
        </div>
      )}
    </Card>
  );
}
