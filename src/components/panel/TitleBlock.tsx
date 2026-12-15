import type { PanelConfig } from "@/lib/panel";
import type { Installer } from "@/lib/yde";
import { GREY, INK, Txt } from "./symbols";

/**
 * Κοινό πινακάκι CAD (TitleBlock) — ένα και μοναδικό component που εμφανίζεται
 * πανομοιότυπο κάτω δεξιά τόσο στο Μονογραμμικό Διάγραμμα όσο και στην Κάτοψη 2D
 * (οθόνη και εκτύπωση).
 *
 * Είναι plain SVG με inline presentation attributes + Arial (χωρίς Tailwind classes
 * ή CSS variables), ώστε το εξαγόμενο .svg να ανοίγει standalone σε CAD/Illustrator.
 */

/** Πλάτος δεξιάς στήλης (ψηφιακή σφραγίδα & υπογραφή). */
const RIGHT_W = 150;
/** Ύψος λωρίδας τίτλου σχεδίου. */
const TITLE_H = 20;
/** Ελάχιστο ύψος ώστε τα 7 πεδία να έχουν αναγνώσιμες γραμμές. */
const MIN_HEIGHT = 98;

function clip(s: string, n: number): string {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

export interface TitleBlockProps {
  cfg: PanelConfig;
  installer: Installer;
  /** Αριστερή συντεταγμένη του πλαισίου. */
  x: number;
  /** Πάνω συντεταγμένη του πλαισίου. */
  y: number;
  width: number;
  height: number;
  /** Τίτλος σχεδίου (π.χ. «ΜΟΝΟΓΡΑΜΜΙΚΟ ΔΙΑΓΡΑΜΜΑ» ή «ΚΑΤΟΨΗ ΗΛΕΚΤΡΟΛΟΓΙΚΗΣ ΕΓΚΑΤΑΣΤΑΣΗΣ»). */
  drawingTitle: string;
  pageNumber: number;
  totalPages: number;
}

export function TitleBlock({
  cfg,
  installer,
  x,
  y,
  width,
  height,
  drawingTitle,
  pageNumber,
  totalPages,
}: TitleBlockProps) {
  const h = Math.max(MIN_HEIGHT, height);
  const rightX = x + width - RIGHT_W;
  const stampCx = rightX + RIGHT_W / 2;
  const hasStamp = Boolean(installer.stampImage);
  const hasSignature = Boolean(installer.signatureImage);
  const hasAnyMark = hasStamp || hasSignature;

  const installAddress = [cfg.yde.address, cfg.yde.city, cfg.yde.postalCode]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(", ");

  const rows: readonly (readonly [string, string])[] = [
    ["ΕΡΓΟ", cfg.project],
    ["ΠΙΝΑΚΑΣ", cfg.panelName],
    ["ΕΡΓΟΔΟΤΗΣ", cfg.yde.owner],
    ["ΔΙΕΥΘΥΝΣΗ", installAddress],
    ["ΑΡ. ΠΑΡΟΧΗΣ", cfg.yde.supplyNo],
    ["ΜΕΛΕΤΗΤΗΣ", installer.name || cfg.designer],
    ["ΗΜΕΡΟΜΗΝΙΑ", cfg.date],
  ];

  const rowsTop = y + TITLE_H;
  const rowsArea = h - TITLE_H;
  const rowH = rowsArea / rows.length;
  const markH = Math.max(20, rowsArea - 20);

  return (
    <g>
      <rect x={x} y={y} width={width} height={h} fill="#ffffff" stroke={INK} strokeWidth={1.2} />

      {/* Λωρίδα τίτλου σχεδίου */}
      <line x1={x} y1={rowsTop} x2={x + width} y2={rowsTop} stroke={INK} strokeWidth={0.8} />
      <Txt x={x + 6} y={y + TITLE_H / 2 + 4} size={9.5} weight="bold">
        {clip(drawingTitle, 44)}
      </Txt>
      <Txt x={x + width - 6} y={y + TITLE_H / 2 + 4} anchor="end" size={6.5} fill={GREY}>
        {`Φύλλο ${pageNumber}/${totalPages}`}
      </Txt>

      {/* Διαχωριστική γραμμή στηλών (αριστερά πεδία | δεξιά σφραγίδα) */}
      <line x1={rightX} y1={y} x2={rightX} y2={y + h} stroke={INK} strokeWidth={0.8} />

      {/* Οριζόντιες γραμμές πεδίων (αριστερή στήλη) */}
      {rows.map(([k], r) =>
        r > 0 ? (
          <line
            key={`l-${k}`}
            x1={x}
            y1={rowsTop + rowH * r}
            x2={rightX}
            y2={rowsTop + rowH * r}
            stroke={INK}
            strokeWidth={0.5}
          />
        ) : null,
      )}

      {/* Πεδία (ετικέτα + τιμή) */}
      {rows.map(([k, v], r) => (
        <g key={`r-${k}`}>
          <Txt x={x + 5} y={rowsTop + rowH * r + rowH / 2 + 3} size={5.5} fill={GREY} weight="bold">
            {k}
          </Txt>
          <Txt x={x + 74} y={rowsTop + rowH * r + rowH / 2 + 3} size={7.5}>
            {clip(v || "—", 34)}
          </Txt>
        </g>
      ))}

      {/* Δεξιά στήλη: ψηφιακή σφραγίδα & υπογραφή */}
      <Txt x={stampCx} y={rowsTop + 9} anchor="middle" size={7} weight="bold">
        ΣΦΡΑΓΙΔΑ – ΥΠΟΓΡΑΦΗ
      </Txt>
      {hasAnyMark ? (
        hasStamp && hasSignature ? (
          <>
            <image
              href={installer.stampImage}
              x={rightX + 4}
              y={rowsTop + 13}
              width={68}
              height={markH}
              preserveAspectRatio="xMidYMid meet"
            >
              <title>Ψηφιακή σφραγίδα εγκαταστάτη</title>
            </image>
            <image
              href={installer.signatureImage}
              x={rightX + 76}
              y={rowsTop + 13}
              width={68}
              height={markH}
              preserveAspectRatio="xMidYMid meet"
            >
              <title>Ψηφιακή υπογραφή εγκαταστάτη</title>
            </image>
          </>
        ) : (
          <image
            href={installer.stampImage || installer.signatureImage}
            x={rightX + 4}
            y={rowsTop + 13}
            width={140}
            height={markH}
            preserveAspectRatio="xMidYMid meet"
          >
            <title>Ψηφιακή σφραγίδα και υπογραφή εγκαταστάτη</title>
          </image>
        )
      ) : (
        <>
          <Txt x={stampCx} y={rowsTop + rowsArea / 2 - 2} anchor="middle" size={8} weight="bold">
            Σύμβολα κατά IEC 60617
          </Txt>
          <Txt x={stampCx} y={rowsTop + rowsArea / 2 + 8} anchor="middle" size={6.5} fill={GREY}>
            Κλίμακα NTS
          </Txt>
        </>
      )}
    </g>
  );
}
