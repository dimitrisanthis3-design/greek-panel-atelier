import { PLAN_PX_PER_METER, type PanelConfig } from "./panel";
import { round2 } from "./yde";

export type KatagrafiRowKey =
  | "lights"
  | "switches"
  | "switch_ip65"
  | "switches_2way"
  | "switches_double"
  | "pushbuttons"
  | "sockets"
  | "sockets_heavy"
  | "cooker"
  | "heater"
  | "ac"
  | "washer";

export interface KatagrafiRowSpec {
  key: KatagrafiRowKey;
  label: string;
  defaultUnitKw: number;
  defaultFactor: number;
  hasPower: boolean;
}

export const KATAGRAFI_ROW_SPECS: readonly KatagrafiRowSpec[] = [
  {
    key: "lights",
    label: "Φωτιστικά σημεία",
    defaultUnitKw: 0.1,
    defaultFactor: 0.8,
    hasPower: true,
  },
  {
    key: "switches",
    label: "Απλοί διακόπτες",
    defaultUnitKw: 0,
    defaultFactor: 1,
    hasPower: false,
  },
  {
    key: "switch_ip65",
    label: "Στεγανοί διακόπτες IP65 (*)",
    defaultUnitKw: 0,
    defaultFactor: 1,
    hasPower: false,
  },
  {
    key: "switches_2way",
    label: "Αλέ-ρετούρ",
    defaultUnitKw: 0,
    defaultFactor: 1,
    hasPower: false,
  },
  {
    key: "switches_double",
    label: "Κομμιτατέρ",
    defaultUnitKw: 0,
    defaultFactor: 1,
    hasPower: false,
  },
  {
    key: "pushbuttons",
    label: "Μπουτόν",
    defaultUnitKw: 0,
    defaultFactor: 1,
    hasPower: false,
  },
  {
    key: "sockets",
    label: "Ρευματοδότες σούκο (0,2 kW)",
    defaultUnitKw: 0.2,
    defaultFactor: 0.4,
    hasPower: true,
  },
  {
    key: "sockets_heavy",
    label: "Ρευματοδότες ενισχυμένοι",
    defaultUnitKw: 2.0,
    defaultFactor: 0.6,
    hasPower: true,
  },
  {
    key: "cooker",
    label: "Ηλεκτρική κουζίνα",
    defaultUnitKw: 6.5,
    defaultFactor: 0.7,
    hasPower: true,
  },
  {
    key: "heater",
    label: "Θερμοσίφωνας",
    defaultUnitKw: 4.0,
    defaultFactor: 1.0,
    hasPower: true,
  },
  {
    key: "ac",
    label: "Κλιματιστικά",
    defaultUnitKw: 2.0,
    defaultFactor: 0.8,
    hasPower: true,
  },
  {
    key: "washer",
    label: "Πλυντήριο",
    defaultUnitKw: 2.2,
    defaultFactor: 0.8,
    hasPower: true,
  },
];

export interface KatagrafiRoom {
  id: string;
  name: string;
}

export interface KatagrafiRowState {
  key: KatagrafiRowKey;
  /** Quantity per room id. */
  counts: Record<string, number>;
  unitKw: number;
  /** Simultaneity / demand factor (ΣΥΝΤΕΛΕΣΤΗΣ). */
  factor: number;
}

export interface KatagrafiData {
  rooms: KatagrafiRoom[];
  rows: KatagrafiRowState[];
}

export interface KatagrafiSummary {
  rowTotals: Record<KatagrafiRowKey, { qty: number; installedKw: number; absorbedKw: number }>;
  installedKw: number;
  absorbedKw: number;
}

function emptyCounts(rooms: KatagrafiRoom[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of rooms) out[r.id] = 0;
  return out;
}

function findPreferredRoomId(rooms: KatagrafiRoom[], keywords: string[]): string {
  const match = rooms.find((r) => {
    const lower = r.name.toLocaleLowerCase("el-GR");
    return keywords.some((k) => lower.includes(k));
  });
  return match?.id ?? rooms[0]?.id ?? "";
}

