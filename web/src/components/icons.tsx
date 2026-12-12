import clsx from "clsx";
import { useState } from "react";
import { useT } from "../i18n/index.tsx";
import { useStatic } from "../lib/api.ts";
import { championIcon, championName, itemIcon, latestItemIcon, profileIcon, runeIcon, spellIcon } from "../lib/ddragon.ts";

function Img({ src, fallbackSrc, alt, size, className, rounded = "rounded-md" }: { src: string | null; fallbackSrc?: string | null; alt: string; size: number; className?: string; rounded?: string }) {
  const [failed, setFailed] = useState(0);
  const current = failed === 0 ? src : failed === 1 ? fallbackSrc : null;
  if (!current) return <span className={clsx("inline-block shrink-0 bg-surface-3", rounded, className)} style={{ width: size, height: size }} title={alt} />;
  return (
    <img
      src={current}
      alt={alt}
      title={alt}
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

export function ItemIcon({ id, size = 22, patch }: { id: number; size?: number; patch?: string }) {
  const { data } = useStatic();
  const t = useT();
  if (!id) return <span className="inline-block shrink-0 rounded bg-surface-2" style={{ width: size, height: size }} />;
  return <Img src={itemIcon(data, id, patch)} fallbackSrc={latestItemIcon(data, id)} alt={data?.items[id]?.name ?? t.icons.item(id)} size={size} rounded="rounded" />;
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
