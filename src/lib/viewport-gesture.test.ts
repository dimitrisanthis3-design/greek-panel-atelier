import { describe, expect, it } from "vitest";
import { applyPinchPan, applyWheelZoom, DEFAULT_VIEWPORT, zoomAtPoint } from "./viewport-gesture";

describe("viewport-gesture", () => {
  it("keeps the anchor point stationary when zooming", () => {
    const next = zoomAtPoint(DEFAULT_VIEWPORT, 2, 150, 100);
    expect(next.scale).toBe(2);
    expect(next.x).toBe(-150);
    expect(next.y).toBe(-100);
  });

  it("zooms and pans simultaneously on two-finger pinch", () => {
    const res = applyPinchPan(
      DEFAULT_VIEWPORT,
      [
        { x: 100, y: 100 },
        { x: 200, y: 100 },
      ],
      [
        { x: 70, y: 120 },
        { x: 270, y: 120 },
      ],
      { left: 0, top: 0 },
    );
    // Distance doubled (100 -> 200) => scale 2; midpoint moved from (150,100) to (170,120)
    expect(res.scale).toBeCloseTo(2, 5);
    expect(res.x).toBeCloseTo(-130, 5);
    expect(res.y).toBeCloseTo(-80, 5);
  });

  it("clamps zoom within min and max bounds", () => {
    const maxRes = zoomAtPoint(DEFAULT_VIEWPORT, 10, 0, 0, 0.5, 3);
    const minRes = zoomAtPoint(DEFAULT_VIEWPORT, 0.1, 0, 0, 0.5, 3);
    expect(maxRes.scale).toBe(3);
    expect(minRes.scale).toBe(0.5);
  });

  it("zooms smoothly on wheel events with deltaMode normalization", () => {
    const zoomedIn = applyWheelZoom(DEFAULT_VIEWPORT, -100, 0, 200, 100, { left: 0, top: 0 });
    expect(zoomedIn.scale).toBeGreaterThan(1);
    const zoomedOut = applyWheelZoom(DEFAULT_VIEWPORT, 100, 0, 200, 100, { left: 0, top: 0 });
    expect(zoomedOut.scale).toBeLessThan(1);
  });
});