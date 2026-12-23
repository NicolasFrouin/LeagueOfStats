import type { AugmentRarity } from "@los/shared";
import clsx from "clsx";
import { Check } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useT } from "../i18n/index.tsx";
import { useItemDetails, useStatic } from "../lib/api.ts";
import { augmentIcon, championIcon, championName, itemIcon, latestItemIcon, profileIcon, runeIcon, spellIcon } from "../lib/ddragon.ts";
import { clock, int } from "../lib/format.ts";
import { MAP_INK } from "../lib/gameMaps.ts";
import { parseItemText, type ItemTextNode } from "../lib/itemText.ts";
import { HoverCard } from "./HoverCard.tsx";

function Img({ src, fallbackSrc, alt, title, size, className, rounded = "rounded-md" }: { src: string | null; fallbackSrc?: string | null; alt: string; title?: string; size: number; className?: string; rounded?: string }) {
  const [failed, setFailed] = useState(0);
  const current = failed === 0 ? src : failed === 1 ? fallbackSrc : null;
  if (!current) return <span className={clsx("inline-block shrink-0 bg-surface-3", rounded, className)} style={{ width: size, height: size }} title={title ?? alt} />;
  return (
    <img
      src={current}
      alt={alt}
      title={title ?? alt}
      width={size}
      height={size}
      loading="lazy"
      onError={() => setFailed((n) => n + 1)}
      className={clsx("inline-block shrink-0 bg-surface-3 object-cover", rounded, className)}
      style={{ width: size, height: size }}
    />
  );
}

export function ChampionIcon({ id, size = 32, className, title }: { id: number; size?: number; className?: string; title?: string }) {
  const { data } = useStatic();
  return <Img src={championIcon(data, id)} alt={championName(data, id)} title={title} size={size} className={className} />;
}

/** An item's icon; pointing at it (or tapping it) shows what the item did on that game's patch. */
export function ItemIcon({ id, size = 22, patch, note }: { id: number; size?: number; patch?: string; note?: ReactNode }) {
  const { data } = useStatic();
  const t = useT();
  if (!id) return <span className="inline-block shrink-0 rounded bg-surface-2" style={{ width: size, height: size }} />;
  return (
    <HoverCard className="inline-flex shrink-0" content={() => <ItemCard id={id} patch={patch} note={note} />}>
      <Img src={itemIcon(data, id, patch)} fallbackSrc={latestItemIcon(data, id)} alt={data?.items[id]?.name ?? t.icons.item(id)} title="" size={size} rounded="rounded" />
    </HoverCard>
  );
}

function ItemCard({ id, patch, note }: { id: number; patch?: string; note?: ReactNode }) {
  const t = useT();
  const { data } = useStatic();
  const details = useItemDetails(patch, true);
  const item = details.data?.items[id];
  const gold = item?.gold ?? data?.items[id]?.gold ?? 0;
  return (
    <div className="rounded-lg border border-line bg-surface p-3 text-xs shadow-lg">
      <div className="flex items-center gap-2.5">
        <Img src={itemIcon(data, id, patch)} fallbackSrc={latestItemIcon(data, id)} alt="" size={32} rounded="rounded" />
        <div className="min-w-0">
          <div className="text-sm font-semibold text-ink">{item?.name ?? data?.items[id]?.name ?? t.icons.item(id)}</div>
          {gold > 0 && <div className="tnum text-ink-2">{t.item.cost(int(gold))}</div>}
        </div>
      </div>
      {note && <div className="mt-2 rounded-md bg-surface-2 px-2 py-1 text-ink">{note}</div>}
      <div className="mt-2 leading-relaxed text-ink-2">
        {details.isPending ? t.item.loading : item?.description ? <ItemText source={item.description} /> : t.item.missing}
      </div>
      {patch && details.data && <div className="mt-2 text-[11px] text-ink-3">{t.item.patch(patch)}</div>}
    </div>
  );
}

const ITEM_TEXT_CLASS = {
  block: "mb-2 block",
  name: "font-semibold text-ink",
  value: "font-semibold text-ink",
  keyword: "text-ink",
  aside: "text-ink-3 italic",
} as const;

function ItemText({ source }: { source: string }) {
  const render = (nodes: ItemTextNode[]): ReactNode =>
    nodes.map((node, i) => {
      if (typeof node === "string") return node;
      if ("br" in node) return <br key={i} />;
      return (
        <span key={i} className={ITEM_TEXT_CLASS[node.style]}>
          {render(node.children)}
        </span>
      );
    });
  return <>{render(parseItemText(source))}</>;
}

/**
 * The role quest slot, after the trinket: the bot lane's boots once its quest is done, the support's Control Wards,
 * or the quest item / reward for the other roles. A check marks a completed quest, an empty ring an unfinished one.
 */
