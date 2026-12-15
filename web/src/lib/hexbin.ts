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
  return [q, r];
}

/** Groups points into pointy-top hexagons of the given radius (center to corner). */
export function hexbin(points: { x: number; y: number; kind: "kill" | "death" }[], radius: number): HexBin[] {
  const bins = new Map<string, HexBin>();
  for (const p of points) {
    const [q, r] = roundAxial(((SQRT3 / 3) * p.x - p.y / 3) / radius, ((2 / 3) * p.y) / radius);
    const key = `${q},${r}`;
    let bin = bins.get(key);
    if (!bin) {
      bin = { key, x: radius * SQRT3 * (q + r / 2), y: radius * 1.5 * r, kills: 0, deaths: 0 };
      bins.set(key, bin);
    }
    if (p.kind === "kill") bin.kills++;
    else bin.deaths++;
  }
  return [...bins.values()];
}

/** SVG path of a pointy-top hexagon. */
export function hexPath(cx: number, cy: number, radius: number) {
  const corners = Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 180) * (60 * i - 30);
    return `${(cx + radius * Math.cos(a)).toFixed(1)},${(cy + radius * Math.sin(a)).toFixed(1)}`;
  });
  return `M${corners.join("L")}Z`;
}
