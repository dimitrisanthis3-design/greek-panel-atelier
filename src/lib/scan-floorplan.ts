// Floorplan (ΕΗΕ / ΥΔΕ) AI scan: recognizes rooms and counts IEC 60617 / Greek ΥΔΕ
// electrical symbols per room from a PDF, JPG or PNG file using the user's Gemini API key.
import { KATAGRAFI_ROW_SPECS, type KatagrafiData, type KatagrafiRowKey } from "./katagrafi";
import { createClientOnlyFn } from "@tanstack/react-start";
import type { GeminiResult } from "./scan.client";
import { loadGeminiKey } from "./storage";

export const FLOORPLAN_LOAD_KEYS = [
  "lights",
  "switches",
  "switches_2way",
  "switches_double",
  "pushbuttons",
  "sockets",
  "sockets_waterproof",
  "sockets_heavy",
  "sockets_3phase",
  "cooker",
  "heater",
  "ac",
  "washer",
] as const;

export type FloorplanLoadKey = (typeof FLOORPLAN_LOAD_KEYS)[number];

export const FLOORPLAN_LOAD_LABELS: Record<FloorplanLoadKey, string> = {
  lights: "Φωτιστικά σημεία",
  switches: "Απλοί διακόπτες",
  switches_2way: "Διακόπτες αλέ-ρετούρ",
  switches_double: "Διακόπτες κομμιτατέρ",
  pushbuttons: "Μπουτόν",
  sockets: "Ρευματοδότες απλοί / σούκο",
  sockets_waterproof: "Ρευματοδότες στεγανοί",
  sockets_heavy: "Ρευματοδότες ενισχυμένοι",
  sockets_3phase: "Ρευματοδότες τριφασικοί",
  cooker: "Ηλεκτρική κουζίνα",
  heater: "Θερμοσίφωνας",
  ac: "Κλιματιστικά",
  washer: "Πλυντήρια",
};

export type FloorplanLoadCounts = Record<FloorplanLoadKey, number>;

export interface FloorplanRoom {
  name: string;
  counts: FloorplanLoadCounts;
}

export interface FloorplanScanResult {
  rooms: FloorplanRoom[];
  totals: FloorplanLoadCounts;
  notes: string;
}

export type FloorplanMimeType = "application/pdf" | "image/jpeg" | "image/png";

export type FloorplanInput =
  | File
  | {
      mimeType: FloorplanMimeType | "image/jpg";
      base64: string;
    };

export interface ScanFloorplanOptions {
  /** Overrides the user's saved Gemini key from localStorage when provided. */
  apiKey?: string;
}

export type FloorplanScanResponse = GeminiResult<FloorplanScanResult>;

const MAX_FLOORPLAN_BYTES = 15 * 1024 * 1024;
const MAX_FLOORPLAN_BASE64_CHARS = 20_500_000;

const FLOORPLAN_COUNT_SCHEMA = Object.fromEntries(
  FLOORPLAN_LOAD_KEYS.map((key) => [key, { type: "INTEGER" }]),
);

/** Response schema in the Gemini OpenAPI subset format. */
export const FLOORPLAN_GEMINI_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    rooms: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          name: { type: "STRING" },
          counts: {
            type: "OBJECT",
            properties: FLOORPLAN_COUNT_SCHEMA,
            required: [...FLOORPLAN_LOAD_KEYS],
          },
        },
        required: ["name", "counts"],
      },
    },
    notes: { type: "STRING" },
  },
  required: ["rooms", "notes"],
} as const;

