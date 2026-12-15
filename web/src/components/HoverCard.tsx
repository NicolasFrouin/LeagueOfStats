import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";

const WIDTH = 288;
const GAP = 6;
/** Room kept between a card and the window's edge. */
const MARGIN = 8;

/**
 * Shows a card next to its trigger: on hover with a mouse (after a short delay), on focus, and on tap with a touch
 * screen (a tap elsewhere closes it). The card is built only while open, so its data loads on first use.
 */
export function HoverCard({ content, children, className }: { content: () => ReactNode; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const touch = useRef(false);
  const [anchor, setAnchor] = useState<DOMRect | null>(null);

  const open = () => ref.current && setAnchor(ref.current.getBoundingClientRect());
  const close = () => {
    window.clearTimeout(timer.current);
    setAnchor(null);
  };

  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    if (!anchor) return;
    const onScroll = () => close();
    const onDown = (e: globalThis.PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) close();
    };
    window.addEventListener("scroll", onScroll, true);
    document.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("scroll", onScroll, true);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [anchor]);

  return (
    <span
      ref={ref}
      className={className}
      onPointerEnter={(e: PointerEvent) => {
        if (e.pointerType !== "mouse") return;
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(open, 120);
      }}
      onPointerLeave={(e: PointerEvent) => e.pointerType === "mouse" && close()}
      onPointerDown={(e: PointerEvent) => {
        touch.current = e.pointerType !== "mouse";
      }}
      onClick={(e) => {
        if (!touch.current) return;
        // On a touch screen the first tap shows the card instead of following the row's link.
        e.preventDefault();
        e.stopPropagation();
        if (anchor) close();
        else open();
      }}
      onFocus={open}
      onBlur={close}
    >
      {children}
      {anchor && createPortal(<Placed anchor={anchor}>{content()}</Placed>, document.body)}
    </span>
  );
}

/**
 * Below the trigger when the card fits there, above when it fits there, else held inside the window. The card is measured,
 * and measured again when it grows (its data loads after it opens).
 */
function Placed({ anchor, children }: { anchor: DOMRect; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState<number | null>(null);
  const left = Math.max(MARGIN, Math.min(anchor.left + anchor.width / 2 - WIDTH / 2, window.innerWidth - WIDTH - MARGIN));

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const place = () => {
      const h = el.offsetHeight;
      const below = anchor.bottom + GAP;
      const above = anchor.top - GAP - h;
      if (below + h <= window.innerHeight - MARGIN) setTop(below);
      else if (above >= MARGIN) setTop(above);
      else setTop(Math.max(MARGIN, window.innerHeight - h - MARGIN));
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(el);
    return () => observer.disconnect();
  }, [anchor]);

  return (
    <div
      ref={ref}
      role="tooltip"
      className="pointer-events-none fixed z-50 overflow-hidden"
      style={{ left, width: WIDTH, top: top ?? 0, maxHeight: window.innerHeight - 2 * MARGIN, visibility: top === null ? "hidden" : undefined }}
    >
      {children}
    </div>
  );
}