/** Build initial Katagrafi matrix automatically from the 2D Floor Plan and panel circuits. */
export function buildKatagrafiFromConfig(cfg: PanelConfig): KatagrafiData {
  const planRooms = cfg.plan.rooms;
  const rooms: KatagrafiRoom[] =
    planRooms.length > 0
      ? planRooms.map((r) => ({ id: r.id, name: r.name || "Χώρος" }))
      : cfg.yde.rooms.length > 0
        ? cfg.yde.rooms.map((r) => ({ id: r.id, name: r.name || "Χώρος" }))
        : [{ id: "rm-default", name: "Κύριος Χώρος" }];

  const countsByRow: Record<KatagrafiRowKey, Record<string, number>> = {
    lights: emptyCounts(rooms),
    switches: emptyCounts(rooms),
    switch_ip65: emptyCounts(rooms),
    switches_2way: emptyCounts(rooms),
    switches_double: emptyCounts(rooms),
    pushbuttons: emptyCounts(rooms),
    sockets: emptyCounts(rooms),
    sockets_heavy: emptyCounts(rooms),
    cooker: emptyCounts(rooms),
    heater: emptyCounts(rooms),
    ac: emptyCounts(rooms),
    washer: emptyCounts(rooms),
  };

  if (planRooms.length > 0) {
    const tol = 14;
    const findRoomForSymbol = (x: number, y: number): string => {
      const hit = planRooms.find(
        (rm) =>
          x >= rm.x - tol &&
          x <= rm.x + rm.wMeters * PLAN_PX_PER_METER + tol &&
          y >= rm.y - tol &&
          y <= rm.y + rm.hMeters * PLAN_PX_PER_METER + tol,
      );
      return hit?.id ?? rooms[0]!.id;
    };

    for (const sym of cfg.plan.symbols) {
      const rid = findRoomForSymbol(sym.x, sym.y);
      switch (sym.kind) {
        case "light":
        case "wall_light":
          countsByRow.lights[rid] = (countsByRow.lights[rid] ?? 0) + 1;
          break;
        case "switch":
          countsByRow.switches[rid] = (countsByRow.switches[rid] ?? 0) + 1;
          break;
        case "switch_ip65":
          countsByRow.switch_ip65[rid] = (countsByRow.switch_ip65[rid] ?? 0) + 1;
          break;
        case "switch_2way":
          countsByRow.switches_2way[rid] = (countsByRow.switches_2way[rid] ?? 0) + 1;
          break;
        case "switch_double":
          countsByRow.switches_double[rid] = (countsByRow.switches_double[rid] ?? 0) + 1;
          break;
        case "pushbutton":
          countsByRow.pushbuttons[rid] = (countsByRow.pushbuttons[rid] ?? 0) + 1;
          break;
        case "socket":
          countsByRow.sockets[rid] = (countsByRow.sockets[rid] ?? 0) + 1;
          break;
        case "socket_double":
          countsByRow.sockets[rid] = (countsByRow.sockets[rid] ?? 0) + 2;
          break;
        case "socket_heavy":
          countsByRow.sockets_heavy[rid] = (countsByRow.sockets_heavy[rid] ?? 0) + 1;
          break;
        case "cooker":
          countsByRow.cooker[rid] = (countsByRow.cooker[rid] ?? 0) + 1;
          break;
        case "heater":
          countsByRow.heater[rid] = (countsByRow.heater[rid] ?? 0) + 1;
          break;
        case "ac":
          countsByRow.ac[rid] = (countsByRow.ac[rid] ?? 0) + 1;
          break;
        default:
          break;
      }
    }
  } else if (cfg.yde.rooms.length > 0) {
    for (const r of cfg.yde.rooms) {
      countsByRow.lights[r.id] = r.lights;
      countsByRow.switches[r.id] = r.switches;
      countsByRow.sockets[r.id] = r.sockets;
      const fd = r.fixedDesc.toLocaleLowerCase("el-GR");
      if (fd.includes("κουζίν")) countsByRow.cooker[r.id] = 1;
      if (fd.includes("θερμοσίφ")) countsByRow.heater[r.id] = 1;
      if (fd.includes("κλιματιστ") || fd.includes("a/c")) countsByRow.ac[r.id] = 1;
    }
  }

  // Supplement appliances from panel circuits when not already placed on the floor plan.
  const sumRow = (key: KatagrafiRowKey) =>
    Object.values(countsByRow[key]).reduce((acc, n) => acc + n, 0);

  let circuitCooker = 0;
  let circuitHeater = 0;
  let circuitAc = 0;
  let circuitWasher = 0;
  for (const c of cfg.circuits) {
    const desc = c.description.toLocaleLowerCase("el-GR");
    if (desc.includes("κουζίν") || desc.includes("φούρν")) circuitCooker += 1;
    if (desc.includes("θερμοσίφ")) circuitHeater += 1;
    if (desc.includes("κλιματιστ") || desc.includes("a/c")) circuitAc += 1;
    if (desc.includes("πλυντήρ")) circuitWasher += 1;
  }

  if (sumRow("cooker") === 0 && circuitCooker > 0) {
    const rid = findPreferredRoomId(rooms, ["κουζίν", "σαλόν"]);
    if (rid) countsByRow.cooker[rid] = circuitCooker;
  }
  if (sumRow("heater") === 0 && circuitHeater > 0) {
    const rid = findPreferredRoomId(rooms, ["λουτρ", "wc", "μπάνι"]);
    if (rid) countsByRow.heater[rid] = circuitHeater;
  }
  if (sumRow("ac") === 0 && circuitAc > 0) {
    const rid = findPreferredRoomId(rooms, ["σαλόν", "υπνοδ"]);
    if (rid) countsByRow.ac[rid] = circuitAc;
  }
  if (sumRow("washer") === 0 && circuitWasher > 0) {
    const rid = findPreferredRoomId(rooms, ["λουτρ", "κουζίν", "wc"]);
    if (rid) countsByRow.washer[rid] = circuitWasher;
  }

  const rows: KatagrafiRowState[] = KATAGRAFI_ROW_SPECS.map((spec) => ({
    key: spec.key,
    counts: countsByRow[spec.key],
    unitKw: spec.defaultUnitKw,
    factor: spec.defaultFactor,
  }));

  return { rooms, rows };
}

