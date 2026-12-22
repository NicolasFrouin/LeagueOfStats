import { CHAMPION_SOURCES, DAMAGE_SOURCES, type DamageSource, type Feat, type ParticipantFeats, type TakedownDamage } from "@los/shared";
import type { ParticipantDto, TimelineEventDto, VictimDamageDto } from "../riot/types.ts";

/** Item burns and actives, dragon souls, Atakhan's rose, Arena augments…: Riot files them under any slot, often the Q's. */
const NOT_A_SPELL = /^(burning$|srx_|srt_|augment_|goh_|item|elixir|heraldleap|\d)/;
const SUMMONER = /^(summoner|snowball)/;
const ABILITIES = ["q", "w", "e", "r"] as const;

/**
 * Which of the attacker's sources a damage entry belongs to. Riot gives the spell slot: 0-3 the abilities, 4-5 the
 * summoner spells, 6-12 the items, 45-62 parts of abilities (Akshan's E shots), 63 the passive, 64 and up the basic
 * attacks. Slot 0 is also its default: without a spell name it is an item or a rune, not the Q.
 */
export function sourceOf(d: VictimDamageDto, championName: string): DamageSource {
  const name = (d.spellName ?? "").toLowerCase();
  const slot = d.spellSlot ?? -1;
  if (SUMMONER.test(name)) return "summoner";
  if (NOT_A_SPELL.test(name)) return "other";
  if (/(basic|crit)attack/.test(name)) return "attack";
  if (slot >= 1 && slot <= 3) return ABILITIES[slot];
  if (slot === 63) return "passive";
  if (slot === 4 || slot === 5) return "summoner";
  const champion = championName.toLowerCase();
  if ((slot === 0 || (slot >= 45 && slot <= 62)) && name) {
    if ((name.includes("passive") && !name.includes("qpassive")) || name === `${champion}p`) return "passive";
    if (slot === 0) return "q";
    if (d.basic) return "attack";
    return (name.startsWith(champion) && ABILITIES.find((a) => name[champion.length] === a)) || "other";
  }
  if (slot >= 64 && slot < 1000 && (d.basic || name.includes("attack"))) return "attack";
  return "other";
}

/** Players on the same side: the pair in Arena (whose two "teams" mix opponents), the team elsewhere. */
const sideOf = (p: ParticipantDto) => (typeof p.playerSubteamId === "number" && p.playerSubteamId ? `s${p.playerSubteamId}` : `t${p.teamId}`);

const NO_CHAMPION: Partial<Record<string, DamageSource>> = { TOWER: "tower", MINION: "minion", MONSTER: "monster" };

/** Each player's damage by source around kills, assists and deaths, from the kills Riot detailed. */
export function damageAroundKills(players: ParticipantDto[], events: TimelineEventDto[]): Map<number, Pick<ParticipantFeats, "kills" | "assists" | "deaths">> {
  const byId = new Map(players.map((p) => [p.participantId, p]));
  const takedowns = { kills: new Map<number, TakedownDamage>(), assists: new Map<number, TakedownDamage>() };
  const deaths = new Map<number, { n: number; damage: Map<string, number> }>();

  for (const e of events) {
    const victim = byId.get(e.victimId ?? 0);
    if (e.type !== "CHAMPION_KILL" || !victim || !e.victimDamageReceived?.length) continue;
    const death = deaths.get(victim.participantId) ?? { n: 0, damage: new Map<string, number>() };
    deaths.set(victim.participantId, death);
    death.n++;

    const dealt = new Map<number, number[]>();
    for (const d of e.victimDamageReceived) {
      const amount = (d.physicalDamage ?? 0) + (d.magicDamage ?? 0) + (d.trueDamage ?? 0);
      const dealer = byId.get(d.participantId);
      // Riot sometimes credits the victim's own side: that damage cannot be.
      if (!(amount > 0) || (dealer && sideOf(dealer) === sideOf(victim))) continue;
      const source = dealer ? sourceOf(d, dealer.championName) : NO_CHAMPION[d.type];
      if (!source) continue;
      const index = DAMAGE_SOURCES.indexOf(source);
      const key = `${dealer?.championId ?? 0}:${index}`;
      death.damage.set(key, (death.damage.get(key) ?? 0) + amount);
      if (!dealer) continue;
      const own = dealt.get(dealer.participantId) ?? CHAMPION_SOURCES.map(() => 0);
      own[index] += amount;
      dealt.set(dealer.participantId, own);
    }

    const add = (to: Map<number, TakedownDamage>, pid: number) => {
      if (!byId.has(pid)) return;
      const sum = to.get(pid) ?? { n: 0, damage: CHAMPION_SOURCES.map(() => 0) };
      to.set(pid, sum);
      sum.n++;
      dealt.get(pid)?.forEach((amount, i) => (sum.damage[i] += amount));
    };
    add(takedowns.kills, e.killerId ?? 0);
    for (const pid of e.assistingParticipantIds ?? []) add(takedowns.assists, pid);
  }

  return new Map(
    players.map((p) => {
      const death = deaths.get(p.participantId);
      return [
        p.participantId,
        {
          kills: takedowns.kills.get(p.participantId),
          assists: takedowns.assists.get(p.participantId),
          deaths: death && { n: death.n, damage: [...death.damage].map(([key, amount]): [number, number, number] => [...(key.split(":").map(Number) as [number, number]), amount]) },
        },
      ];
    }),
  );
}

