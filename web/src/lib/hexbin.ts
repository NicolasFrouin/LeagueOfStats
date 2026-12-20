export { hexbin, type HexBin } from "@los/shared";

/** SVG path of a pointy-top hexagon. */
export function hexPath(cx: number, cy: number, radius: number) {
  const corners = Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 180) * (60 * i - 30);
    return `${(cx + radius * Math.cos(a)).toFixed(1)},${(cy + radius * Math.sin(a)).toFixed(1)}`;
  });
  return `M${corners.join("L")}Z`;
}
