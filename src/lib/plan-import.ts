// Κάτοψη 2D — εισαγωγή υποβάθρου στον καμβά SVG.
// Μετατρέπει εικόνες, PDF (1η σελίδα μέσω pdfjs-dist) και αρχεία CAD (.dxf) σε dataURL,
// ώστε το εισαγόμενο αρχείο να ορίζεται ως ορατό backgroundImage στην κάτοψη.
// Όλος ο βαρύς/βrowser-only κώδικας φορτώνεται δυναμικά, κρατώντας το SSR import graph καθαρό.

const IMAGE_EXT = /\.(jpe?g|png|webp|bmp|gif|svg|avif)$/i;
const PDF_EXT = /\.pdf$/i;
const DXF_EXT = /\.dxf$/i;

export type PlanImportResult =
  { ok: true; dataUrl: string; name: string } | { ok: false; error: string };

/** Έλεγχος αν το αρχείο μπορεί να εισαχθεί ως υπόβαθρο κάτοψης. */
export function isPlanImportFile(file: File): boolean {
  const name = file.name ?? "";
  return (
    IMAGE_EXT.test(name) ||
    PDF_EXT.test(name) ||
    DXF_EXT.test(name) ||
    file.type.startsWith("image/") ||
    file.type === "application/pdf"
  );
}

function readAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error("FileReader error"));
    reader.readAsDataURL(file);
  });
}

function readAsText(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error("FileReader error"));
    reader.readAsText(file);
  });
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/** 1η σελίδα PDF σε εικόνα υψηλής ανάλυσης (dataURL) μέσω pdfjs-dist. */
// Κρυστάλλινη ανάλυση: κλίμακα απόδοσης ≥ 2.5 και πλάτος ≥ 2400px, ώστε οι μαύρες
// γραμμές CAD να είναι πεντακάθαρες (ενισχύεται περαιτέρω με «Ενίσχυση Αντίθεσης»).
const PDF_MIN_SCALE = 2.5;
const PDF_MIN_WIDTH = 2400;

async function pdfToHighResDataUrl(file: File): Promise<string> {
  const pdfjs = await import("pdfjs-dist");
  const workerUrl = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

  const data = new Uint8Array(await file.arrayBuffer());
  const doc = await pdfjs.getDocument({ data }).promise;
  try {
    const page = await doc.getPage(1);
    const base = page.getViewport({ scale: 1 });
    const scale = Math.max(PDF_MIN_SCALE, PDF_MIN_WIDTH / base.width);
    const viewport = page.getViewport({ scale });

    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(viewport.height));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas 2d context μη διαθέσιμο");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport, canvas }).promise;
    return canvas.toDataURL("image/png");
  } finally {
    await doc.destroy();
  }
}

// ── DXF parser (LINE, LWPOLYLINE, CIRCLE, ARC) ──────────────────────────────
interface DxfPoint {
  x: number;
  y: number;
}

type DxfEntity =
  | { type: "line"; a: DxfPoint; b: DxfPoint }
  | { type: "polyline"; points: DxfPoint[]; closed: boolean }
  | { type: "circle"; c: DxfPoint; r: number }
  | { type: "arc"; c: DxfPoint; r: number; start: number; end: number };

const DXF_ENTITIES = new Set(["LINE", "LWPOLYLINE", "CIRCLE", "ARC"]);

function dxfNumber(value: string | undefined): number {
  const n = Number.parseFloat((value ?? "").trim().replace(",", "."));
  return Number.isFinite(n) ? n : 0;
}

function parseDxf(text: string): DxfEntity[] {
  const lines = text.split(/\r\n|\r|\n/);
  const entities: DxfEntity[] = [];
  let entityType: string | null = null;
  let groups: Record<string, string[]> = {};

  const pushGroup = (code: string, value: string) => {
    (groups[code] ??= []).push(value);
  };

  const flush = () => {
    if (!entityType) return;
    const g = groups;
    const first = (code: string) => g[code]?.[0];
    if (entityType === "LINE") {
      entities.push({
        type: "line",
        a: { x: dxfNumber(first("10")), y: dxfNumber(first("20")) },
        b: { x: dxfNumber(first("11")), y: dxfNumber(first("21")) },
      });
    } else if (entityType === "LWPOLYLINE") {
      const xs = g["10"] ?? [];
      const ys = g["20"] ?? [];
      const count = Math.min(xs.length, ys.length);
      const points: DxfPoint[] = [];
      for (let k = 0; k < count; k += 1) {
        points.push({ x: dxfNumber(xs[k]), y: dxfNumber(ys[k]) });
      }
      const flag = Math.trunc(dxfNumber(first("70")));
      entities.push({ type: "polyline", points, closed: (flag & 1) === 1 });
    } else if (entityType === "CIRCLE") {
      entities.push({
        type: "circle",
        c: { x: dxfNumber(first("10")), y: dxfNumber(first("20")) },
        r: Math.abs(dxfNumber(first("40"))),
      });
    } else if (entityType === "ARC") {
      entities.push({
        type: "arc",
        c: { x: dxfNumber(first("10")), y: dxfNumber(first("20")) },
        r: Math.abs(dxfNumber(first("40"))),
        start: dxfNumber(first("50")),
        end: dxfNumber(first("51")),
      });
    }
  };

  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = lines[i]!.trim();
    const value = lines[i + 1]!.trim();
    if (code === "0") {
      flush();
      groups = {};
      entityType = DXF_ENTITIES.has(value.toUpperCase()) ? value.toUpperCase() : null;
      continue;
    }
    if (entityType) pushGroup(code, value);
  }
  flush();

  return entities;
}

