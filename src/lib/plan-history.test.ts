import { describe, expect, it } from "vitest";
import { defaultPlan, type PlanData } from "./panel";
import {
  EMPTY_PLAN_HISTORY,
  recordPlanHistory,
  rotatePlanSymbol,
  stepRedoPlan,
  stepUndoPlan,
} from "./plan-history";

describe("plan-history", () => {
  it("records edits and supports full undo and redo", () => {
    const p0 = defaultPlan();
    const p1: PlanData = {
      ...p0,
      symbols: [
        ...p0.symbols,
        { id: "new1", kind: "socket_double", x: 100, y: 100, circuitId: "c2", rotation: 0 },
      ],
    };
    const p2: PlanData = {
      ...p1,
      symbols: rotatePlanSymbol(p1.symbols, "new1", 45),
    };

    let history = EMPTY_PLAN_HISTORY;
    history = recordPlanHistory(history, p0, p1);
    history = recordPlanHistory(history, p1, p2);
    expect(history.past).toHaveLength(2);
    expect(history.future).toHaveLength(0);

    const u1 = stepUndoPlan(history, p2);
    expect(u1).not.toBeNull();
    expect(u1!.plan).toEqual(p1);
    expect(u1!.history.past).toHaveLength(1);
    expect(u1!.history.future).toHaveLength(1);

    const u2 = stepUndoPlan(u1!.history, u1!.plan);
    expect(u2).not.toBeNull();
    expect(u2!.plan).toEqual(p0);
    expect(u2!.history.past).toHaveLength(0);
    expect(u2!.history.future).toHaveLength(2);

    const r1 = stepRedoPlan(u2!.history, u2!.plan);
    expect(r1).not.toBeNull();
    expect(r1!.plan).toEqual(p1);

    const r2 = stepRedoPlan(r1!.history, r1!.plan);
    expect(r2).not.toBeNull();
    expect(r2!.plan).toEqual(p2);
  });

  it("clears redo stack when a new edit happens after undo", () => {
    const p0 = defaultPlan();
    const p1: PlanData = {
      ...p0,
      rooms: [...p0.rooms, { id: "r2", name: "Χολ", x: 10, y: 10, wMeters: 2, hMeters: 2 }],
    };
    const p2: PlanData = { ...p0, rooms: [] };

    const h1 = recordPlanHistory(EMPTY_PLAN_HISTORY, p0, p1);
    const u1 = stepUndoPlan(h1, p1)!;
    expect(u1.history.future).toHaveLength(1);

    const h2 = recordPlanHistory(u1.history, u1.plan, p2);
    expect(h2.future).toHaveLength(0);
    expect(h2.past).toEqual([p0]);
  });

  it("coalesces rapid edits with the same key into one undo step", () => {
    const p0 = defaultPlan();
    const p1: PlanData = {
      ...p0,
      rooms: p0.rooms.map((r, i) => (i === 0 ? { ...r, name: "Σ" } : r)),
    };
    const p2: PlanData = {
      ...p0,
      rooms: p0.rooms.map((r, i) => (i === 0 ? { ...r, name: "Σα" } : r)),
    };

    let h = recordPlanHistory(EMPTY_PLAN_HISTORY, p0, p1, {
      coalesceKey: "room:rm1:name",
      now: 1000,
    });
    h = recordPlanHistory(h, p1, p2, { coalesceKey: "room:rm1:name", now: 1200 });
    expect(h.past).toEqual([p0]);
  });

  it("rotates symbols in 45-degree increments and wraps around 360", () => {
    const p0 = defaultPlan();
    const targetId = p0.symbols[0]!.id;
    let symbols = p0.symbols.map((s) => (s.id === targetId ? { ...s, rotation: 315 } : s));
    symbols = rotatePlanSymbol(symbols, targetId, 45);
    expect(symbols.find((s) => s.id === targetId)?.rotation).toBe(0);

    symbols = rotatePlanSymbol(symbols, targetId, -45);
    expect(symbols.find((s) => s.id === targetId)?.rotation).toBe(315);
  });
});
