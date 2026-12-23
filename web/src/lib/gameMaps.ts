import { COMMUNITY_DRAGON, MAP_BOUNDS, SUMMONERS_RIFT } from "@los/shared";

/** The client's match history art: its dark maps, and the buildings in each side's color. */
const CLIENT = `${COMMUNITY_DRAGON}/16.24/plugins/rcp-fe-lol-match-history/global/default`;

/** What is drawn on these maps, or with the client's icons: they are made for a dark background, in both themes. */
export const MAP_INK = "#010a13";

/** A tower or an inhibitor where it stands. Riot's positions move by a few units from one patch to another. */
export interface BuildingSpot {
  team: number;
  type: "TOWER_BUILDING" | "INHIBITOR_BUILDING";
  lane: string;
  tower: string | null;
  x: number;
  y: number;
}

export interface GameMap {
  image: string;
  /** What the image covers, in game units, as the client's own code has it. */
  min: { x: number; y: number };
  max: { x: number; y: number };
  buildings: BuildingSpot[];
}

type Spots = [lane: string, tower: string | null, x: number, y: number][];
const side = (team: number, spots: Spots): BuildingSpot[] => spots.map(([lane, tower, x, y]) => ({ team, type: tower ? "TOWER_BUILDING" : "INHIBITOR_BUILDING", lane, tower, x, y }));

/** The maps the client draws a game on. Swiftplay and URF are on the Rift too; Arena has no map. */
export const GAME_MAPS: Partial<Record<number, GameMap>> = {
  [SUMMONERS_RIFT]: {
    image: `${CLIENT}/map11.png`,
    min: { x: MAP_BOUNDS.minX, y: MAP_BOUNDS.minY },
    max: { x: MAP_BOUNDS.maxX, y: MAP_BOUNDS.maxY },
    buildings: [
      ...side(100, [
        ["TOP_LANE", "OUTER_TURRET", 981, 10441],
        ["TOP_LANE", "INNER_TURRET", 1512, 6699],
        ["TOP_LANE", "BASE_TURRET", 1169, 4287],
        ["TOP_LANE", null, 1172, 3583],
        ["MID_LANE", "OUTER_TURRET", 5846, 6396],
        ["MID_LANE", "INNER_TURRET", 5048, 4812],
        ["MID_LANE", "BASE_TURRET", 3651, 3696],
        ["MID_LANE", null, 3210, 3217],
        ["BOT_LANE", "OUTER_TURRET", 10504, 1029],
        ["BOT_LANE", "INNER_TURRET", 6919, 1483],
        ["BOT_LANE", "BASE_TURRET", 4281, 1253],
        ["BOT_LANE", null, 3468, 1230],
        ["MID_LANE", "NEXUS_TURRET", 1748, 2270],
        ["MID_LANE", "NEXUS_TURRET", 2177, 1807],
      ]),
      ...side(200, [
        ["TOP_LANE", "OUTER_TURRET", 4318, 13875],
        ["TOP_LANE", "INNER_TURRET", 7943, 13411],
        ["TOP_LANE", "BASE_TURRET", 10481, 13650],
        ["TOP_LANE", null, 11275, 13657],
        ["MID_LANE", "OUTER_TURRET", 8955, 8510],
        ["MID_LANE", "INNER_TURRET", 9767, 10113],
        ["MID_LANE", "BASE_TURRET", 11134, 11207],
        ["MID_LANE", null, 11593, 11669],
        ["BOT_LANE", "OUTER_TURRET", 13866, 4505],
        ["BOT_LANE", "INNER_TURRET", 13327, 8226],
        ["BOT_LANE", "BASE_TURRET", 13624, 10572],
        ["BOT_LANE", null, 13599, 11319],
        ["MID_LANE", "NEXUS_TURRET", 12611, 13084],
        ["MID_LANE", "NEXUS_TURRET", 13052, 12612],
      ]),
    ],
  },
  /** The Howling Abyss (ARAM). */
  12: {
    image: `${CLIENT}/map12.png`,
    min: { x: -28, y: -19 },
    max: { x: 12849, y: 12858 },
    buildings: [
      ...side(100, [
        ["MID_LANE", "OUTER_TURRET", 4943, 4929],
        ["MID_LANE", "BASE_TURRET", 3809, 3829],
        ["MID_LANE", null, 3119, 3176],
        ["MID_LANE", "NEXUS_TURRET", 2051, 2560],
        ["MID_LANE", "NEXUS_TURRET", 2493, 2101],
      ]),
      ...side(200, [
        ["MID_LANE", "OUTER_TURRET", 7883, 7767],
        ["MID_LANE", "BASE_TURRET", 9017, 8871],
        ["MID_LANE", null, 9690, 9520],
        ["MID_LANE", "NEXUS_TURRET", 10343, 10543],
        ["MID_LANE", "NEXUS_TURRET", 10692, 10180],
      ]),
    ],
  },
};

/** A building's icon in the client: teal for one side, red for the other. */
export const buildingIcon = (type: BuildingSpot["type"], blue: boolean) => `${CLIENT}/${type === "TOWER_BUILDING" ? "tower" : "inhibitor"}_building_${blue ? "blue" : "red"}.png`;

/** The client's stand-in for a champion when minions finish a building. */
export const minionIcon = (blue: boolean) => `${CLIENT}/minion-${blue ? 100 : 200}.jpg`;

/** Where a position falls on the image, as shares of its width and height from the top left. */
export const onMap = (map: GameMap, x: number, y: number) => ({
  left: (x - map.min.x) / (map.max.x - map.min.x),
  top: 1 - (y - map.min.y) / (map.max.y - map.min.y),
});

/** The spot a building destroyed at this position stood on, or null when none of that kind is near. */
export function buildingAt(map: GameMap, lostBy: number, type: string, x: number, y: number): BuildingSpot | null {
  let best: BuildingSpot | null = null;
  let distance = 500;
  for (const spot of map.buildings) {
    const d = Math.hypot(spot.x - x, spot.y - y);
    if (spot.team === lostBy && spot.type === type && d < distance) {
      best = spot;
      distance = d;
    }
  }
  return best;
}
