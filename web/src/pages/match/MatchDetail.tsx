import { gradeOf, SUMMONERS_RIFT, type ParticipantDetail } from "@los/shared";
import clsx from "clsx";
import { ArrowLeft, CircleUser, Gauge, LayoutDashboard, Map as MapIcon, Scale } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Link, Navigate, useLocation, useParams, type To } from "react-router";
import { TooltipBox } from "../../charts/kit.tsx";
import { MapPlot, mapTime, type MapHighlight, type MapPoint } from "../../charts/map.tsx";
import { DamageByTypeChart, LaneChart, type DamageRow } from "../../charts/match.tsx";
import { ChampionIcon, ItemIcon } from "../../components/icons.tsx";
import { MultikillBadge } from "../../components/Multikills.tsx";
import { GamePerformance } from "../../components/Performance.tsx";
import { RunePage } from "../../components/runes.tsx";
import { Bone, ChartSkeleton, ListSkeleton, Loading } from "../../components/Skeleton.tsx";
import { Tabs, type TabDef } from "../../components/Tabs.tsx";
import { Card, CardHeader, Delta, EmptyState, Result } from "../../components/ui.tsx";
import { useT } from "../../i18n/index.tsx";
import { useMatch, useMatchPerformance, useStatic } from "../../lib/api.ts";
import { championName, queueName } from "../../lib/ddragon.ts";
import { GAME_MAPS } from "../../lib/gameMaps.ts";
import { openingPlayer, useFilters } from "../../lib/filters.ts";
import { clock, compact, dateTime, int, kdaRatio, one, pct, signed } from "../../lib/format.ts";
import { lastTab, openingTab, rememberTab } from "../../lib/tabs.ts";
import { AllStats } from "./AllStats.tsx";
import { GameDeaths, GameFeats, GameKills } from "./GameFeats.tsx";
import { GameOverview } from "./GameOverview.tsx";
import { MatchPings } from "./MatchPings.tsx";
import { objectiveLabel, Objectives } from "./Objectives.tsx";
import { PlayerPicker } from "./PlayerPicker.tsx";
import { Scoreboard, TEAM_OBJECTIVES } from "./Scoreboard.tsx";
import { SkillOrder } from "./SkillOrder.tsx";

type MatchTab = "overview" | "performance" | "map" | "player" | "compare";

/**
 * One game: whose game it shows stays at the top, over the tabs. Each tab has its own address; a link to the game alone
 * opens the tab last picked on another game.
 */
