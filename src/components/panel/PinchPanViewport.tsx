import { Minus, Plus, RotateCcw } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  applyPinchPan,
  applyWheelZoom,
  DEFAULT_VIEWPORT,
  type ViewportPoint,
  type ViewportTransform,
  zoomAtPoint,
} from "@/lib/viewport-gesture";

interface PinchPanViewportProps {
  children: React.ReactNode;
  className?: string;
  minScale?: number;
  maxScale?: number;
  /** Called when a 2-finger gesture begins so inner interactive tools can cancel 1-finger drag. */
  onTwoFingerStart?: () => void;
  /** Called when a mouse pan gesture begins (middle button / Space+drag / Pan tool). */
  onPanStart?: () => void;
  /** Allow 1-finger panning when zoomed in (useful for read-only sheets; keep false on drawing canvas). */
  allowOneFingerPanWhenZoomed?: boolean;
  /** Enable plain mouse-wheel zoom (anchored at the cursor), not only Ctrl/⌘+wheel. */
  wheelZoom?: boolean;
  /** Enable drag-to-pan with the middle mouse button. */
  middlePan?: boolean;
  /** Enable drag-to-pan while holding Space + left button. */
  spacePan?: boolean;
  /** Left-button drag pans freely (the «Pan / Χέρι» tool). */
  panMode?: boolean;
  /** Show compact zoom/reset controls bar. */
  showControls?: boolean;
}

