import clsx from "clsx";
import { Minus, Plus, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { useT } from "../i18n/index.tsx";
import { MAX_ZOOM, panBy, WHOLE_MAP, zoomAt, type MapView } from "../lib/mapView.ts";

export interface MapZoom {
  view: MapView;
  /** The last change was a jump (a button, a double click) rather than a gesture followed step by step. */
  jumped: boolean;
  /** Changes what is in sight; `jump` slides there. */
  change: (next: (view: MapView) => MapView, jump?: boolean) => void;
}

/** What a map shows, kept by the page so that switching to the table and back does not lose it. */
export function useMapZoom(): MapZoom {
  const [state, setState] = useState({ view: WHOLE_MAP, jumped: false });
  const change = useCallback((next: (view: MapView) => MapView, jump = false) => setState((s) => ({ view: next(s.view), jumped: jump })), []);
  return { ...state, change };
}

/** A click's worth of zoom on the buttons and keys, and how close a double click goes. */
const STEP = 1.6;
const CLOSE = 3;

/**
 * The window over a map. Buttons, a double click, a pinch and Ctrl or ⌘ with the wheel zoom in; dragging moves the map.
 * The wheel alone keeps scrolling the page, unless the map was clicked or is already zoomed in.
 */
export function MapFrame({ zoom, label, className, style, children }: { zoom: MapZoom; label: string; className?: string; style?: CSSProperties; children: ReactNode }) {
  const t = useT();
  const { view, change } = zoom;
  const zoomed = view.z > 1;
  const box = useRef<HTMLDivElement>(null);
  const engaged = useRef(false);
  const level = useRef(view.z);
  level.current = view.z;
  const pointers = useRef(new Map<number, { x: number; y: number }>());

  const at = (clientX: number, clientY: number) => {
    const r = box.current!.getBoundingClientRect();
    return { x: (clientX - r.left) / r.width, y: (clientY - r.top) / r.height };
  };

  // React's own wheel listener is passive: it could not keep the page from scrolling.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      const asked = e.ctrlKey || e.metaKey;
      const out = e.deltaY > 0;
      if (!asked && !engaged.current && level.current === 1) return;
      // At either end, the page scrolls again; a pinch must never zoom the page instead.
      if (!asked && (out ? level.current === 1 : level.current === MAX_ZOOM)) return;
      e.preventDefault();
      const p = at(e.clientX, e.clientY);
      change((v) => zoomAt(v, Math.exp(-Math.max(-40, Math.min(40, e.deltaY)) * 0.01), p.x, p.y));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [change]);

  const onButton = (e: { target: EventTarget }) => (e.target as Element).closest("button") !== null;
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (onButton(e) || (e.pointerType === "mouse" && e.button !== 0)) return;
    engaged.current = true;
    pointers.current.set(e.pointerId, at(e.clientX, e.clientY));
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const from = pointers.current.get(e.pointerId);
    if (!from) return;
    const to = at(e.clientX, e.clientY);
    const other = [...pointers.current].find(([id]) => id !== e.pointerId)?.[1];
    if (other) {
      const apart = (p: { x: number; y: number }) => Math.max(0.02, Math.hypot(p.x - other.x, p.y - other.y));
      change((v) => zoomAt(panBy(v, (to.x - from.x) / 2, (to.y - from.y) / 2), apart(to) / apart(from), (to.x + other.x) / 2, (to.y + other.y) / 2));
    } else {
      // A still hand on a click must not take the pointer away from the marks.
      if (!zoomed || Math.hypot(to.x - from.x, to.y - from.y) < 0.006) return;
      if (!e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.setPointerCapture(e.pointerId);
      change((v) => panBy(v, to.x - from.x, to.y - from.y));
    }
    pointers.current.set(e.pointerId, to);
  };
  const onPointerEnd = (e: PointerEvent) => pointers.current.delete(e.pointerId);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.target !== e.currentTarget) return;
    const moves: Record<string, [number, number]> = { ArrowLeft: [0.2, 0], ArrowRight: [-0.2, 0], ArrowUp: [0, 0.2], ArrowDown: [0, -0.2] };
    if (e.key === "+" || e.key === "=") change((v) => zoomAt(v, STEP, 0.5, 0.5), true);
    else if (e.key === "-") change((v) => zoomAt(v, 1 / STEP, 0.5, 0.5), true);
    else if (e.key === "Escape" || e.key === "0") change(() => WHOLE_MAP, true);
    else if (zoomed && moves[e.key]) change((v) => panBy(v, ...moves[e.key]), true);
    else return;
    e.preventDefault();
  };

  const button = "flex size-7 items-center justify-center text-white hover:bg-white/20 disabled:opacity-40 disabled:hover:bg-transparent";
  return (
    <div
      ref={box}
      role="group"
      aria-label={label}
      tabIndex={0}
      onKeyDown={onKeyDown}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      onPointerLeave={(e) => {
        onPointerEnd(e);
        engaged.current = false;
      }}
      onDoubleClick={(e) => {
        if (onButton(e)) return;
        const p = at(e.clientX, e.clientY);
        change((v) => (v.z > 1 ? WHOLE_MAP : zoomAt(v, CLOSE, p.x, p.y)), true);
      }}
      className={clsx("relative overflow-hidden rounded-lg select-none", zoomed && "cursor-grab active:cursor-grabbing", className)}
      // One finger scrolls the page until the map is zoomed in; then it moves the map.
      style={{ ...style, touchAction: zoomed ? "none" : "pan-y" }}
    >
      {children}
      <div className="absolute right-2 bottom-2 z-30 flex overflow-hidden rounded-md bg-black/75">
        {zoomed && (
          <>
            <button type="button" className={button} onClick={() => change(() => WHOLE_MAP, true)} aria-label={t.zoom.mapReset} title={t.zoom.mapReset}>
              <X size={15} />
            </button>
            <button type="button" className={button} onClick={() => change((v) => zoomAt(v, 1 / STEP, 0.5, 0.5), true)} aria-label={t.zoom.mapOut} title={t.zoom.mapOut}>
              <Minus size={15} />
            </button>
          </>
        )}
        <button type="button" className={button} disabled={view.z >= MAX_ZOOM} onClick={() => change((v) => zoomAt(v, STEP, 0.5, 0.5), true)} aria-label={t.zoom.mapIn} title={t.zoom.mapHint}>
          <Plus size={15} />
        </button>
      </div>
    </div>
  );
}

/** The map itself inside its frame: what it holds is placed in shares of the map, and follows it. */
export function MapLayer({ zoom, children }: { zoom: MapZoom; children: ReactNode }) {
  const { z, x, y } = zoom.view;
  return (
    <div
      className={clsx("absolute", zoom.jumped && "transition-[left,top,width,height] duration-200 motion-reduce:transition-none")}
      style={{ width: `${z * 100}%`, height: `${z * 100}%`, left: `${-x * z * 100}%`, top: `${-y * z * 100}%` }}
    >
      {children}
    </div>
  );
}