export function MatchDetail() {
  const t = useT();
  const { matchId = "", tab: asked } = useParams();
  const location = useLocation();
  const { search, filters, player } = useFilters();
  const match = useMatch(matchId);
  const { data: statics } = useStatic();
  const [focusId, setFocusId] = useState<number | null>(null);
  const [hoveredObjective, setHoveredObjective] = useState<number | null>(null);
  const [pinnedObjective, setPinnedObjective] = useState<number | null>(null);
  // Picking an account in the sidebar takes over from the player clicked on the page.
  useEffect(() => setFocusId(null), [matchId, player, filters.accounts]);

  if (match.isLoading) return <MatchLoading />;
  if (!match.data) return <EmptyState title={t.match.notFound}>{t.match.notFoundBody}</EmptyState>;

  const m = match.data;
  const focus = m.participants.find((p) => p.participantId === focusId) ?? openingPlayer(m.participants, player, filters.accounts);
  const opponent = m.participants.find((p) => p.teamId !== focus.teamId && p.position && p.position === focus.position) ?? null;
  const teams = [...m.teams].sort((a, b) => (a.teamId === focus.teamId ? -1 : b.teamId === focus.teamId ? 1 : 0));
  const timeline = m.timeline;
  const name = (p: ParticipantDetail) => `${p.gameName || championName(statics, p.championId)}`;
  const onRift = m.mapId === SUMMONERS_RIFT;
  const gameMap = GAME_MAPS[m.mapId] ?? null;
  // Swiftplay and URF are on the Rift too, but give gold and levels at another pace.
  const graded = onRift && m.gameMode === "CLASSIC" && !m.remake && m.participants.some((p) => p.position);
  // Focus team first, everywhere players are listed.
  const players = [...m.participants].sort((a, b) => (a.teamId === b.teamId ? 0 : a.teamId === focus.teamId ? -1 : 1));

  const define = (key: MatchTab, icon: TabDef["icon"]): TabDef<MatchTab> => ({ key, icon, label: t.match.tabs[key], pathname: `/matches/${matchId}/${key}` });
  const tabs = [define("overview", LayoutDashboard), ...(graded ? [define("performance", Gauge)] : []), ...(onRift && timeline ? [define("map", MapIcon)] : []), define("player", CircleUser), define("compare", Scale)];
  const tab = tabs.find((x) => x.key === asked);
  if (!tab) {
    const key = openingTab(tabs.map((x) => x.key), lastTab("match"));
    return <Navigate to={{ pathname: `/matches/${matchId}/${key}`, search: location.search }} replace />;
  }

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

  const objectives = timeline && (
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
  );

  return (
    <div className="space-y-4">
      <Link to={{ pathname: "/matches", search }} className="inline-flex items-center gap-1 text-sm text-ink-2 hover:text-ink">
        <ArrowLeft size={15} /> {t.nav.matches}
      </Link>

      <Card className="px-5 py-4">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <div className="flex min-w-0 items-center gap-4">
            <ChampionIcon id={focus.championId} size={56} className="rounded-xl" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-3">
                <span className="text-lg font-semibold">{championName(statics, focus.championId)}</span>
                {focus.gameName && <span className="text-ink-2">{focus.gameName}</span>}
                <Result win={focus.win} remake={m.remake} />
                <MultikillBadge counts={focus.multikills} />
              </div>
              <div className="text-sm text-ink-2">
                {queueName(t, statics, m.queueId, m.gameMode)} · {dateTime(m.start)} · {clock(m.duration)} · {t.match.patch(m.patch)}
              </div>
            </div>
          </div>
          <div className="ml-auto flex flex-wrap gap-x-6 gap-y-2 text-sm max-sm:ml-0">
            {graded && <GradeFact matchId={matchId} participantId={focus.participantId} to={{ pathname: `/matches/${matchId}/performance`, search: location.search }} />}
            <Fact label={t.common.kda} value={`${focus.kills} / ${focus.deaths} / ${focus.assists}`} sub={t.match.ratio(kdaRatio(focus.kills, focus.deaths, focus.assists))} />
            <Fact label={t.common.cs} value={int(focus.cs)} sub={`${one(focus.cs / (m.duration / 60))} ${t.common.perMinute}`} />
            <Fact label={t.common.damage} value={compact(focus.damage)} sub={t.match.killPart(pct(focus.kp))} />
            <Fact label={t.common.vision} value={int(focus.vision)} sub={t.match.controlWards(focus.controlWards)} />
            {opponent && focus.xp10 !== null && opponent.xp10 !== null && (
              <Fact
                label={t.lane.vsOpponent(t.lane.gold15)}
                value={<Delta value={focus.gold15 !== null && opponent.gold15 !== null ? focus.gold15 - opponent.gold15 : null} />}
                sub={`${t.lane.xp10} ${signed(focus.xp10 - opponent.xp10)}`}
              />
            )}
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
        <div className="mt-3 border-t border-line pt-3">
          <PlayerPicker players={players} focus={focus} onFocus={setFocusId} />
        </div>
      </Card>

      <Tabs label={t.match.sections} tabs={tabs} active={tab.key} replace onPick={(key) => rememberTab("match", key)} />

      <div className="space-y-4">
        {tab.key === "overview" && (
          <>
            {timeline ? (
              <div className={clsx("grid gap-4 [&>*]:min-w-0", !gameMap && "xl:grid-cols-2")}>
                <GameOverview key={matchId} timeline={timeline} duration={m.duration} players={players} focusTeam={focus.teamId} map={gameMap} teams={m.gameMode !== "CHERRY"} />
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

            {/* No map to put them beside: ARAM's towers. Arena has none at all. */}
            {!onRift && !!timeline?.objectives.length && objectives}
          </>
        )}

        {tab.key === "performance" && <GamePerformance matchId={matchId} participantId={focus.participantId} name={name(focus)} championId={focus.championId} />}

        {tab.key === "map" && (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <MapPlot points={mapPoints} title={t.match.killsAndDeaths(name(focus))} highlight={highlight} />
            {objectives}
          </div>
        )}

        {tab.key === "player" && (
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <div className="min-w-0 space-y-4">
              <GameFeats players={players} focus={focus} onFocus={setFocusId} />
              {timeline && (
                <>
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
                </>
              )}
            </div>
            <div className="min-w-0 space-y-4">
              {timeline && (
                <>
                  <GameKills focus={focus} />
                  <GameDeaths focus={focus} />
                </>
              )}
              {focus.keystone > 0 && (
                <Card>
                  <CardHeader title={t.runes.of(name(focus))} />
                  <div className="px-4 pb-4">
                    <RunePage primaryStyle={focus.primaryStyle} subStyle={focus.subStyle} runes={focus.runes} shards={focus.shards} />
                  </div>
                </Card>
              )}
            </div>
          </div>
        )}

        {tab.key === "compare" && (
          <>
            {hasDamageTypes && <DamageByTypeChart rows={damageRows} />}
            <MatchPings players={players} focus={focus} onFocus={setFocusId} />
            <AllStats players={players} focus={focus} onFocus={setFocusId} />
          </>
        )}
      </div>
    </div>
  );
}

/** The header, the tab bar and the overview's shapes; the other tabs come in the same time. */
function MatchLoading() {
  return (
    <Loading>
      <Bone className="h-4 w-20" />
      <Card className="px-5 py-4">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <Bone className="size-14 rounded-xl" />
          <span className="space-y-2">
            <Bone className="h-5 w-44" />
            <Bone className="h-3 w-56" />
          </span>
          <span className="ml-auto flex flex-wrap gap-6 max-sm:ml-0">
            {Array.from({ length: 6 }, (_, i) => (
              <Bone key={i} className="h-12 w-28" />
            ))}
          </span>
        </div>
        <div className="mt-3 flex flex-wrap gap-3 border-t border-line pt-4 pb-1">
          {Array.from({ length: 10 }, (_, i) => (
            <Bone key={i} className="size-6.5" />
          ))}
        </div>
      </Card>
      <Bone className="h-8 w-80 max-w-full" />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_24rem]">
        <ChartSkeleton height={540} />
        <Card className="max-lg:hidden">{null}</Card>
      </div>
      <ListSkeleton rows={6} />
      <ListSkeleton rows={6} />
    </Loading>
  );
}

/** "1:20 before the lane opponent", when both completed their quest. */
function questGap(t: ReturnType<typeof useT>, mine: number | null, theirs: number | null) {
  if (mine === null || theirs === null) return undefined;
  return t.quest.vsOpponent(clock(Math.abs(mine - theirs) / 1000), mine <= theirs);
}

/** The game's grade among the same role's, with the way to what it is made of. */
function GradeFact({ matchId, participantId, to }: { matchId: string; participantId: number; to: To }) {
  const t = useT();
  const { data } = useMatchPerformance(matchId, true);
  const game = data?.find((p) => p.participantId === participantId);
  const score = game?.standing.role?.overall;
  const usual = game?.usual?.standing.role?.overall;
  if (data && typeof score !== "number") return null;
  return (
    <Fact
      label={t.performance.grade}
      value={
        typeof score === "number" ? (
          <Link to={to} replace onClick={() => rememberTab("match", "performance")} title={t.performance.notRiot} className="hover:underline">
            {gradeOf(score)}
          </Link>
        ) : (
          "–"
        )
      }
      sub={typeof usual === "number" ? t.performance.usually(gradeOf(usual)) : undefined}
    />
  );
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