function entityToShape(entity: DxfEntity): { points: DxfPoint[]; closed: boolean } | null {
  if (entity.type === "line") {
    return { points: [entity.a, entity.b], closed: false };
  }
  if (entity.type === "polyline") {
    return entity.points.length >= 2 ? { points: entity.points, closed: entity.closed } : null;
  }
  if (entity.type === "circle") {
    const points: DxfPoint[] = [];
    const segments = 72;
    for (let k = 0; k < segments; k += 1) {
      const a = (k / segments) * Math.PI * 2;
      points.push({
        x: entity.c.x + entity.r * Math.cos(a),
        y: entity.c.y + entity.r * Math.sin(a),
      });
    }
    return { points, closed: true };
  }
  const start = entity.start;
  let end = entity.end;
  if (end <= start) end += 360;
  const span = end - start;
  const segments = Math.max(4, Math.ceil(span / 4));
  const points: DxfPoint[] = [];
  for (let k = 0; k <= segments; k += 1) {
    const deg = start + (span * k) / segments;
    const a = (deg * Math.PI) / 180;
    points.push({ x: entity.c.x + entity.r * Math.cos(a), y: entity.c.y + entity.r * Math.sin(a) });
  }
  return { points, closed: false };
}

/** Μετατροπή γεωμετρίας DXF σε καθαρό SVG data URL (λευκό φόντο, μαύρες γραμμές). */
export function dxfToSvgDataUrl(text: string): string {
  const shapes = parseDxf(text)
    .map(entityToShape)
    .filter((s): s is { points: DxfPoint[]; closed: boolean } => s !== null);

  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const shape of shapes) {
    for (const p of shape.points) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
  }
  if (!Number.isFinite(minX) || !Number.isFinite(minY)) {
    minX = 0;
    minY = 0;
    maxX = 100;
    maxY = 100;
  }

  const margin = 1;
  const width = maxX - minX + margin * 2;
  const height = maxY - minY + margin * 2;
  // DXF: άξονας Y προς τα πάνω → SVG: άξονας Y προς τα κάτω (καθρέφτισμα).
  const fx = (x: number) => (x - minX + margin).toFixed(2);
  const fy = (y: number) => (maxY - y + margin).toFixed(2);

  const pathData = shapes
    .map((shape) => {
      const d = shape.points
        .map((p, idx) => `${idx === 0 ? "M" : "L"}${fx(p.x)} ${fy(p.y)}`)
        .join(" ");
      return shape.closed ? `${d} Z` : d;
    })
    .join(" ");

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width.toFixed(2)} ${height.toFixed(2)}" ` +
    `width="${width.toFixed(0)}" height="${height.toFixed(0)}">` +
    `<rect x="0" y="0" width="100%" height="100%" fill="#ffffff"/>` +
    `<path d="${pathData}" fill="none" stroke="#0f172a" stroke-width="1" ` +
    `stroke-linecap="round" stroke-linejoin="round"/></svg>`;

  return `data:image/svg+xml;base64,${bytesToBase64(new TextEncoder().encode(svg))}`;
}

/**
 * Εισαγωγή αρχείου κάτοψης (εικόνα, PDF, DXF) ως dataURL υποβάθρου.
 * Επιστρέφει πάντα ορατό υπόβαθρο για τον καμβά SVG.
 */
export async function importPlanFile(file: File): Promise<PlanImportResult> {
  const name = file.name || "κάτοψη";
  try {
    if (PDF_EXT.test(name) || file.type === "application/pdf") {
      return { ok: true, dataUrl: await pdfToHighResDataUrl(file), name };
    }
    if (DXF_EXT.test(name)) {
      const text = await readAsText(file);
      return { ok: true, dataUrl: dxfToSvgDataUrl(text), name };
    }
    if (file.type.startsWith("image/") || IMAGE_EXT.test(name)) {
      return { ok: true, dataUrl: await readAsDataUrl(file), name };
    }
    return {
      ok: false,
      error: "Μη υποστηριζόμενη μορφή αρχείου. Επιτρέπονται εικόνες, PDF και DXF.",
    };
  } catch {
    return { ok: false, error: "Αποτυχία ανάγνωσης του αρχείου κάτοψης." };
  }
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Αποτυχία φόρτωσης εικόνας"));
    img.src = src;
  });
}

/**
 * Rasterize ενός dataURL υποβάθρου (π.χ. SVG από DXF ή WEBP/BMP) σε PNG base64,
 * ώστε να μπορεί να σταλεί στο Gemini για AI σάρωση.
 */
export async function planDataUrlToPngBase64(dataUrl: string, targetWidth = 1600): Promise<string> {
  const img = await loadImage(dataUrl);
  const w0 = img.naturalWidth || img.width || 1000;
  const h0 = img.naturalHeight || img.height || 1000;
  const scale = Math.min(3, Math.max(0.5, targetWidth / w0));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w0 * scale));
  canvas.height = Math.max(1, Math.round(h0 * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas 2d context μη διαθέσιμο");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/png").replace(/^data:image\/png;base64,/, "");
}
