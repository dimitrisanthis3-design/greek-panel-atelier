import { describe, expect, it } from "vitest";
import { defaultConfig } from "./panel";
import { buildKatagrafiFromConfig, normalizeKatagrafi, summarizeKatagrafi } from "./katagrafi";

describe("katagrafi", () => {
  it("auto-populates rooms, 2D floor plan symbols, and panel appliances", () => {
    const cfg = defaultConfig();
    const data = buildKatagrafiFromConfig(cfg);
    expect(data.rooms.map((r) => r.name)).toEqual(["Σαλόνι - Κουζίνα", "Υπνοδωμάτιο", "Λουτρό"]);

    const summary = summarizeKatagrafi(data);
    expect(summary.rowTotals.lights.qty).toBe(2);
    expect(summary.rowTotals.switches.qty).toBe(1);
    expect(summary.rowTotals.sockets.qty).toBe(2);
    expect(summary.rowTotals.cooker.qty).toBe(1);
    expect(summary.rowTotals.heater.qty).toBe(1);
    // Default panel has circuit c5 "Κλιματιστικό", so it supplements A/C = 1
    expect(summary.rowTotals.ac.qty).toBe(1);
    expect(summary.installedKw).toBeGreaterThan(0);
    expect(summary.absorbedKw).toBeLessThanOrEqual(summary.installedKw);
  });

  it("counts double sockets as 2 outlets and heavy sockets separately", () => {
    const cfg = defaultConfig();
    cfg.plan.symbols.push(
      { id: "d1", kind: "socket_double", x: 120, y: 120, circuitId: "c2" },
      { id: "h1", kind: "socket_heavy", x: 140, y: 140, circuitId: "c2" },
      { id: "sw2", kind: "switch_2way", x: 150, y: 150, circuitId: "c1" },
      { id: "swd", kind: "switch_double", x: 160, y: 160, circuitId: "c1" },
      { id: "pb", kind: "pushbutton", x: 170, y: 170, circuitId: "c1" },
    );
    const data = buildKatagrafiFromConfig(cfg);
    const summary = summarizeKatagrafi(data);
    expect(summary.rowTotals.sockets.qty).toBe(4);
    expect(summary.rowTotals.sockets_heavy.qty).toBe(1);
    expect(summary.rowTotals.switches_2way.qty).toBe(1);
    expect(summary.rowTotals.switches_double.qty).toBe(1);
    expect(summary.rowTotals.pushbuttons.qty).toBe(1);
  });

  it("normalizes untrusted katagrafi JSON safely", () => {
    const cfg = defaultConfig();
    const valid = buildKatagrafiFromConfig(cfg);
    const norm = normalizeKatagrafi(valid);
    expect(norm?.rooms).toHaveLength(3);
    expect(norm?.rows).toHaveLength(11);
    expect(normalizeKatagrafi({ rooms: [], rows: [] })).toBeUndefined();
  });
});
