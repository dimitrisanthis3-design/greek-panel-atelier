import { normalizeRotation, type PlanData, type PlanSymbol } from "./panel";

export const MAX_PLAN_HISTORY = 100;

export interface PlanHistoryState {
  past: PlanData[];
  future: PlanData[];
  lastCoalesceKey?: string | undefined;
  lastCoalesceAt?: number | undefined;
}

export const EMPTY_PLAN_HISTORY: PlanHistoryState = {
  past: [],
  future: [],
};

export function plansEqual(a: PlanData, b: PlanData): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Record a plan edit onto the undo stack, optionally coalescing rapid edits with the same key. */
export function recordPlanHistory(
  history: PlanHistoryState,
  prevPlan: PlanData,
  nextPlan: PlanData,
  options?: {
    coalesceKey?: string | undefined;
    now?: number | undefined;
    coalesceWindowMs?: number | undefined;
  },
): PlanHistoryState {
  if (plansEqual(prevPlan, nextPlan)) return history;
  const key = options?.coalesceKey;
  const now = options?.now ?? Date.now();
  const windowMs = options?.coalesceWindowMs ?? 600;
  const shouldCoalesce =
    Boolean(key) &&
    history.lastCoalesceKey === key &&
    history.lastCoalesceAt !== undefined &&
    now - history.lastCoalesceAt <= windowMs &&
    history.past.length > 0;

  if (shouldCoalesce) {
    return {
      ...history,
      future: [],
      lastCoalesceKey: key,
      lastCoalesceAt: now,
    };
  }

  const past = [...history.past, prevPlan];
  if (past.length > MAX_PLAN_HISTORY) {
    past.shift();
  }
  return {
    past,
    future: [],
    lastCoalesceKey: key,
    lastCoalesceAt: key ? now : undefined,
  };
}

/** Pop the previous plan state from history and push the current state onto future. */
export function stepUndoPlan(
  history: PlanHistoryState,
  currentPlan: PlanData,
): { history: PlanHistoryState; plan: PlanData } | null {
  if (history.past.length === 0) return null;
  const prev = history.past[history.past.length - 1]!;
  return {
    plan: prev,
    history: {
      past: history.past.slice(0, -1),
      future: [currentPlan, ...history.future].slice(0, MAX_PLAN_HISTORY),
    },
  };
}

/** Pop the next plan state from future and push the current state onto past. */
export function stepRedoPlan(
  history: PlanHistoryState,
  currentPlan: PlanData,
): { history: PlanHistoryState; plan: PlanData } | null {
  if (history.future.length === 0) return null;
  const next = history.future[0]!;
  return {
    plan: next,
    history: {
      past: [...history.past, currentPlan].slice(-MAX_PLAN_HISTORY),
      future: history.future.slice(1),
    },
  };
}

/** Rotate one symbol by deltaDegrees (default +45°), normalized to [0, 315]. */
export function rotatePlanSymbol(
  symbols: PlanSymbol[],
  id: string,
  deltaDegrees = 45,
): PlanSymbol[] {
  return symbols.map((s) =>
    s.id === id ? { ...s, rotation: normalizeRotation((s.rotation ?? 0) + deltaDegrees) } : s,
  );
}
