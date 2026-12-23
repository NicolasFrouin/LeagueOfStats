/** The part of a map in sight: how many times it is enlarged, and its top left corner as shares of the map. */
export interface MapView {
  z: number;
  x: number;
  y: number;
}

export const WHOLE_MAP: MapView = { z: 1, x: 0, y: 0 };
export const MAX_ZOOM = 8;

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** The window never leaves the map. */
const within = (z: number, x: number, y: number): MapView => ({ z, x: clamp(x, 0, 1 - 1 / z), y: clamp(y, 0, 1 - 1 / z) });

/** Enlarges by `factor` around a point of the window (shares of its width and height), which stays under the pointer. */
export function zoomAt(view: MapView, factor: number, fx: number, fy: number): MapView {
  const z = clamp(view.z * factor, 1, MAX_ZOOM);
  return within(z, view.x + fx / view.z - fx / z, view.y + fy / view.z - fy / z);
}

/** Moves the map with a pointer that moved by these shares of the window. */
export const panBy = (view: MapView, dx: number, dy: number): MapView => within(view.z, view.x - dx / view.z, view.y - dy / view.z);

/** Moves the window just enough to have a point of the map in sight, a little away from its edges. */
export function reveal(view: MapView, px: number, py: number): MapView {
  const size = 1 / view.z;
  const margin = size * 0.12;
  const shift = (start: number, p: number) => clamp(start, p + margin - size, p - margin);
  return within(view.z, shift(view.x, px), shift(view.y, py));
}

/** Marks grow far less than the map, so that zooming in pulls them apart. */
export const markScale = (z: number) => z ** 0.3;
