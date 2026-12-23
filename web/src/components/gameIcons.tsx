import { COMMUNITY_DRAGON, DATA_DRAGON, PINGS as PING_TYPES, type ParticipantStatKey, type Ping } from "@los/shared";
import clsx from "clsx";
import { useState } from "react";

/** Riot's own game art, from CommunityDragon, pinned to one patch: Riot renames these files now and then. */
const CDRAGON = `${COMMUNITY_DRAGON}/16.24/game/assets`;
const MINIMAP = `${CDRAGON}/ux/minimap/icons`;
const PINGS = `${CDRAGON}/ux/minimap/pings`;
/** The ward items' icons, clearer than the minimap's: Stealth Ward, Control Ward and Oracle Lens (the sweeper). */
const ITEMS = `${DATA_DRAGON}/cdn/16.24.1/img/item`;

/** Each ping's icon on the game's ping wheel; Riot's API docs describe several ("getBack: yellow circle with a horizontal line"). */
const PING_FILES: Record<Ping, string> = {
  allIn: "all_in",
  assistMe: "assist",
  bait: "bait",
  basic: "ping",
  command: "ping",
  danger: "retreat",
  enemyMissing: "mia_new",
  enemyVision: "area_is_warded_small_red_new",
  getBack: "caution",
  hold: "hold",
  needVision: "need_ward",
  onMyWay: "on_my_way_new",
  push: "push",
  retreat: "retreat",
  visionCleared: "cleared",
};

export const pingIcon = (ping: Ping) => `${PINGS}/${PING_FILES[ping]}.png`;

export const GAME_ICONS = {
  dragon: `${MINIMAP}/dragon.png`,
  baron: `${MINIMAP}/baron.png`,
  herald: `${MINIMAP}/riftherald.png`,
  voidgrub: `${MINIMAP}/grub.png`,
  atakhan: `${MINIMAP}/atakhan_v.png`,
  tower: `${MINIMAP}/tower.png`,
  inhibitor: `${MINIMAP}/inhibitor.png`,
  scuttle: `${CDRAGON}/characters/sru_crab/hud/crab_circle_0.png`,
  ward: `${ITEMS}/3340.png`,
  controlWard: `${ITEMS}/2055.png`,
  sweeper: `${ITEMS}/3364.png`,
} as const;
export type GameIconName = keyof typeof GAME_ICONS;

/** Epic monsters and buildings as the match timeline names them; dragons by their element. */
const OBJECTIVE_ICONS: Record<string, string> = {
  DRAGON: GAME_ICONS.dragon,
  ELDER_DRAGON: `${MINIMAP}/dragon_elder.png`,
  FIRE_DRAGON: `${MINIMAP}/dragon_infernal.png`,
  WATER_DRAGON: `${MINIMAP}/dragon_ocean.png`,
  EARTH_DRAGON: `${MINIMAP}/dragon_mountain.png`,
  AIR_DRAGON: `${MINIMAP}/dragon_cloud.png`,
  HEXTECH_DRAGON: `${MINIMAP}/dragon_hextech.png`,
  CHEMTECH_DRAGON: `${MINIMAP}/dragon_chemtech.png`,
  BARON_NASHOR: GAME_ICONS.baron,
  RIFTHERALD: GAME_ICONS.herald,
  HORDE: GAME_ICONS.voidgrub,
  ATAKHAN: GAME_ICONS.atakhan,
  TOWER_BUILDING: GAME_ICONS.tower,
  INHIBITOR_BUILDING: GAME_ICONS.inhibitor,
};

export const objectiveIcon = (type: string, subType?: string | null) => (subType ? OBJECTIVE_ICONS[subType] : undefined) ?? OBJECTIVE_ICONS[type] ?? null;

/** The match page's per-player stats that have a fitting piece of game art. */
const STAT_ICONS: Partial<Record<ParticipantStatKey, string>> = {
  ...Object.fromEntries(PING_TYPES.map((ping) => [`${ping}Pings`, pingIcon(ping)])),
  wardsPlaced: GAME_ICONS.ward,
  wardsKilled: GAME_ICONS.sweeper,
  visionWardsBoughtInGame: GAME_ICONS.controlWard,
  detectorWardsPlaced: GAME_ICONS.controlWard,
  turretTakedowns: GAME_ICONS.tower,
  turretKills: GAME_ICONS.tower,
  inhibitorKills: GAME_ICONS.inhibitor,
  dragonKills: GAME_ICONS.dragon,
  baronKills: GAME_ICONS.baron,
};

export const statIcon = (key: ParticipantStatKey) => STAT_ICONS[key] ?? null;

/** A tier's crest, as the client draws it beside a rank; null is unranked. */
export const rankCrest = (tier: string | null) =>
  `${COMMUNITY_DRAGON}/16.24/plugins/rcp-fe-lol-static-assets/global/default/images/ranked-mini-crests/${(tier ?? "unranked").toLowerCase()}.svg`;

/**
 * A small piece of game art beside a label that already says what it is, so screen readers skip it.
 * When CommunityDragon is unreachable it keeps its room, empty, so rows still line up.
 */
export function GameIcon({ src, size = 18, className }: { src: string | null; size?: number; className?: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  const style = { width: size, height: size };
  if (!src || failed === src) return <span aria-hidden className={clsx("inline-block shrink-0", className)} style={style} />;
  return (
    <img
      src={src}
      alt=""
      aria-hidden
      width={size}
      height={size}
      loading="lazy"
      draggable={false}
      onError={() => setFailed(src)}
      className={clsx("inline-block shrink-0 object-contain", className)}
      style={style}
    />
  );
}