export const FLOORPLAN_SCAN_PROMPT = `Είσαι έμπειρος Έλληνας ηλεκτρολόγος μηχανικός / εγκαταστάτης που συντάσσει Καταγραφή Στοιχείων ΕΗΕ για ΥΔΕ (Υπεύθυνη Δήλωση Εγκαταστάτη).
Το αρχείο είναι ηλεκτρολογική κάτοψη ΕΗΕ (PDF ή εικόνα JPG/PNG) με σύμβολα κατά IEC 60617 και τα ελληνικά πρότυπα ΥΔΕ.

Αναγνώρισε όλα τα διακριτά δωμάτια / χώρους της κάτοψης (π.χ. Σαλόνι, Καθιστικό, Κουζίνα, Υ/Δ 1, Υ/Δ 2, Λουτρό, WC, Χωλ, Διάδρομος, Αποθήκη, Μπαλκόνι, Βεράντα). Αν υπάρχουν σύμβολα σε μη κατονομασμένο διάδρομο ή εξώστη, δώσε περιγραφικό όνομα χώρου (π.χ. «Διάδρομος», «Μπαλκόνι»).
ΠΟΛΥ ΣΗΜΑΝΤΙΚΟ: Μην μετράς σύμβολα που βρίσκονται μόνο μέσα στο υπόμνημα (legend / πινακίδα συμβόλων) ή στον πίνακα τίτλου του σχεδίου. Μέτρα μόνο τα σύμβολα που είναι τοποθετημένα πάνω στην αρχιτεκτονική κάτοψη κάθε χώρου.

Για κάθε δωμάτιο μέτρησε με ακρίβεια τις ποσότητες σε κάθε κατηγορία φορτίου (βάλε 0 αν δεν υπάρχει):
- lights: Φωτιστικά σημεία (οροφής, κύκλος με X, απλίκες τοίχου, σποτ, φωτιστικά φθορισμού/LED). Μην μετράς γραμμές όδευσης/καλωδίωσης.
- switches: Απλοί μονοπολικοί διακόπτες (κύκλος με μία λοξή γραμμή και ένα άγκιστρο).
- switches_2way: Διακόπτες αλέ-ρετούρ (εναλλαγής, κύκλος με δύο αντίθετες λοξές γραμμές/άγκιστρα ή ένδειξη Α/Ρ).
- switches_double: Διακόπτες κομμιτατέρ / διπλοί (κύκλος με δύο λοξές γραμμές από το ίδιο σημείο, σχήμα V, ή ένδειξη ΚΟΜ / διπλός).
- pushbuttons: Μπουτόν (κύκλος με τελεία στο κέντρο, μπουτόν κλιμακοστασίου ή κουδουνιού).
- sockets: Ρευματοδότες απλοί / σούκο (ημικύκλιο με γραμμή γείωσης). Για διπλό ή τριπλό σούκο μέτρησε τον αριθμό θέσεων (2 ή 3), εκτός αν είναι στεγανός, ενισχυμένος ή τριφασικός.
- sockets_waterproof: Στεγανοί ρευματοδότες (γεμάτο/μαύρο ημικύκλιο, διπλό περίγραμμα καλύμματος ή ένδειξη ΣΤ / IP44 / IP54 / IP65 / WP, συχνά σε μπαλκόνια ή λουτρά).
- sockets_heavy: Ενισχυμένοι ρευματοδότες (με ένδειξη ΕΝ, 20A, 25A ή ειδική μονοφασική γραμμή ισχύος).
- sockets_3phase: Τριφασικοί ρευματοδότες (σύμβολο με τρεις γραμμές/πόλους ή ένδειξη 3Φ, 3P, 3x16A, 3x32A, 400V).
- cooker: Ηλεκτρική κουζίνα / εστία-φούρνος (σύμβολο με εστίες ή παροχή κουζίνας / ένδειξη Κ, ΚΟΥΖ, Η/Κ).
- heater: Θερμοσίφωνας / μπόιλερ (σύμβολο αντίστασης ή ένδειξη Θ, Θ/Σ, TH).
- ac: Κλιματιστικά (σύμβολο A/C, κλιματιστική μονάδα, ένδειξη A/C, ΚΛ, ΚΛΙΜ).
- washer: Πλυντήρια (πλυντήριο ρούχων ή πιάτων, σύμβολο τυμπάνου ή ένδειξη ΠΛ, Π/Ρ, Π/Π, WM, DW).

Επέστρεψε καθαρό JSON σύμφωνα με το response schema. Στο notes γράψε σύντομα στα ελληνικά τυχόν δυσανάγνωστα σύμβολα, αμφιβολίες ή παρατηρήσεις ελέγχου.`;

