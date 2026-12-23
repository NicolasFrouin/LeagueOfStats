import { COMMUNITY_DRAGON, DATA_DRAGON, type StaticDataDto } from "@los/shared";
import type { Messages } from "../i18n/en.tsx";

const CDN = `${DATA_DRAGON}/cdn`;

export function championName(data: StaticDataDto | undefined, id: number | null | undefined) {
  if (!id) return "?";
  return data?.champions[id]?.name ?? `#${id}`;
}

export function championIcon(data: StaticDataDto | undefined, id: number) {
  const key = data?.champions[id]?.key;
  return data && key ? `${CDN}/${data.version}/img/champion/${key}.png` : null;
}

/** Items come and go between patches: use the game's own patch so removed items still have an icon. */
export function itemIcon(data: StaticDataDto | undefined, id: number, patch?: string) {
  if (!id || !data) return null;
  const version = patch ? `${patch}.1` : data.version;
  return `${CDN}/${version}/img/item/${id}.png`;
}

export function latestItemIcon(data: StaticDataDto | undefined, id: number) {
  return id && data ? `${CDN}/${data.version}/img/item/${id}.png` : null;
}

export function spellIcon(data: StaticDataDto | undefined, id: number) {
  const key = data?.spells[id]?.key;
  return data && key ? `${CDN}/${data.version}/img/spell/${key}.png` : null;
}

export function runeIcon(data: StaticDataDto | undefined, id: number) {
  const icon = data?.runes[id]?.icon;
  return icon ? `${CDN}/img/${icon}` : null;
}

/** From the client's own files: the game's miss some. */
export function augmentIcon(data: StaticDataDto | undefined, id: number) {
  const icon = data?.augments?.[id]?.icon;
  return icon ? `${COMMUNITY_DRAGON}/latest/plugins/rcp-be-lol-game-data/global/default/assets/${icon}` : null;
}

/** An ability's icon, from the champion's Data Dragon file name ("AhriQ.png"). */
export function abilityIcon(version: string, image: string) {
  return `${CDN}/${version}/img/spell/${image}`;
}

export function passiveIcon(version: string, image: string) {
  return `${CDN}/${version}/img/passive/${image}`;
}

export function profileIcon(data: StaticDataDto | undefined, id: number) {
  return data ? `${CDN}/${data.version}/img/profileicon/${id}.png` : null;
}

/** Common queues are translated; Riot describes the rest in English only; a queue it has not listed yet goes by its mode. */
export function queueName(t: Messages, data: StaticDataDto | undefined, queueId: number, gameMode?: string) {
  return t.queues.names[queueId] ?? data?.queues[queueId] ?? (gameMode ? t.queues.modes[gameMode] : undefined) ?? t.queues.unknown(queueId);
}
