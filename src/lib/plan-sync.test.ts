import { describe, expect, it } from "vitest";
import { computeCalibratedScale, mapPlanToYdeRooms } from "./plan-sync";

describe("computeCalibratedScale", () => {
  it("scales background so measured pixel segment matches real meters at 60 px/m", () => {
    // 120 px currently represents 4 m -> target is 240 px -> scale doubles from 1 to 2
    const next = computeCalibratedScale(1, { x: 0, y: 0 }, { x: 120, y: 0 }, 4, 60);
    expect(next).toBe(2);
  });

  it("returns null for zero/negative meters or degenerate points", () => {
    expect(computeCalibratedScale(1, { x: 10, y: 10 }, { x: 11, y: 10 }, 3)).toBeNull();
    expect(computeCalibratedScale(1, { x: 0, y: 0 }, { x: 100, y: 0 }, 0)).toBeNull();
  });
});

describe("mapPlanToYdeRooms", () => {
  it("counts sockets (double=2), switches, lights and fixed kW inside rooms", () => {
    const rooms = mapPlanToYdeRooms({
      rooms: [{ id: "r1", name: "Κουζίνα", x: 0, y: 0, wMeters: 4, hMeters: 3 }],
      symbols: [
        { id: "s1", kind: "socket", x: 50, y: 50, circuitId: "c2" },
        { id: "s2", kind: "socket_double", x: 80, y: 50, circuitId: "c2" },
        { id: "s3", kind: "light", x: 100, y: 80, circuitId: "c1" },
        { id: "s4", kind: "switch", x: 20, y: 20, circuitId: "c1" },
        { id: "s5", kind: "cooker", x: 120, y: 100, circuitId: "c3" },
        { id: "s6", kind: "heater", x: 150, y: 100, circuitId: "c4" },
      ],
    });
    expect(rooms).toHaveLength(1);
    expect(rooms[0]?.sockets).toBe(3);
    expect(rooms[0]?.lights).toBe(1);
    expect(rooms[0]?.switches).toBe(1);
    expect(rooms[0]?.fixedKw).toBe(10.5);
  });

  it("groups symbols placed on an imported background without drawn rooms", () => {
    const rooms = mapPlanToYdeRooms({
      rooms: [],
      symbols: [
        { id: "p1", kind: "panel", x: 20, y: 20, circuitId: "" },
        { id: "s1", kind: "socket", x: 100, y: 100, circuitId: "c2" },
        { id: "s2", kind: "ac", x: 200, y: 100, circuitId: "c5" },
      ],
    });
    expect(rooms).toHaveLength(1);
    expect(rooms[0]?.name).toBe("Εγκατάσταση (Κάτοψη)");
    expect(rooms[0]?.sockets).toBe(1);
    expect(rooms[0]?.fixedKw).toBe(1.2);
  });
});