/** Return a zero-initialized count object covering every floorplan load category. */
export function emptyFloorplanCounts(): FloorplanLoadCounts {
  const counts = {} as FloorplanLoadCounts;
  for (const key of FLOORPLAN_LOAD_KEYS) counts[key] = 0;
  return counts;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toNonNegativeInt(value: unknown): number {
  const n =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim()
        ? Number(value.trim().replace(",", "."))
        : Number.NaN;
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(999, Math.round(n));
}

/**
 * Parse and sanitize untrusted model JSON into a normalized FloorplanScanResult.
 * Totals are recomputed deterministically from the room counts.
 */
export function parseFloorplanScanResult(raw: unknown): FloorplanScanResult | null {
  if (!isRecord(raw) || !Array.isArray(raw["rooms"])) return null;

  const totals = emptyFloorplanCounts();
  const rooms: FloorplanRoom[] = [];

  for (const entry of raw["rooms"]) {
    if (!isRecord(entry)) continue;
    const rawName = typeof entry["name"] === "string" ? entry["name"].trim() : "";
    const name = rawName || `Χώρος ${rooms.length + 1}`;
    const rawCounts = isRecord(entry["counts"]) ? entry["counts"] : entry;
    const counts = emptyFloorplanCounts();

    for (const key of FLOORPLAN_LOAD_KEYS) {
      const value = toNonNegativeInt(rawCounts[key]);
      counts[key] = value;
      totals[key] += value;
    }

    rooms.push({ name, counts });
  }

  const notes = typeof raw["notes"] === "string" ? raw["notes"].trim() : "";
  return { rooms, totals, notes };
}

/** Convert a floorplan scan result into the ΥΔΕ Katagrafi matrix structure. */
export function floorplanToKatagrafi(result: FloorplanScanResult): KatagrafiData {
  const sourceRooms =
    result.rooms.length > 0
      ? result.rooms
      : [{ name: "Κύριος Χώρος", counts: emptyFloorplanCounts() }];

  const rooms = sourceRooms.map((room, index) => ({
    id: `kr${index + 1}`,
    name: room.name,
  }));

  const countForKey = (room: FloorplanRoom, key: KatagrafiRowKey): number => {
    switch (key) {
      case "sockets":
        return room.counts.sockets + room.counts.sockets_waterproof;
      case "sockets_heavy":
        return room.counts.sockets_heavy + room.counts.sockets_3phase;
      default:
        return room.counts[key];
    }
  };

  const rows = KATAGRAFI_ROW_SPECS.map((spec) => {
    const counts: Record<string, number> = {};
    sourceRooms.forEach((room, index) => {
      counts[rooms[index]!.id] = countForKey(room, spec.key);
    });
    return {
      key: spec.key,
      counts,
      unitKw: spec.defaultUnitKw,
      factor: spec.defaultFactor,
    };
  });

  return { rooms, rows };
}

function normalizeMimeType(mime: unknown, fileName = ""): FloorplanMimeType | null {
  const normalized = typeof mime === "string" ? mime.toLowerCase().trim() : "";
  if (normalized === "application/pdf") return "application/pdf";
  if (normalized === "image/jpeg" || normalized === "image/jpg") return "image/jpeg";
  if (normalized === "image/png") return "image/png";

  const lowerName = fileName.toLowerCase().trim();
  if (lowerName.endsWith(".pdf")) return "application/pdf";
  if (lowerName.endsWith(".jpg") || lowerName.endsWith(".jpeg")) return "image/jpeg";
  if (lowerName.endsWith(".png")) return "image/png";
  return null;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunks: string[] = [];
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    chunks.push(String.fromCharCode(...bytes.subarray(offset, offset + 0x8000)));
  }
  return btoa(chunks.join(""));
}

async function readBlobBytes(blob: Blob): Promise<ArrayBuffer> {
  if (typeof blob.arrayBuffer === "function") {
    return blob.arrayBuffer();
  }
  if (typeof FileReader !== "undefined") {
    return new Promise<ArrayBuffer>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (reader.result instanceof ArrayBuffer) resolve(reader.result);
        else reject(new Error("Δεν ήταν δυνατή η ανάγνωση του αρχείου."));
      };
      reader.onerror = () => reject(reader.error ?? new Error("FileReader error"));
      reader.readAsArrayBuffer(blob);
    });
  }
  return new Response(blob).arrayBuffer();
}