/** Return active Katagrafi data: saved edits if present, otherwise auto-generated from config. */
export function resolveKatagrafiData(cfg: PanelConfig): KatagrafiData {
  return cfg.yde.katagrafi ?? buildKatagrafiFromConfig(cfg);
}

/** Compute row totals, installed kW, and absorbed kW for Katagrafi EHE. */
export function summarizeKatagrafi(data: KatagrafiData): KatagrafiSummary {
  const rowTotals = {} as KatagrafiSummary["rowTotals"];
  let installedKw = 0;
  let absorbedKw = 0;

  for (const row of data.rows) {
    const qty = data.rooms.reduce((sum, rm) => sum + Math.max(0, row.counts[rm.id] ?? 0), 0);
    const rowInst = round2(qty * row.unitKw);
    const rowAbs = round2(qty * row.unitKw * row.factor);
    rowTotals[row.key] = { qty, installedKw: rowInst, absorbedKw: rowAbs };
    installedKw += rowInst;
    absorbedKw += rowAbs;
  }

  return {
    rowTotals,
    installedKw: round2(installedKw),
    absorbedKw: round2(absorbedKw),
  };
}

/** Validate and normalize untrusted JSON into KatagrafiData (or undefined when missing). */
export function normalizeKatagrafi(raw: unknown): KatagrafiData | undefined {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  if (!Array.isArray(r["rooms"]) || !Array.isArray(r["rows"])) return undefined;

  const rooms: KatagrafiRoom[] = r["rooms"]
    .filter(
      (item): item is Record<string, unknown> =>
        typeof item === "object" && item !== null && !Array.isArray(item),
    )
    .slice(0, 20)
    .map((item, idx) => ({
      id:
        typeof item["id"] === "string" && item["id"].trim()
          ? item["id"].slice(0, 60)
          : `kr${idx + 1}`,
      name: typeof item["name"] === "string" ? item["name"].slice(0, 80) : `Χώρος ${idx + 1}`,
    }));

  if (rooms.length === 0) return undefined;

  const rawRowsByKey = new Map<string, Record<string, unknown>>();
  for (const item of r["rows"]) {
    if (typeof item === "object" && item !== null && !Array.isArray(item)) {
      const rec = item as Record<string, unknown>;
      if (typeof rec["key"] === "string") rawRowsByKey.set(rec["key"], rec);
    }
  }

  const rows: KatagrafiRowState[] = KATAGRAFI_ROW_SPECS.map((spec) => {
    const rawRow = rawRowsByKey.get(spec.key);
    const counts: Record<string, number> = {};
    const rawCounts =
      rawRow && typeof rawRow["counts"] === "object" && rawRow["counts"] !== null
        ? (rawRow["counts"] as Record<string, unknown>)
        : {};
    for (const rm of rooms) {
      const v = rawCounts[rm.id];
      counts[rm.id] =
        typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.min(999, Math.round(v))) : 0;
    }
    const rawUnitKw = rawRow?.["unitKw"];
    const unitKw =
      typeof rawUnitKw === "number" && Number.isFinite(rawUnitKw)
        ? Math.max(0, Math.min(100, round2(rawUnitKw)))
        : spec.defaultUnitKw;
    const rawFactor = rawRow?.["factor"];
    const factor =
      typeof rawFactor === "number" && Number.isFinite(rawFactor)
        ? Math.max(0, Math.min(1, round2(rawFactor)))
        : spec.defaultFactor;

    return { key: spec.key, counts, unitKw, factor };
  });

  return { rooms, rows };
}
