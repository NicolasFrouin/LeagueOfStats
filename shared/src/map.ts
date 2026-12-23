/** Riot's number for the map; ARAM and Arena have their own. */
export const SUMMONERS_RIFT = 11;

/** Summoner's Rift in game units, as the client's map image covers it (the limits are those of the client's own code). */
export const MAP_BOUNDS = { minX: 0, minY: 0, maxX: 14820, maxY: 14881 };
/** The map is drawn on a square this many units wide; its zones are measured in the same units. */
export const MAP_SIZE = 512;
/** Zone hexagons, center to corner, in map units. */
export const MAP_HEX_RADIUS = 20;
/** The points view shows at most the newest this many kills and deaths; zones and totals count them all. */
export const MAP_POINTS = 4000;

/** Game coordinates to the drawn map (y grows downwards there). */
export const toMapPixels = (x: number, y: number) => ({
  x: ((x - MAP_BOUNDS.minX) / (MAP_BOUNDS.maxX - MAP_BOUNDS.minX)) * MAP_SIZE,
  y: MAP_SIZE - ((y - MAP_BOUNDS.minY) / (MAP_BOUNDS.maxY - MAP_BOUNDS.minY)) * MAP_SIZE,
});

/** One hexagon of the grouped map: its center (in the same units as the points) and what happened in it. */
export interface HexBin {
  key: string;
  x: number;
  y: number;
  kills: number;
  deaths: number;
}

const SQRT3 = Math.sqrt(3);

/** Nearest hexagon to fractional axial coordinates (cube rounding). */
function roundAxial(fq: number, fr: number): [number, number] {
  const fs = -fq - fr;
  let q = Math.round(fq);
  let r = Math.round(fr);
  const s = Math.round(fs);
  const dq = Math.abs(q - fq);
  const dr = Math.abs(r - fr);
  const ds = Math.abs(s - fs);
  if (dq > dr && dq > ds) q = -r - s;
  else if (dr > ds) r = -q - s;
  // Math.round gives -0 just under zero, which the database does not have.
  return [q + 0, r + 0];
}

/** Fractional axial coordinates of a point, before rounding to its hexagon. */
const axial = (x: number, y: number, radius: number): [number, number] => [((SQRT3 / 3) * x - y / 3) / radius, ((2 / 3) * y) / radius];

/** A hexagon from its axial coordinates. */
export const hexAt = (q: number, r: number, radius: number): HexBin => ({ key: `${q},${r}`, x: radius * SQRT3 * (q + r / 2), y: radius * 1.5 * r, kills: 0, deaths: 0 });

/** Groups points into pointy-top hexagons of the given radius (center to corner). */
export function hexbin(points: { x: number; y: number; kind: "kill" | "death" }[], radius: number): HexBin[] {
  const bins = new Map<string, HexBin>();
  for (const p of points) {
    const [q, r] = roundAxial(...axial(p.x, p.y, radius));
    const key = `${q},${r}`;
    let bin = bins.get(key);
    if (!bin) {
      bin = hexAt(q, r, radius);
      bins.set(key, bin);
    }
    if (p.kind === "kill") bin.kills++;
    else bin.deaths++;
  }
  return [...bins.values()];
}

/**
 * The fractional axial coordinates of the map's zones as linear functions of game coordinates (q = q.x·x + q.y·y +
 * q.c), for the database to place every event in its zone the way hexbin() does.
 */
export function mapAxes(radius = MAP_HEX_RADIUS) {
  const at = (x: number, y: number) => {
    const p = toMapPixels(x, y);
    return axial(p.x, p.y, radius);
  };
  const [q0, r0] = at(0, 0);
  const [qx, rx] = at(1000, 0);
  const [qy, ry] = at(0, 1000);
  return { q: { x: (qx - q0) / 1000, y: (qy - q0) / 1000, c: q0 }, r: { x: (rx - r0) / 1000, y: (ry - r0) / 1000, c: r0 } };
}