function isFileInput(input: FloorplanInput): input is File {
  return (
    (typeof Blob !== "undefined" && input instanceof Blob) ||
    (typeof input === "object" && input !== null && !("mimeType" in input) && "size" in input)
  );
}

async function resolveFloorplanPayload(
  input: FloorplanInput,
): Promise<
  { ok: true; mimeType: FloorplanMimeType; base64: string } | { ok: false; error: string }
> {
  if (isFileInput(input)) {
    const mimeType = normalizeMimeType(input.type, input.name ?? "");
    if (!mimeType) {
      return {
        ok: false,
        error: "Μη υποστηριζόμενος τύπος αρχείου. Επιλέξτε PDF, JPG ή PNG κάτοψη ΕΗΕ.",
      };
    }
    if (input.size <= 0) {
      return { ok: false, error: "Το επιλεγμένο αρχείο είναι κενό." };
    }
    if (input.size > MAX_FLOORPLAN_BYTES) {
      return {
        ok: false,
        error: "Το αρχείο κάτοψης πρέπει να είναι μικρότερο από 15 MB για αποστολή στο Gemini.",
      };
    }
    const base64 = arrayBufferToBase64(await readBlobBytes(input));
    return { ok: true, mimeType, base64 };
  }

  const mimeType = normalizeMimeType(input.mimeType);
  if (!mimeType) {
    return {
      ok: false,
      error: "Μη υποστηριζόμενος τύπος αρχείου. Επιλέξτε PDF, JPG ή PNG κάτοψη ΕΗΕ.",
    };
  }
  const base64 = input.base64.replace(/^data:[^;]+;base64,/i, "").trim();
  if (!base64) {
    return { ok: false, error: "Το περιεχόμενο του αρχείου είναι κενό." };
  }
  if (base64.length > MAX_FLOORPLAN_BASE64_CHARS) {
    return {
      ok: false,
      error: "Το αρχείο κάτοψης πρέπει να είναι μικρότερο από 15 MB για αποστολή στο Gemini.",
    };
  }
  return { ok: true, mimeType, base64 };
}

/** Low-level Gemini floorplan scan call matching scanWithGemini(apiKey, mimeType, base64). */
export const scanFloorplanWithGemini = createClientOnlyFn(async (
  apiKey: string,
  mimeType: FloorplanMimeType,
  base64: string,
): Promise<FloorplanScanResponse> => {
  const { requestGeminiJson } = await import("./scan.client");
  return requestGeminiJson({
    apiKey,
    parts: [{ inlineData: { mimeType, data: base64 } }, { text: FLOORPLAN_SCAN_PROMPT }],
    responseSchema: FLOORPLAN_GEMINI_RESPONSE_SCHEMA,
    parse: parseFloorplanScanResult,
    emptyResultError:
      "Δεν αναγνωρίστηκαν χώροι ή ηλεκτρολογικά σύμβολα στην κάτοψη. Δοκιμάστε πιο καθαρή λήψη ή PDF.",
  });
});

/**
 * Analyze an EHE electrical floorplan (PDF, JPG, or PNG) using the user's stored Gemini API key
 * (or an explicit `options.apiKey`) and return clean JSON with room-by-room symbol counts.
 */
export async function scanFloorplan(
  input: FloorplanInput,
  options?: ScanFloorplanOptions,
): Promise<FloorplanScanResponse> {
  const apiKey = (options?.apiKey ?? loadGeminiKey()).trim();
  if (!apiKey) {
    return {
      ok: false,
      error:
        "Δεν βρέθηκε αποθηκευμένο Gemini API key. Εισάγετε το κλειδί σας στις ρυθμίσεις σάρωσης.",
    };
  }

  const payload = await resolveFloorplanPayload(input);
  if (!payload.ok) return payload;

  return scanFloorplanWithGemini(apiKey, payload.mimeType, payload.base64);
}
