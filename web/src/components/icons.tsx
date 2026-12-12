import clsx from "clsx";
import { Check } from "lucide-react";
import { useState } from "react";
import { useT } from "../i18n/index.tsx";
import { useStatic } from "../lib/api.ts";
import { championIcon, championName, itemIcon, latestItemIcon, profileIcon, runeIcon, spellIcon } from "../lib/ddragon.ts";
import { clock } from "../lib/format.ts";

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

export function ChampionIcon({ id, size = 32, className }: { id: number; size?: number; className?: string }) {
  const { data } = useStatic();
  return <Img src={championIcon(data, id)} alt={championName(data, id)} size={size} className={className} />;
}

export function ItemIcon({ id, size = 22, patch, title }: { id: number; size?: number; patch?: string; title?: string }) {
  const { data } = useStatic();
  const t = useT();
  if (!id) return <span className="inline-block shrink-0 rounded bg-surface-2" style={{ width: size, height: size }} />;
  return <Img src={itemIcon(data, id, patch)} fallbackSrc={latestItemIcon(data, id)} alt={data?.items[id]?.name ?? t.icons.item(id)} title={title} size={size} rounded="rounded" />;
}

/**
 * The role quest slot, after the trinket: the bot lane's boots once its quest is done, the support's Control Wards,
 * or the quest item / reward for the other roles. A check marks a completed quest, an empty ring an unfinished one.
 */
export function QuestSlot({ item, done, at, patch, size = 22 }: { item: number; done: boolean | null; at: number | null; patch?: string; size?: number }) {
  const { data } = useStatic();
  const t = useT();
  if (!item) return null;
  const state = done === null ? t.quest.none : done ? (at !== null ? t.quest.doneAt(clock(at / 1000)) : t.quest.done) : t.quest.notDone;
  const title = `${t.quest.slot}: ${data?.items[item]?.name ?? t.icons.item(item)} · ${state}`;
  return (
    <span className="relative ml-1 inline-flex shrink-0">
      <ItemIcon id={item} patch={patch} size={size} title={title} />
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

export function RuneIcon({ id, size = 18 }: { id: number; size?: number }) {
  const { data } = useStatic();
  const t = useT();
  return <Img src={runeIcon(data, id)} alt={data?.runes[id]?.name ?? t.icons.rune} size={size} rounded="rounded-full" className="bg-transparent" />;
}

export function ProfileIcon({ id, size = 28 }: { id: number; size?: number }) {
  const { data } = useStatic();
  const t = useT();
  return <Img src={profileIcon(data, id)} alt={t.icons.profile} size={size} rounded="rounded-full" />;
}

export function ChampionLabel({ id, size = 24 }: { id: number; size?: number }) {
  const { data } = useStatic();
  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      <ChampionIcon id={id} size={size} />
      <span className="truncate">{championName(data, id)}</span>
    </span>
  );
}
