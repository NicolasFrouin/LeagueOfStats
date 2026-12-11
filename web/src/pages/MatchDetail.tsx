import { POSITION_LABELS, type ParticipantDetail, type Position, type TeamDetail } from "@los/shared";
import clsx from "clsx";
import { ArrowLeft } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link, useParams } from "react-router";
import { ChartCard } from "../charts/kit.tsx";
import { GoldDiffChart, LaneChart, MapPlot, mapTime, type MapPoint } from "../charts/match.tsx";
import { ChampionIcon, ItemIcon, RuneIcon, SpellIcon } from "../components/icons.tsx";
import { AccountDot, Card, CardHeader, Delta, EmptyState, Result, Spinner } from "../components/ui.tsx";
import { TooltipBox } from "../charts/kit.tsx";
import { useMatch, useStatic } from "../lib/api.ts";
import { championName, queueName } from "../lib/ddragon.ts";
import { clock, compact, dateTime, int, kdaRatio, one, pct } from "../lib/format.ts";
import { useFilters } from "../lib/filters.ts";

const OBJECTIVE_LABELS: Record<string, string> = {
  DRAGON: "Dragon",
  BARON_NASHOR: "Baron",
  RIFTHERALD: "Rift Herald",
  HORDE: "Void Grub",
  ATAKHAN: "Atakhan",
  ELDER_DRAGON: "Elder Dragon",
  TOWER_BUILDING: "Tower",
  INHIBITOR_BUILDING: "Inhibitor",
};