/** Riot's names for the counted feats. */
function countsOf(p: ParticipantDto): Partial<Record<Feat, number>> {
  const c = p.challenges ?? {};
  const sent: Partial<Record<Feat, unknown>> = {
    soloKills: c.soloKills,
    outnumberedKills: c.outnumberedKills,
    towerDives: c.killsNearEnemyTurret,
    underTowerKills: c.killsUnderOwnTurret,
    oneSpellMultikills: c.multiKillOneSpell,
    flashMultikills: c.multikillsAfterAggressiveFlash,
    skillshotsHit: c.skillshotsHit,
    skillshotsDodged: c.skillshotsDodged,
    immobilizations: c.enemyChampionImmobilizations,
    alliesSaved: c.saveAllyFromDeath,
    healShield: c.effectiveHealAndShielding,
    epicSteals: c.epicMonsterSteals,
    buffsStolen: c.buffsStolen,
    closeCalls: c.survivedSingleDigitHpCount,
    killingSpree: p.largestKillingSpree,
    criticalStrike: p.largestCriticalStrike,
    fountainTakedowns: c.takedownsInEnemyFountain,
    elderMultikills: c.elderDragonMultikills,
    // Riot's name for a streak of 8 kills; without one there is no time, not a time of 0.
    fastestLegendary: c.fastestLegendary || undefined,
    bountyGold: c.bountyGold,
    jukes: c.dodgeSkillShotsSmallWindow,
    quickCleanses: c.quickCleanse,
    hugeDamageSurvived: c.tookLargeDamageSurvived,
    brushTakedowns: c.killAfterHiddenWithAlly,
    knockbacks: c.knockEnemyIntoTeamAndKill,
    flawlessAces: c.flawlessAces,
    // Riot only fills it in for the winners: a defeat is not a comeback of 0. Arena's pairs are behind everyone else's kills.
    comeback: p.win && !p.playerSubteamId ? c.maxKillDeficit : undefined,
    fistBumps: c.fistBumpParticipation,
    csLead: c.maxCsAdvantageOnLaneOpponent,
    levelLead: c.maxLevelLeadLaneOpponent,
    turretPlates: c.turretPlatesTaken,
    smitelessSteals: c.epicMonsterStolenWithoutSmite,
    blastCones: c.blastConeOppositeOpponentCount,
    infernalCinders: c.InfernalScalePickup,
    itemsBought: p.itemsPurchased,
  };
  return Object.fromEntries(Object.entries(sent).flatMap(([feat, v]) => (typeof v === "number" && Number.isFinite(v) ? [[feat, Math.round(v)]] : [])));
}

/** What a game adds to a player's champion: only what Riot sent, so old games do not count as zeros. */
export function featsOf(p: ParticipantDto, damage: Pick<ParticipantFeats, "kills" | "assists" | "deaths"> | undefined): ParticipantFeats {
  const counts = countsOf(p);
  const form = p.championTransform;
  const feats: ParticipantFeats = {
    counts: Object.keys(counts).length ? counts : undefined,
    form: form === 1 || form === 2 ? form : undefined,
    ...damage,
  };
  return Object.fromEntries(Object.entries(feats).filter(([, v]) => v !== undefined)) as ParticipantFeats;
}