export function QuestSlot({ item, done, at, patch, size = 22 }: { item: number; done: boolean | null; at: number | null; patch?: string; size?: number }) {
  const t = useT();
  if (!item) return null;
  const state = done === null ? t.quest.none : done ? (at !== null ? t.quest.doneAt(clock(at / 1000)) : t.quest.done) : t.quest.notDone;
  return (
    <span className="relative ml-1 inline-flex shrink-0">
      <ItemIcon id={item} patch={patch} size={size} note={`${t.quest.slot} · ${state}`} />
      {done !== null && (
        <span
          aria-hidden
          className={clsx("absolute -right-1 -bottom-1 flex size-3 items-center justify-center rounded-full ring-2 ring-surface", done ? "bg-good text-white" : "border border-ink-3 bg-surface")}
        >
          {done && <Check size={8} strokeWidth={4} />}
        </span>
      )}
    </span>
  );
}

export function SpellIcon({ id, size = 18 }: { id: number; size?: number }) {
  const { data } = useStatic();
  const t = useT();
  return <Img src={spellIcon(data, id)} alt={data?.spells[id]?.name ?? t.icons.spell} size={size} rounded="rounded" />;
}

/** A rune, tree or stat shard; pointing at a rune (or tapping it) shows what it does. */
export function RuneIcon({ id, size = 18, className }: { id: number; size?: number; className?: string }) {
  const { data } = useStatic();
  const t = useT();
  const rune = data?.runes[id];
  const img = <Img src={runeIcon(data, id)} alt={rune?.name ?? t.icons.rune} title={rune ? "" : undefined} size={size} rounded="rounded-full" className={clsx("bg-transparent", className)} />;
  if (!rune) return img;
  return (
    <HoverCard className="inline-flex shrink-0" content={() => <RuneCard id={id} />}>
      {img}
    </HoverCard>
  );
}

function RuneCard({ id }: { id: number }) {
  const { data } = useStatic();
  const rune = data?.runes[id];
  if (!rune) return null;
  const tree = rune.tree ? data?.runes[rune.tree] : undefined;
  return (
    <div className="rounded-lg border border-line bg-surface p-3 text-xs shadow-lg">
      <div className="flex items-center gap-2.5">
        <Img src={runeIcon(data, id)} alt="" size={32} rounded="rounded-full" className="bg-transparent" />
        <div className="min-w-0">
          <div className="text-sm font-semibold text-ink">{rune.name}</div>
          {tree && <div className="text-ink-2">{tree.name}</div>}
        </div>
      </div>
      {rune.desc && (
        <div className="mt-2 leading-relaxed text-ink-2">
          <ItemText source={rune.desc} />
        </div>
      )}
    </div>
  );
}

/** The game's own colors for an augment's rarity, around the icon; the card says it in words. */
const RARITY_COLORS: Record<AugmentRarity, string> = { silver: "#a3b4bd", gold: "#d2a94f", prismatic: "#b583f0" };

function AugmentImage({ id, size }: { id: number; size: number }) {
  const { data } = useStatic();
  const t = useT();
  const augment = data?.augments?.[id];
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-md"
      style={{ width: size, height: size, background: MAP_INK, boxShadow: `inset 0 0 0 1.5px ${augment?.rarity ? RARITY_COLORS[augment.rarity] : "var(--axis)"}` }}
    >
      <Img src={augmentIcon(data, id)} alt={augment?.name ?? t.arena.augment(id)} title="" size={size - 4} rounded="rounded" className="bg-transparent" />
    </span>
  );
}

/** An Arena augment, a white drawing on a dark tile in both themes; pointing at it (or tapping it) shows what it does. */
export function AugmentIcon({ id, size = 22 }: { id: number; size?: number }) {
  return (
    <HoverCard
      className="inline-flex shrink-0"
      content={() => (
        <div className="rounded-lg border border-line bg-surface p-3 text-xs shadow-lg">
          <AugmentText id={id} />
        </div>
      )}
    >
      <AugmentImage id={id} size={size} />
    </HoverCard>
  );
}

/** An augment's icon, name, rarity and effect, when Riot's text has its numbers. */
export function AugmentText({ id }: { id: number }) {
  const { data } = useStatic();
  const t = useT();
  const augment = data?.augments?.[id];
  return (
    <>
      <div className="flex items-center gap-2.5">
        <AugmentImage id={id} size={34} />
        <div className="min-w-0">
          <div className="text-sm font-semibold text-ink">{augment?.name ?? t.arena.augment(id)}</div>
          {augment && <div className="text-xs text-ink-2">{augment.rarity ? t.arena.rarities[augment.rarity] : t.arena.otherRarity}</div>}
        </div>
      </div>
      {augment?.desc && (
        <div className="mt-2 text-xs leading-relaxed text-ink-2">
          <ItemText source={augment.desc} />
        </div>
      )}
    </>
  );
}

export function ProfileIcon({ id, size = 28 }: { id: number; size?: number }) {
  const { data } = useStatic();
  const t = useT();
  return <Img src={profileIcon(data, id)} alt={t.icons.profile} size={size} rounded="rounded-full" />;
}

export function ChampionLabel({ id, size = 24 }: { id: number; size?: number }) {
  const { data } = useStatic();
  return (
    <span className="inline-flex min-w-0 items-center gap-2 align-middle">
      <ChampionIcon id={id} size={size} />
      <span className="truncate">{championName(data, id)}</span>
    </span>
  );
}