export function PinchPanViewport({
  children,
  className,
  minScale = 0.5,
  maxScale = 4,
  onTwoFingerStart,
  onPanStart,
  allowOneFingerPanWhenZoomed = false,
  wheelZoom = false,
  middlePan = false,
  spacePan = false,
  panMode = false,
  showControls = true,
}: PinchPanViewportProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [vp, setVp] = useState<ViewportTransform>(DEFAULT_VIEWPORT);
  const vpRef = useRef<ViewportTransform>(DEFAULT_VIEWPORT);
  vpRef.current = vp;

  const pointersRef = useRef<Map<number, ViewportPoint>>(new Map());
  const twoFingerActiveRef = useRef(false);
  const onTwoFingerStartRef = useRef(onTwoFingerStart);
  onTwoFingerStartRef.current = onTwoFingerStart;
  const onPanStartRef = useRef(onPanStart);
  onPanStartRef.current = onPanStart;

  // Mouse pan state (middle button / Space+drag / Pan tool).
  const panPointerRef = useRef<{ id: number; x: number; y: number } | null>(null);
  const spaceHeldRef = useRef(false);
  const [spaceHeld, setSpaceHeld] = useState(false);

  const isTransformed = Math.abs(vp.scale - 1) > 0.01 || Math.abs(vp.x) > 1 || Math.abs(vp.y) > 1;

  const reset = useCallback(() => {
    setVp(DEFAULT_VIEWPORT);
  }, []);

  const stepZoom = useCallback(
    (factor: number) => {
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      setVp((cur) =>
        zoomAtPoint(cur, cur.scale * factor, rect.width / 2, rect.height / 2, minScale, maxScale),
      );
    },
    [minScale, maxScale],
  );

  // Native non-passive wheel listener: Ctrl/⌘+wheel (or plain wheel when wheelZoom) zooms at the cursor.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      const wantsZoom = e.ctrlKey || e.metaKey || wheelZoom;
      if (!wantsZoom) return;
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      setVp((cur) =>
        applyWheelZoom(cur, e.deltaY, e.deltaMode, e.clientX, e.clientY, rect, minScale, maxScale),
      );
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [minScale, maxScale, wheelZoom]);

  // Track the Space key so Space + left-drag pans without interfering with text fields.
  useEffect(() => {
    if (!spacePan) {
      spaceHeldRef.current = false;
      setSpaceHeld(false);
      return;
    }
    const isEditable = (target: EventTarget | null) => {
      const el = target as HTMLElement | null;
      const tag = el?.tagName ?? "";
      return (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        tag === "BUTTON" ||
        tag === "A" ||
        Boolean(el?.isContentEditable)
      );
    };
    const onDown = (e: KeyboardEvent) => {
      if (e.code !== "Space" || isEditable(e.target)) return;
      e.preventDefault();
      spaceHeldRef.current = true;
      setSpaceHeld(true);
    };
    const onUp = (e: KeyboardEvent) => {
      if (e.code !== "Space") return;
      spaceHeldRef.current = false;
      setSpaceHeld(false);
    };
    const onBlur = () => {
      spaceHeldRef.current = false;
      setSpaceHeld(false);
    };
    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [spacePan]);

  const handlePointerDownCapture = (e: React.PointerEvent<HTMLDivElement>) => {
    const isMouse = e.pointerType !== "touch";
    if (isMouse) {
      const wantPan =
        (panMode && e.button === 0) ||
        (middlePan && e.button === 1) ||
        (spacePan && spaceHeldRef.current && e.button === 0) ||
        (allowOneFingerPanWhenZoomed && e.button === 0 && vpRef.current.scale > 1.02);
      if (!wantPan) return;
      panPointerRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
      onPanStartRef.current?.();
      try {
        e.currentTarget.setPointerCapture?.(e.pointerId);
      } catch {
        /* ignore */
      }
      e.stopPropagation();
      e.preventDefault();
      return;
    }

    // Touch: keep tracking pointers for pinch-to-zoom / one-finger pan.
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointersRef.current.size === 2) {
      twoFingerActiveRef.current = true;
      onTwoFingerStartRef.current?.();
      e.stopPropagation();
    }
  };

  const handlePointerMoveCapture = (e: React.PointerEvent<HTMLDivElement>) => {
    const pan = panPointerRef.current;
    if (pan && pan.id === e.pointerId) {
      const dx = e.clientX - pan.x;
      const dy = e.clientY - pan.y;
      pan.x = e.clientX;
      pan.y = e.clientY;
      setVp((cur) => ({ ...cur, x: cur.x + dx, y: cur.y + dy }));
      e.stopPropagation();
      return;
    }

    const map = pointersRef.current;
    if (!map.has(e.pointerId)) return;
    const prevPt = map.get(e.pointerId);
    const nextPt = { x: e.clientX, y: e.clientY };

    if (map.size >= 2) {
      e.stopPropagation();
      const entries = Array.from(map.entries());
      const first = entries[0];
      const second = entries[1];
      if (first && second && containerRef.current) {
        const prevPair: [ViewportPoint, ViewportPoint] = [first[1], second[1]];
        map.set(e.pointerId, nextPt);
        const nextFirst = map.get(first[0]) ?? first[1];
        const nextSecond = map.get(second[0]) ?? second[1];
        const rect = containerRef.current.getBoundingClientRect();
        setVp((cur) =>
          applyPinchPan(cur, prevPair, [nextFirst, nextSecond], rect, minScale, maxScale),
        );
      } else {
        map.set(e.pointerId, nextPt);
      }
      return;
    }

    map.set(e.pointerId, nextPt);
    if (allowOneFingerPanWhenZoomed && vpRef.current.scale > 1.02 && prevPt) {
      const dx = nextPt.x - prevPt.x;
      const dy = nextPt.y - prevPt.y;
      setVp((cur) => ({ ...cur, x: cur.x + dx, y: cur.y + dy }));
    }
  };

  const handlePointerEndCapture = (e: React.PointerEvent<HTMLDivElement>) => {
    const pan = panPointerRef.current;
    if (pan && pan.id === e.pointerId) {
      panPointerRef.current = null;
      try {
        if (containerRef.current?.hasPointerCapture?.(e.pointerId)) {
          containerRef.current.releasePointerCapture(e.pointerId);
        }
      } catch {
        /* ignore */
      }
      e.stopPropagation();
      return;
    }

    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2 && twoFingerActiveRef.current) {
      if (pointersRef.current.size === 0) {
        twoFingerActiveRef.current = false;
      }
      e.stopPropagation();
    }
  };

  const panning = panMode || spaceHeld;

  return (
    <div className={cn("relative", className)}>
      {showControls && (
        <div className="mb-2 flex flex-wrap items-center justify-end gap-1 print:hidden">
          <span className="mr-auto text-[11px] text-muted-foreground">
            2 δάχτυλα / ροδέλα: μεγέθυνση & περιήγηση
          </span>
          <div className="flex items-center rounded-md border border-border bg-card p-0.5">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              aria-label="Σμίκρυνση προβολής"
              onClick={() => stepZoom(0.8)}
            >
              <Minus className="h-3.5 w-3.5" />
            </Button>
            <button
              type="button"
              onClick={reset}
              title="Επαναφορά προβολής 100%"
              className="h-7 min-w-12 rounded px-1.5 font-mono text-[11px] hover:bg-accent"
            >
              {Math.round(vp.scale * 100)}%
            </button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              aria-label="Μεγέθυνση προβολής"
              onClick={() => stepZoom(1.25)}
            >
              <Plus className="h-3.5 w-3.5" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 gap-1 px-2 text-[11px]"
              onClick={reset}
              disabled={!isTransformed}
              title="Επαναφορά Προβολής (100%)"
            >
              <RotateCcw className="h-3 w-3" />
              Επαναφορά Προβολής
            </Button>
          </div>
        </div>
      )}

      <div
        ref={containerRef}
        onPointerDownCapture={handlePointerDownCapture}
        onPointerMoveCapture={handlePointerMoveCapture}
        onPointerUpCapture={handlePointerEndCapture}
        onPointerCancelCapture={handlePointerEndCapture}
        style={{ touchAction: allowOneFingerPanWhenZoomed && vp.scale > 1.02 ? "none" : "pan-y" }}
        className={cn("overflow-hidden print:overflow-visible", panning && "cursor-grab")}
      >
        <div
          style={{
            transform: `translate(${vp.x}px, ${vp.y}px) scale(${vp.scale})`,
            transformOrigin: "0 0",
          }}
          className="will-change-transform print:!transform-none"
        >
          {children}
        </div>
      </div>
    </div>
  );
}
