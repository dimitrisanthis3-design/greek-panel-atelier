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
  /** Allow 1-finger panning when zoomed in (useful for read-only sheets; keep false on drawing canvas). */
  allowOneFingerPanWhenZoomed?: boolean;
  /** Show compact zoom/reset controls bar. */
  showControls?: boolean;
}

export function PinchPanViewport({
  children,
  className,
  minScale = 0.5,
  maxScale = 4,
  onTwoFingerStart,
  allowOneFingerPanWhenZoomed = false,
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

  const isTransformed = Math.abs(vp.scale - 1) > 0.01 || Math.abs(vp.x) > 1 || Math.abs(vp.y) > 1;

  const reset = useCallback(() => {
    setVp(DEFAULT_VIEWPORT);
  }, []);

  const stepZoom = useCallback(
    (factor: number) => {
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      setVp((cur) => zoomAtPoint(cur, cur.scale * factor, rect.width / 2, rect.height / 2, minScale, maxScale));
    },
    [minScale, maxScale],
  );

  // Native non-passive wheel listener for trackpad pinch (ctrlKey) / Ctrl+wheel
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      setVp((cur) => applyWheelZoom(cur, e.deltaY, e.deltaMode, e.clientX, e.clientY, rect, minScale, maxScale));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [minScale, maxScale]);

  const handlePointerDownCapture = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "touch" && !allowOneFingerPanWhenZoomed) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointersRef.current.size === 2) {
      twoFingerActiveRef.current = true;
      onTwoFingerStartRef.current?.();
      e.stopPropagation();
    }
  };

  const handlePointerMoveCapture = (e: React.PointerEvent<HTMLDivElement>) => {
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
        setVp((cur) => applyPinchPan(cur, prevPair, [nextFirst, nextSecond], rect, minScale, maxScale));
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
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2 && twoFingerActiveRef.current) {
      if (pointersRef.current.size === 0) {
        twoFingerActiveRef.current = false;
      }
      e.stopPropagation();
    }
  };

  return (
    <div className={cn("relative", className)}>
      {showControls && (
        <div className="mb-2 flex flex-wrap items-center justify-end gap-1 print:hidden">
          <span className="mr-auto text-[11px] text-muted-foreground">
            2 δάχτυλα: μεγέθυνση & περιήγηση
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
            {isTransformed && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 gap-1 px-2 text-[11px]"
                onClick={reset}
              >
                <RotateCcw className="h-3 w-3" />
                Επαναφορά
              </Button>
            )}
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
        className="overflow-hidden print:overflow-visible"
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