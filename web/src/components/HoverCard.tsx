import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";

const WIDTH = 288;
const GAP = 6;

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

/** Below the trigger when there is room, above otherwise; always inside the viewport. */
function Placed({ anchor, children }: { anchor: DOMRect; children: ReactNode }) {
  const below = window.innerHeight - anchor.bottom > 280 || anchor.top < 280;
  const left = Math.max(8, Math.min(anchor.left + anchor.width / 2 - WIDTH / 2, window.innerWidth - WIDTH - 8));
  return (
    <div
      role="tooltip"
      className="pointer-events-none fixed z-50"
      style={{ left, width: WIDTH, ...(below ? { top: anchor.bottom + GAP } : { bottom: window.innerHeight - anchor.top + GAP }) }}
    >
      {children}
    </div>
  );
}
