// Pure helpers for floor-plan background calibration and syncing plan symbols to YDE forms.
import { PLAN_PX_PER_METER, type PlanData, type PlanSymbol, type PlanSymbolKind } from "./panel";
import type { Room } from "./yde";

const LIGHT_KINDS = new Set<PlanSymbolKind>(["light", "wall_light"]);
const SWITCH_KINDS = new Set<PlanSymbolKind>([
  "switch",
  "switch_ip65",
  "switch_double",
  "switch_2way",
  "pushbutton",
]);

const FIXED_APPLIANCES: Partial<Record<PlanSymbolKind, { label: string; kw: number }>> = {
  cooker: { label: "Ηλ. Κουζίνα", kw: 6.5 },
  heater: { label: "Θερμοσίφωνας", kw: 4.0 },
  ac: { label: "Κλιματιστικό (A/C)", kw: 1.2 },
};

/**
 * Given two points clicked on the background image and the real-world distance between them in
 * meters, return the new scale factor so the background matches `pxPerMeter` (60 px = 1 m).
 */
export function computeCalibratedScale(
  currentScale: number,
  p1: { x: number; y: number },
  p2: { x: number; y: number },
  realMeters: number,
  pxPerMeter = PLAN_PX_PER_METER,
): number | null {
  if (!Number.isFinite(currentScale) || currentScale <= 0) return null;
  if (!Number.isFinite(realMeters) || realMeters <= 0) return null;
  const measuredPx = Math.hypot(p2.x - p1.x, p2.y - p1.y);
  if (measuredPx < 4) return null;
  const targetPx = realMeters * pxPerMeter;
  const next = currentScale * (targetPx / measuredPx);
  return Math.min(4, Math.max(0.25, Number(next.toFixed(3))));
}

function summarizeSymbols(id: string, name: string, items: PlanSymbol[]): Room {
  const sockets = items.reduce((sum, s) => {
    if (s.kind === "socket_double") return sum + 2;
    if (s.kind === "socket" || s.kind === "socket_heavy") return sum + 1;
    return sum;
  }, 0);
  const fixedItems = items
    .map((s) => FIXED_APPLIANCES[s.kind])
    .filter((v): v is { label: string; kw: number } => Boolean(v));
  return {
    id,
    name,
    sockets,
    switches: items.filter((s) => SWITCH_KINDS.has(s.kind)).length,
    lights: items.filter((s) => LIGHT_KINDS.has(s.kind)).length,
    fixedDesc: fixedItems.map((f) => f.label).join(", "),
    fixedKw: Number(fixedItems.reduce((sum, f) => sum + f.kw, 0).toFixed(2)),
  };
}

/**
 * Convert the 2D floor plan (rooms + electrical symbols) into Katagrafi EHE rooms for YDE.
 * Symbols placed outside drawn rooms (e.g. directly on an imported background) are grouped into
 * an automatic "Εγκατάσταση (Κάτοψη)" row so nothing is lost.
 */
export function mapPlanToYdeRooms(plan: PlanData): Room[] {
  const assignedIds = new Set<string>();
  const mapped: Room[] = plan.rooms.map((rm) => {
    const wPx = rm.wMeters * PLAN_PX_PER_METER;
    const hPx = rm.hMeters * PLAN_PX_PER_METER;
    const inside = plan.symbols.filter((s) => {
      const ok = s.x >= rm.x && s.x <= rm.x + wPx && s.y >= rm.y && s.y <= rm.y + hPx;
      if (ok) assignedIds.add(s.id);
      return ok;
    });
    const area = (rm.wMeters * rm.hMeters).toFixed(1);
    return summarizeSymbols(
      rm.id,
      `${rm.name} (${rm.wMeters}x${rm.hMeters}μ = ${area}τ.μ.)`,
      inside,
    );
  });

  const unassigned = plan.symbols.filter((s) => !assignedIds.has(s.id) && s.kind !== "panel" && s.kind !== "earth");
  if (unassigned.length > 0) {
    mapped.push(summarizeSymbols("plan-unassigned", "Εγκατάσταση (Κάτοψη)", unassigned));
  }
  return mapped;
}