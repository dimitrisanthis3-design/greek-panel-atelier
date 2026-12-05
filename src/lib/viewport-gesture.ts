export interface ViewportPoint {
  x: number;
  y: number;
}

export interface ViewportTransform {
  scale: number;
  x: number;
  y: number;
}

export interface RectOrigin {
  left: number;
  top: number;
}

export const DEFAULT_VIEWPORT: ViewportTransform = { scale: 1, x: 0, y: 0 };

export function clampScale(scale: number, min = 0.5, max = 4): number {
  if (!Number.isFinite(scale)) return 1;
  return Math.min(max, Math.max(min, scale));
}

/** Zooms around a point in container-local coordinates without shifting that point. */
export function zoomAtPoint(
  current: ViewportTransform,
  targetScale: number,
  anchorX: number,
  anchorY: number,
  min = 0.5,
  max = 4,
): ViewportTransform {
  const nextScale = clampScale(targetScale, min, max);
  const k = nextScale / current.scale;
  return {
    scale: nextScale,
    x: anchorX - (anchorX - current.x) * k,
    y: anchorY - (anchorY - current.y) * k,
  };
}

/** Applies simultaneous two-finger pinch-to-zoom and pan in container coordinates. */
export function applyPinchPan(
  current: ViewportTransform,
  prev: [ViewportPoint, ViewportPoint],
  next: [ViewportPoint, ViewportPoint],
  rect: RectOrigin,
  min = 0.5,
  max = 4,
): ViewportTransform {
  const prevMidX = (prev[0].x + prev[1].x) / 2 - rect.left;
  const prevMidY = (prev[0].y + prev[1].y) / 2 - rect.top;
  const nextMidX = (next[0].x + next[1].x) / 2 - rect.left;
  const nextMidY = (next[0].y + next[1].y) / 2 - rect.top;

  const prevDist = Math.hypot(prev[1].x - prev[0].x, prev[1].y - prev[0].y);
  const nextDist = Math.hypot(next[1].x - next[0].x, next[1].y - next[0].y);

  const factor = prevDist > 1 ? nextDist / prevDist : 1;
  const zoomed = zoomAtPoint(current, current.scale * factor, prevMidX, prevMidY, min, max);

  return {
    scale: zoomed.scale,
    x: zoomed.x + (nextMidX - prevMidX),
    y: zoomed.y + (nextMidY - prevMidY),
  };
}

/** Applies smooth exponential wheel/trackpad-pinch zoom anchored at the pointer. */
export function applyWheelZoom(
  current: ViewportTransform,
  deltaY: number,
  deltaMode: number,
  clientX: number,
  clientY: number,
  rect: RectOrigin,
  min = 0.5,
  max = 4,
): ViewportTransform {
  const dy = deltaY * (deltaMode === 1 ? 16 : deltaMode === 2 ? 100 : 1);
  const nextScale = current.scale * Math.exp(-dy * 0.002);
  return zoomAtPoint(current, nextScale, clientX - rect.left, clientY - rect.top, min, max);
}