export function MatchDetail() {
  const { matchId = "" } = useParams();
  const { search } = useFilters();
  const match = useMatch(matchId);
  const { data: statics } = useStatic();
  const tracked = match.data?.participants.filter((p) => p.colorSlot !== null) ?? [];
  const [focusId, setFocusId] = useState<number | null>(null);

  if (match.isLoading) return <Spinner />;
  if (!match.data) return <EmptyState title="Match not found">It may not be fetched yet.</EmptyState>;

  const m = match.data;
  const focus = m.participants.find((p) => p.participantId === focusId) ?? tracked[0] ?? m.participants[0];
  const opponent = m.participants.find((p) => p.teamId !== focus.teamId && p.position && p.position === focus.position) ?? null;
  const teams = [...m.teams].sort((a, b) => (a.teamId === focus.teamId ? -1 : b.teamId === focus.teamId ? 1 : 0));
  const timeline = m.timeline;
  const name = (p: ParticipantDetail) => `${p.gameName || championName(statics, p.championId)}`;

  const mapPoints: MapPoint[] = (timeline?.kills ?? []).flatMap((k, i) => {
    const kind = k.killer === focus.participantId ? "kill" : k.victim === focus.participantId ? "death" : null;
    if (!kind) return [];
    const other = m.participants.find((p) => p.participantId === (kind === "kill" ? k.victim : k.killer));
    return [
      {
        key: String(i),
        x: k.x,
        y: k.y,
        kind,
        tooltip: (
          <TooltipBox
            title={mapTime(k.t)}
            rows={[{ key: "k", label: kind === "kill" ? `killed ${other ? championName(statics, other.championId) : "?"}` : `killed by ${other ? championName(statics, other.championId) : "a tower or monster"}`, value: kind === "kill" ? "Kill" : "Death" }]}
          />
        ),
      },
    ];
  });

  return (
    <div className="space-y-4">
      <Link to={{ pathname: "/matches", search }} className="inline-flex items-center gap-1 text-sm text-ink-2 hover:text-ink">
        <ArrowLeft size={15} /> Matches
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
              {queueName(statics, m.queueId)} · {dateTime(m.start)} · {clock(m.duration)} · patch {m.patch}
            </div>
          </div>
          <div className="ml-auto flex flex-wrap gap-6 text-sm">
            <Fact label="KDA" value={`${focus.kills} / ${focus.deaths} / ${focus.assists}`} sub={`${kdaRatio(focus.kills, focus.deaths, focus.assists)} ratio`} />
            <Fact label="CS" value={int(focus.cs)} sub={`${one(focus.cs / (m.duration / 60))} per min`} />
            <Fact label="Damage" value={compact(focus.damage)} sub={`${pct(focus.kp)} kill part.`} />
            <Fact label="Vision" value={int(focus.vision)} sub={`${focus.controlWards} control wards`} />
            {m.lpDeltas[focus.puuid] !== undefined && <Fact label="LP" value={<Delta value={m.lpDeltas[focus.puuid]} />} />}
          </div>
        </div>
        {tracked.length > 1 && (
          <div className="mt-3 flex gap-2 border-t border-line pt-3 text-sm">
            {tracked.map((p) => (
              <button key={p.participantId} onClick={() => setFocusId(p.participantId)} className={clsx("flex items-center gap-1.5 rounded-lg px-2 py-1", p === focus ? "bg-surface-3" : "text-ink-2 hover:bg-surface-2")}>
                <AccountDot slot={p.colorSlot} />
                {p.gameName}
              </button>
            ))}
          </div>
        )}
      </Card>

      {timeline ? (
        <div className="grid gap-4 xl:grid-cols-2">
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
          <EmptyState title="No timeline for this game">Set BACKFILL_TIMELINES=true to fetch timelines for older games too.</EmptyState>
        </Card>
      )}

      {teams.map((team) => (
        <Scoreboard key={team.teamId} team={team} players={m.participants.filter((p) => p.teamId === team.teamId)} focus={focus} onFocus={setFocusId} patch={m.patch} duration={m.duration} remake={m.remake} />
      ))}

      {timeline && (
        <div className="grid gap-4 xl:grid-cols-2">
          <div className="space-y-4">
            <Card>
              <CardHeader title={`${name(focus)}'s build`} subtitle="Purchases in order, undone buys removed; struck-through items were sold" />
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
            <Objectives objectives={timeline.objectives} focusTeam={focus.teamId} />
          </div>
          {m.gameMode === "CLASSIC" ? (
            <MapPlot points={mapPoints} title={`${name(focus)}'s kills and deaths`} />
          ) : (
            <Card>
              <EmptyState title="No map for this mode">Kill positions are drawn on Summoner's Rift only.</EmptyState>
            </Card>
          )}
        </div>
      )}
    </div>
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

function Scoreboard({ team, players, focus, onFocus, patch, duration, remake }: { team: TeamDetail; players: ParticipantDetail[]; focus: ParticipantDetail; onFocus: (id: number) => void; patch: string; duration: number; remake: boolean }) {
  const { data: statics } = useStatic();
  const maxDamage = Math.max(1, ...players.map((p) => p.damage));
  const o = team.objectives;
  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-b border-line px-4 py-2.5 text-sm">
        <Result win={team.win} remake={remake} />
        <span className="text-ink-2">{team.teamId === focus.teamId ? "Your team" : "Enemy team"}</span>
        <span className="tnum text-ink-2">
          {o.champion} kills · {o.tower} towers · {o.dragon} dragons · {o.baron} barons · {o.horde} grubs
          {o.atakhan ? ` · Atakhan` : ""}
        </span>
        {team.bans.length > 0 && (
          <span className="ml-auto flex items-center gap-1 text-xs text-ink-3">
            Bans
            {team.bans.map((id, i) => (
              <ChampionIcon key={`${id}-${i}`} id={id} size={18} className="grayscale" />
            ))}
          </span>
        )}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[860px] text-sm">
          <thead className="text-xs text-ink-2">
            <tr>
              <th className="py-2 pl-4 text-left font-medium">Player</th>
              <th className="text-right font-medium">KDA</th>
              <th className="text-right font-medium">CS</th>
              <th className="pl-6 text-left font-medium">Damage to champions</th>
              <th className="text-right font-medium">Gold</th>
              <th className="text-right font-medium">Vision</th>
              <th className="pr-4 pl-4 text-left font-medium">Items</th>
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
                        <AccountDot slot={p.colorSlot} />
                        {p.gameName}
                        <span className="font-normal text-ink-3">#{p.tagLine}</span>
                      </div>
                      <div className="text-xs text-ink-2">
                        {championName(statics, p.championId)}
                        {p.position ? ` · ${POSITION_LABELS[p.position as Position] ?? p.position}` : ""}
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
                  <div className="text-xs text-ink-2">{one(p.cs / (duration / 60))}/m</div>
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
                <td className="pr-4 pl-4">
                  <div className="flex gap-0.5">
                    {p.items.map((id, i) => (
                      <ItemIcon key={i} id={id} patch={patch} size={24} />
                    ))}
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
  const keys = ["Q", "W", "E", "R"];
  return (
    <Card>
      <CardHeader title="Skill order" subtitle="Ability leveled at each champion level" />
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

function Objectives({ objectives, focusTeam }: { objectives: { t: number; type: string; subType: string | null; teamId: number }[]; focusTeam: number }) {
  return (
    <ChartCard title="Objectives" subtitle="Epic monsters and buildings, in order">
      {!objectives.length && <EmptyState title="No objectives recorded" />}
      <ul className="max-h-72 space-y-0.5 overflow-y-auto px-2 text-sm">
        {objectives.map((o, i) => (
          <li key={i} className="flex items-center gap-3 rounded px-2 py-1">
            <span className="tnum w-10 text-xs text-ink-3">{clock(o.t / 1000)}</span>
            <span className="inline-block size-2 rounded-full" style={{ background: o.teamId === focusTeam ? "var(--div-pos)" : "var(--div-neg)" }} />
            <span className="text-ink">{OBJECTIVE_LABELS[o.subType ?? ""] ?? OBJECTIVE_LABELS[o.type] ?? o.type.replace(/_/g, " ").toLowerCase()}</span>
            {o.subType && o.type === "DRAGON" && <span className="text-xs text-ink-2">{o.subType.replace("_DRAGON", "").toLowerCase()}</span>}
            <span className="ml-auto text-xs text-ink-2">{o.teamId === focusTeam ? "Your team" : "Enemy team"}</span>
          </li>
        ))}
      </ul>
    </ChartCard>
  );
}
