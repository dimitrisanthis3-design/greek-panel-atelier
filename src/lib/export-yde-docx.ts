import {
  AlignmentType,
  BorderStyle,
  Document,
  ImageRun,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";
import { fileSlug } from "./csv";
import { KATAGRAFI_ROW_SPECS, resolveKatagrafiData, summarizeKatagrafi } from "./katagrafi";
import type { PanelConfig } from "./panel";
import { buildProtocolDoc, type ProtocolDoc } from "./protocol";
import {
  CHECK_KIND_LABELS,
  CHECK_RESULT_LABELS,
  INSTALLATION_USE_CATEGORIES,
  NETWORK_LABELS,
  RECHECK_YEARS,
  grNum,
  installationUseInfo,
  nextCheckDate,
  protocolPasses,
  type CheckResult,
  type Installer,
} from "./yde";
import { conductLabelSafe, supplyDisplayLabel } from "./yde-helpers";

const FONT = "Arial";
const BORDER_COLOR = "000000";
const HEADER_FILL = "EFEFEF";
const A4_WIDTH = 11906;
const A4_HEIGHT = 16838;
const PAGE_MARGIN = 680; // ~12 mm

const THIN_BORDER = { style: BorderStyle.SINGLE, size: 4, color: BORDER_COLOR } as const;
const TABLE_BORDERS = {
  top: THIN_BORDER,
  bottom: THIN_BORDER,
  left: THIN_BORDER,
  right: THIN_BORDER,
  insideHorizontal: THIN_BORDER,
  insideVertical: THIN_BORDER,
};

const PAGE_PROPERTIES = {
  page: {
    size: { width: A4_WIDTH, height: A4_HEIGHT },
    margin: { top: PAGE_MARGIN, right: PAGE_MARGIN, bottom: PAGE_MARGIN, left: PAGE_MARGIN },
  },
};

function p(
  text: string,
  opts?: {
    bold?: boolean;
    size?: number;
    align?: (typeof AlignmentType)[keyof typeof AlignmentType];
    spaceAfter?: number;
    spaceBefore?: number;
  },
): Paragraph {
  return new Paragraph({
    alignment: opts?.align ?? AlignmentType.LEFT,
    spacing: { after: opts?.spaceAfter ?? 40, before: opts?.spaceBefore ?? 0 },
    children: [
      new TextRun({
        text,
        bold: opts?.bold ?? false,
        font: FONT,
        size: opts?.size ?? 17, // half-points: 17 = 8.5pt
      }),
    ],
  });
}

function kvParagraph(label: string, value: string, size = 16): Paragraph {
  return new Paragraph({
    spacing: { after: 30, before: 0 },
    children: [
      new TextRun({ text: `${label}: `, bold: true, font: FONT, size }),
      new TextRun({ text: value || "—", font: FONT, size }),
    ],
  });
}

function cell(
  children: Paragraph | Paragraph[],
  opts?: {
    colSpan?: number;
    rowSpan?: number;
    widthPct?: number;
    fill?: string;
  },
): TableCell {
  const list = Array.isArray(children) ? children : [children];
  return new TableCell({
    children: list,
    ...(opts?.colSpan ? { columnSpan: opts.colSpan } : {}),
    ...(opts?.rowSpan ? { rowSpan: opts.rowSpan } : {}),
    ...(opts?.widthPct ? { width: { size: opts.widthPct, type: WidthType.PERCENTAGE } } : {}),
    ...(opts?.fill ? { shading: { type: ShadingType.CLEAR, color: "auto", fill: opts.fill } } : {}),
    margins: { top: 45, bottom: 45, left: 75, right: 75 },
  });
}

function headerCell(text: string, opts?: { colSpan?: number; widthPct?: number }): TableCell {
  return cell(p(text, { bold: true, size: 16, align: AlignmentType.CENTER, spaceAfter: 0 }), {
    ...(opts ?? {}),
    fill: HEADER_FILL,
  });
}

function fullTable(rows: TableRow[]): Table {
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: TABLE_BORDERS,
    rows,
  });
}

function decodeDataUrl(dataUrl: string): { type: "png" | "jpg"; data: Uint8Array } | null {
  const m = /^data:image\/(png|jpeg|jpg);base64,([\w+/]+=*)$/i.exec(dataUrl.trim());
  if (!m) return null;
  const fmt = m[1]!.toLowerCase() === "png" ? "png" : "jpg";
  const binStr = atob(m[2]!);
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i += 1) {
    bytes[i] = binStr.charCodeAt(i);
  }
  return { type: fmt, data: bytes };
}

function buildStampParagraphs(
  installer: Installer,
  stampLinesList: string[],
  placeDateLine: string,
): Paragraph[] {
  const out: Paragraph[] = [];
  const img = decodeDataUrl(installer.stampImage || installer.signatureImage);
  if (img) {
    out.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 40 },
        children: [
          new ImageRun({
            type: img.type,
            data: img.data,
            transformation: { width: 140, height: 55 },
          }),
        ],
      }),
    );
  }
  for (let idx = 0; idx < stampLinesList.length; idx += 1) {
    out.push(
      p(stampLinesList[idx]!, {
        bold: idx === 0,
        size: idx === 0 ? 16 : 13,
        align: AlignmentType.CENTER,
        spaceAfter: 10,
      }),
    );
  }
  out.push(
    p(placeDateLine, { size: 14, align: AlignmentType.CENTER, spaceBefore: 60, spaceAfter: 0 }),
  );
  return out;
}

function resultMark(result: CheckResult): string {
  if (result === "ok") return `☑ ${CHECK_RESULT_LABELS.ok}`;
  if (result === "fail") return `☒ ${CHECK_RESULT_LABELS.fail}`;
  if (result === "na") return `— ${CHECK_RESULT_LABELS.na}`;
  return "☐";
}

function buildDeclarationChildren(
  cfg: PanelConfig,
  doc: ProtocolDoc,
  installedKw: number,
  absorbedKw: number,
): (Paragraph | Table)[] {
  const y = cfg.yde;
  const i = doc.installer;
  const useInfo = installationUseInfo(y.installCategory);
  const recheckCat = useInfo?.category ?? "A";
  const recheckYears = useInfo?.years ?? RECHECK_YEARS;
  const nextDate = nextCheckDate(y, cfg.date);
  const networkText = y.network !== "none" ? NETWORK_LABELS[y.network] : "—";
  const checkKindText =
    y.checkKind !== "none" ? CHECK_KIND_LABELS[y.checkKind] : "Αρχικός / Επανέλεγχος";
  const roleLabel =
    y.ownerRole === "owner"
      ? "Ιδιοκτήτης"
      : y.ownerRole === "consumer"
        ? "Καταναλωτής"
        : "Ιδιοκτήτης / Καταναλωτής";

  return [
    fullTable([
      new TableRow({
        children: [
          cell(
            [
              p("ΥΠΕΥΘΥΝΗ ΔΗΛΩΣΗ ΗΛΕΚΤΡΟΛΟΓΟΥ ΕΓΚΑΤΑΣΤΑΤΗ (Υ.Δ.Ε.)", {
                bold: true,
                size: 22,
                align: AlignmentType.CENTER,
                spaceAfter: 20,
              }),
              p("(Σύμφωνα με τον Ν. 4483/1965, τον ΕΛΟΤ 60364 / HD 384 & ΦΕΚ Β' 4654/2021)", {
                size: 15,
                align: AlignmentType.CENTER,
                spaceAfter: 0,
              }),
            ],
            { colSpan: 3, fill: HEADER_FILL },
          ),
        ],
      }),
      new TableRow({
        children: [
          cell(kvParagraph("Αρ. Πρωτοκόλλου ΥΔΕ", doc.protocolNo), { widthPct: 45 }),
          cell(kvParagraph("Ημερομηνία", cfg.date), { widthPct: 30 }),
          cell(kvParagraph("Τύπος", checkKindText), { widthPct: 25 }),
        ],
      }),
    ]),
    p("", { spaceAfter: 60 }),
    fullTable([
      new TableRow({
        children: [
          cell(p("1. ΣΤΟΙΧΕΙΑ ΑΔΕΙΟΥΧΟΥ ΗΛΕΚΤΡΟΛΟΓΟΥ ΕΓΚΑΤΑΣΤΑΤΗ", { bold: true, size: 16 }), {
            colSpan: 4,
            fill: HEADER_FILL,
          }),
        ],
      }),
      new TableRow({
        children: [
          cell(kvParagraph("Ονοματεπώνυμο", i.name), { colSpan: 2, widthPct: 50 }),
          cell(kvParagraph("Ειδικότητα", i.specialty || i.title), { colSpan: 2, widthPct: 50 }),
        ],
      }),
      new TableRow({
        children: [
          cell(kvParagraph("Αρ. Αδείας", i.licenseNo), { colSpan: 2 }),
          cell(kvParagraph("Βεβ. Αναγγελίας", i.announcementNo), { colSpan: 2 }),
        ],
      }),
      new TableRow({
        children: [
          cell(kvParagraph("Κατηγορία / Α.Μ.", [i.category, i.amNo].filter(Boolean).join(" / ")), {
            colSpan: 2,
          }),
          cell(kvParagraph("ΑΦΜ / ΔΟΥ", [i.afm, i.doy].filter(Boolean).join(" / ")), {
            colSpan: 2,
          }),
        ],
      }),
      new TableRow({
        children: [
          cell(kvParagraph("Διεύθυνση", i.address), { colSpan: 2 }),
          cell(kvParagraph("Τηλέφωνο", i.phone), { colSpan: 2 }),
        ],
      }),
    ]),
    p("", { spaceAfter: 60 }),
    fullTable([
      new TableRow({
        children: [
          cell(
            p("2. ΣΤΟΙΧΕΙΑ ΕΣΩΤΕΡΙΚΗΣ ΗΛΕΚΤΡΙΚΗΣ ΕΓΚΑΤΑΣΤΑΣΗΣ (ΕΗΕ) & ΚΑΤΑΝΑΛΩΤΗ", {
              bold: true,
              size: 16,
            }),
            {
              colSpan: 2,
              fill: HEADER_FILL,
            },
          ),
        ],
      }),
      new TableRow({
        children: [
          cell(kvParagraph(roleLabel, y.owner), { widthPct: 55 }),
          cell(kvParagraph("Αρ. Παροχής ΔΕΔΔΗΕ", y.supplyNo), { widthPct: 45 }),
        ],
      }),
      new TableRow({
        children: [
          cell(
            kvParagraph(
              "Διεύθυνση Εγκατάστασης",
              [y.address, doc.cityLine].filter(Boolean).join(", "),
            ),
            {
              colSpan: 2,
            },
          ),
        ],
      }),
      new TableRow({
        children: [
          cell(
            kvParagraph(
              "Χρήση / Κατηγορία",
              `${y.installCategory || "—"} (${INSTALLATION_USE_CATEGORIES[recheckCat].label} / Κωδ. ${y.installCode || "—"})`,
            ),
          ),
          cell(
            kvParagraph("Παροχή & Τάση", `${supplyDisplayLabel(cfg.supply)} (${doc.voltage} V)`),
          ),
        ],
      }),
      new TableRow({
        children: [
          cell(
            kvParagraph(
              "Σύστημα Γείωσης",
              `${networkText} (Ra: ${y.earthOhms ? `${y.earthOhms} Ω` : "—"})`,
            ),
          ),
          cell(
            kvParagraph(
              "Ισχύς (Εγκατ. / Απορρ.)",
              `${grNum(installedKw)} kW / ${grNum(absorbedKw)} kW`,
            ),
          ),
        ],
      }),
    ]),
    p("", { spaceAfter: 60 }),
    fullTable([
      new TableRow({
        children: [
          cell(
            [
              p("3. ΔΗΛΩΣΗ ΣΥΜΜΟΡΦΩΣΗΣ & ΕΛΕΓΧΟΥ", { bold: true, size: 17, spaceAfter: 60 }),
              p(
                "Ο υπογράφων αδειούχος ηλεκτρολόγος εγκαταστάτης δηλώνω υπεύθυνα ότι η ανωτέρω περιγραφόμενη εσωτερική ηλεκτρική εγκατάσταση (ΕΗΕ) μελετήθηκε, κατασκευάστηκε / ελέγχθηκε και δοκιμάστηκε από εμένα, σύμφωνα με τις απαιτήσεις της κείμενης νομοθεσίας, του προτύπου ΕΛΟΤ 60364 / HD 384 και των τεχνικών κανονισμών ασφαλείας.",
                { size: 17, spaceAfter: 60 },
              ),
              p(
                "Επισυνάπτονται: Έκθεση Παράδοσης Ηλεκτρικής Εγκατάστασης, Πρωτόκολλο Ελέγχου κατά ΕΛΟΤ HD 384, Καταγραφή Στοιχείων ΕΗΕ, Μονογραμμικό Διάγραμμα Πίνακα & Κάτοψη Εγκατάστασης.",
                { size: 16, spaceAfter: 60 },
              ),
              kvParagraph(
                "Επόμενος τακτικός επανέλεγχος",
                `κάθε ${recheckYears} έτη (έως ${nextDate || "—"})`,
              ),
            ],
            { colSpan: 2 },
          ),
        ],
      }),
      new TableRow({
        children: [
          cell(
            [
              p("Ο Δηλών Ηλεκτρολόγος Εγκαταστάτης", {
                bold: true,
                size: 16,
                align: AlignmentType.CENTER,
              }),
              ...buildStampParagraphs(
                i,
                doc.stampLines,
                `Τόπος: ${y.city || "—"}  |  Ημ/νία: ${cfg.date || "—"}`,
              ),
            ],
            { widthPct: 50 },
          ),
          cell(
            [
              p("Ο Ιδιοκτήτης / Καταναλωτής", {
                bold: true,
                size: 16,
                align: AlignmentType.CENTER,
              }),
              p(y.owner || "…………………………………………", { align: AlignmentType.CENTER, spaceBefore: 80 }),
              p("(Υπογραφή παραλαβής αντιγράφου ΥΔΕ)", {
                size: 14,
                align: AlignmentType.CENTER,
                spaceBefore: 300,
              }),
            ],
            { widthPct: 50 },
          ),
        ],
      }),
    ]),
  ];
}

function buildDeliveryChildren(
  cfg: PanelConfig,
  doc: ProtocolDoc,
  installedKw: number,
  absorbedKw: number,
): (Paragraph | Table)[] {
  const y = cfg.yde;
  const i = doc.installer;
  const passes =
    y.conclusion === "safe"
      ? true
      : y.conclusion === "unsafe"
        ? false
        : protocolPasses(y, cfg.circuits, cfg.supply, cfg.rcdEnabled ? 30 : null);
  const nextDate = nextCheckDate(y, cfg.date);

  return [
    fullTable([
      new TableRow({
        children: [
          cell(
            [
              p("ΕΚΘΕΣΗ ΠΑΡΑΔΟΣΗΣ ΗΛΕΚΤΡΙΚΗΣ ΕΓΚΑΤΑΣΤΑΣΗΣ", {
                bold: true,
                size: 22,
                align: AlignmentType.CENTER,
                spaceAfter: 20,
              }),
              p("(Συνοδευτικό Έντυπο ΥΔΕ κατά ΕΛΟΤ 60364 / ΦΕΚ Β' 4654/2021)", {
                size: 15,
                align: AlignmentType.CENTER,
                spaceAfter: 0,
              }),
            ],
            { colSpan: 3, fill: HEADER_FILL },
          ),
        ],
      }),
      new TableRow({
        children: [
          cell(kvParagraph("Αρ. Πρωτοκόλλου", doc.protocolNo), { widthPct: 45 }),
          cell(kvParagraph("Ημερομηνία", cfg.date), { widthPct: 25 }),
          cell(kvParagraph("Αρ. Παροχής", y.supplyNo), { widthPct: 30 }),
        ],
      }),
      new TableRow({
        children: [cell(kvParagraph("Παραλαμβάνων", y.owner), { colSpan: 3 })],
      }),
      new TableRow({
        children: [
          cell(
            kvParagraph(
              "Διεύθυνση Εγκατάστασης",
              [y.address, doc.cityLine].filter(Boolean).join(", "),
            ),
            {
              colSpan: 3,
            },
          ),
        ],
      }),
      new TableRow({
        children: [
          cell(
            kvParagraph(
              "Παραδίδων Εγκαταστάτης",
              `${i.name || "—"} ${i.licenseNo ? `(Αρ. Αδείας: ${i.licenseNo})` : ""}`,
            ),
            {
              colSpan: 3,
            },
          ),
        ],
      }),
    ]),
    p("", { spaceAfter: 60 }),
    fullTable([
      new TableRow({
        children: [
          cell(p("1. ΤΕΧΝΙΚΑ ΣΤΟΙΧΕΙΑ ΠΙΝΑΚΑ & ΠΑΡΟΧΗΣ", { bold: true, size: 16 }), {
            colSpan: 2,
            fill: HEADER_FILL,
          }),
        ],
      }),
      new TableRow({
        children: [
          cell(kvParagraph("Πίνακας / Έργο", cfg.panelName || cfg.project), { widthPct: 50 }),
          cell(
            kvParagraph(
              "Παροχή & Αγωγοί",
              `${supplyDisplayLabel(cfg.supply)} (${conductLabelSafe(cfg.supply)})`,
            ),
            {
              widthPct: 50,
            },
          ),
        ],
      }),
      new TableRow({
        children: [
          cell(
            kvParagraph(
              "Γενικός Διακόπτης / Ασφάλεια",
              `${cfg.mainSwitch} A / ${doc.feed.kind} ${cfg.mainFuse} A`,
            ),
          ),
          cell(
            kvParagraph(
              "Ρελέ Διαρροής (ΔΔΡ / RCD)",
              cfg.rcdEnabled ? `${doc.feed.rcd} / ${doc.feed.rcdIdn} mA` : "Χωρίς ΔΔΡ",
            ),
          ),
        ],
      }),
      new TableRow({
        children: [
          cell(
            kvParagraph(
              "Γραμμή Παροχής",
              `${doc.feed.cableType} ${doc.feed.conductors}×${doc.feed.section} mm²`,
            ),
          ),
          cell(kvParagraph("Πλήθος Κυκλωμάτων", `${cfg.circuits.length} αναχωρήσεις`)),
        ],
      }),
      new TableRow({
        children: [
          cell(kvParagraph("Εγκατεστημένη Ισχύς", `${grNum(installedKw)} kW`)),
          cell(kvParagraph("Απορροφώμενη Ισχύς", `${grNum(absorbedKw)} kW`)),
        ],
      }),
    ]),
    p("", { spaceAfter: 60 }),
    fullTable([
      new TableRow({
        children: [
          cell(
            [
              p("2. ΠΑΡΑΔΟΘΕΝΤΑ ΣΤΟΙΧΕΙΑ & ΟΔΗΓΙΕΣ ΑΣΦΑΛΟΥΣ ΧΡΗΣΗΣ", {
                bold: true,
                size: 17,
                spaceAfter: 60,
              }),
              p(
                `Η ηλεκτρική εγκατάσταση παραδίδεται σε πλήρη λειτουργική ετοιμότητα (Συμπέρασμα ελέγχου: ${passes ? "ΑΣΦΑΛΗΣ" : "ΜΗ ΑΣΦΑΛΗΣ"}). Παραδόθηκαν: ΥΔΕ, Πρωτόκολλο Ελέγχου ΕΛΟΤ HD 384, Καταγραφή Στοιχείων ΕΗΕ, Μονογραμμικό Διάγραμμα & Κάτοψη.`,
                { size: 17, spaceAfter: 60 },
              ),
              p("• Έλεγχος λειτουργίας του ΔΔΡ (RCD) μέσω του πλήκτρου TEST ανά 6 μήνες.", {
                size: 16,
              }),
              p("• Απαγορεύεται κάθε επέμβαση στον πίνακα από μη αδειούχο ηλεκτρολόγο.", {
                size: 16,
              }),
              kvParagraph("Επόμενος τακτικός επανέλεγχος", nextDate || "—"),
              ...(y.remarks || y.recommendations
                ? [
                    kvParagraph(
                      "Παρατηρήσεις / Συστάσεις",
                      [y.remarks, y.recommendations].filter(Boolean).join(" — "),
                    ),
                  ]
                : []),
            ],
            { colSpan: 2 },
          ),
        ],
      }),
      new TableRow({
        children: [
          cell(
            [
              p("Ο Παραδίδων Ηλεκτρολόγος Εγκαταστάτης", {
                bold: true,
                size: 16,
                align: AlignmentType.CENTER,
              }),
              ...buildStampParagraphs(
                i,
                doc.stampLines,
                `Τόπος: ${y.city || "—"}  |  Ημ/νία: ${cfg.date || "—"}`,
              ),
            ],
            { widthPct: 50 },
          ),
          cell(
            [
              p("Ο Παραλαμβάνων Ιδιοκτήτης / Καταναλωτής", {
                bold: true,
                size: 16,
                align: AlignmentType.CENTER,
              }),
              p(y.owner || "…………………………………………", { align: AlignmentType.CENTER, spaceBefore: 80 }),
              p(`Τόπος: ${y.city || "—"}  |  Ημ/νία: ${cfg.date || "—"}`, {
                size: 14,
                align: AlignmentType.CENTER,
                spaceBefore: 300,
              }),
            ],
            { widthPct: 50 },
          ),
        ],
      }),
    ]),
  ];
}

function buildProtocolChildren(doc: ProtocolDoc): (Paragraph | Table)[] {
  const i = doc.installer;
  const networkText = doc.network !== "none" ? NETWORK_LABELS[doc.network] : "—";
  const checkKindText = doc.checkKind !== "none" ? CHECK_KIND_LABELS[doc.checkKind] : "—";
  const earthTypeLabel = doc.earthTypes.find((e) => e.key === doc.earthType)?.label ?? "—";
  const passes =
    doc.conclusion === "safe" ? true : doc.conclusion === "unsafe" ? false : doc.passes;

  return [
    fullTable([
      new TableRow({
        children: [
          cell(
            p("ΠΡΩΤΟΚΟΛΛΟ ΕΛΕΓΧΟΥ ΕΣΩΤΕΡΙΚΗΣ ΗΛΕΚΤΡΙΚΗΣ ΕΓΚΑΤΑΣΤΑΣΗΣ (ΕΛΟΤ HD 384)", {
              bold: true,
              size: 20,
              align: AlignmentType.CENTER,
              spaceAfter: 0,
            }),
            { colSpan: 3, fill: HEADER_FILL },
          ),
        ],
      }),
      new TableRow({
        children: [
          cell(kvParagraph("Αρ. Πρωτοκόλλου", doc.protocolNo), { widthPct: 35 }),
          cell(kvParagraph("Ιδιοκτήτης / Καταναλωτής", doc.owner), { widthPct: 35 }),
          cell(kvParagraph("Αρ. Παροχής", doc.supplyNo), { widthPct: 30 }),
        ],
      }),
      new TableRow({
        children: [
          cell(kvParagraph("Τύπος ελέγχου", checkKindText)),
          cell(kvParagraph("Χρήση / Κωδικός", `${doc.installCategory} (${doc.installCode})`)),
          cell(kvParagraph("Διεύθυνση", [doc.address, doc.cityLine].filter(Boolean).join(", "))),
        ],
      }),
      new TableRow({
        children: [
          cell(kvParagraph("Ονομαστική Τάση", `${doc.voltage} V`)),
          cell(kvParagraph("Σύστημα γείωσης", networkText)),
          cell(
            kvParagraph(
              "Αντίσταση γείωσης Ra",
              doc.earthOhms ? `${doc.earthOhms} Ω (${earthTypeLabel})` : earthTypeLabel,
            ),
          ),
        ],
      }),
    ]),
    p("", { spaceAfter: 60 }),
    fullTable([
      new TableRow({
        children: [
          headerCell("Α/Α", { widthPct: 10 }),
          headerCell("1. Οπτικός έλεγχος & 2. Δοκιμές & 3. Μετρήσεις", { widthPct: 65 }),
          headerCell("Αποτέλεσμα", { widthPct: 25 }),
        ],
      }),
      ...[...doc.visualChecks, ...doc.testChecks, ...doc.measureChecks].map(
        (c) =>
          new TableRow({
            children: [
              cell(p(c.id, { size: 15, align: AlignmentType.CENTER, spaceAfter: 0 })),
              cell(p(c.label, { size: 15, spaceAfter: 0 })),
              cell(
                p(resultMark(c.result), { size: 15, align: AlignmentType.CENTER, spaceAfter: 0 }),
              ),
            ],
          }),
      ),
    ]),
    p("", { spaceAfter: 60 }),
    fullTable([
      new TableRow({
        children: [
          cell(p("ΠΙΝΑΚΑΣ ΔΟΚΙΜΩΝ & ΜΕΤΡΗΣΕΩΝ ΚΥΚΛΩΜΑΤΩΝ", { bold: true, size: 16 }), {
            colSpan: 11,
            fill: HEADER_FILL,
          }),
        ],
      }),
      new TableRow({
        children: [
          headerCell("Α/Α", { widthPct: 5 }),
          headerCell("Χώρος / Χρήση", { widthPct: 23 }),
          headerCell("Καλώδιο", { widthPct: 8 }),
          headerCell("Αγωγοί", { widthPct: 6 }),
          headerCell("mm²", { widthPct: 6 }),
          headerCell("Διάταξη", { widthPct: 11 }),
          headerCell("In (A)", { widthPct: 6 }),
          headerCell("Riso (με φορτ.)", { widthPct: 9 }),
          headerCell("Riso (χωρίς)", { widthPct: 9 }),
          headerCell("Imess (mA)", { widthPct: 8 }),
          headerCell("Zs (Ω) / Umess", { widthPct: 9 }),
        ],
      }),
      new TableRow({
        children: [
          cell(p("—", { size: 14, align: AlignmentType.CENTER })),
          cell(p("ΠΙΝΑΚΑΣ (Παροχή)", { bold: true, size: 14 })),
          cell(p(doc.feed.cableType, { size: 14, align: AlignmentType.CENTER })),
          cell(p(String(doc.feed.conductors), { size: 14, align: AlignmentType.CENTER })),
          cell(p(doc.feed.section, { size: 14, align: AlignmentType.CENTER })),
          cell(p(doc.feed.kind, { size: 14, align: AlignmentType.CENTER })),
          cell(p(String(doc.feed.amps), { size: 14, align: AlignmentType.CENTER })),
          cell(p(doc.feed.rcd, { size: 14, align: AlignmentType.CENTER })),
          cell(p(`${doc.feed.rcdIdn} mA`, { size: 14, align: AlignmentType.CENTER })),
          cell(p("—", { size: 14, align: AlignmentType.CENTER })),
          cell(p("—", { size: 14, align: AlignmentType.CENTER })),
        ],
      }),
      ...doc.rows.map(
        (r) =>
          new TableRow({
            children: [
              cell(p(r.no, { size: 14, align: AlignmentType.CENTER })),
              cell(p(r.use, { size: 14 })),
              cell(p(r.cableType, { size: 14, align: AlignmentType.CENTER })),
              cell(p(String(r.conductors), { size: 14, align: AlignmentType.CENTER })),
              cell(p(r.section, { size: 14, align: AlignmentType.CENTER })),
              cell(p(r.kind, { size: 14, align: AlignmentType.CENTER })),
              cell(p(String(r.amps), { size: 14, align: AlignmentType.CENTER })),
              cell(p(r.risoLoad || "—", { size: 14, align: AlignmentType.CENTER })),
              cell(p(r.riso || "—", { size: 14, align: AlignmentType.CENTER })),
              cell(p(r.imess || "—", { size: 14, align: AlignmentType.CENTER })),
              cell(
                p([r.zs, r.umess ? `${r.umess}V` : ""].filter(Boolean).join(" / ") || "—", {
                  size: 14,
                  align: AlignmentType.CENTER,
                }),
              ),
            ],
          }),
      ),
    ]),
    p("", { spaceAfter: 60 }),
    fullTable([
      new TableRow({
        children: [
          cell(
            [
              kvParagraph(
                "Όργανο μετρήσεων",
                [i.instrumentName, i.instrumentType, i.instrumentSerial]
                  .filter(Boolean)
                  .join(" / "),
              ),
              kvParagraph(
                "Συμπέρασμα ελέγχου",
                `${passes ? "ΑΣΦΑΛΗΣ" : "ΜΗ ΑΣΦΑΛΗΣ"} | Επόμενος επανέλεγχος: ${doc.nextCheck || "—"}`,
              ),
              ...(doc.remarks ? [kvParagraph("Παρατηρήσεις", doc.remarks)] : []),
              ...(doc.recommendations ? [kvParagraph("Συστάσεις", doc.recommendations)] : []),
            ],
            { colSpan: 2 },
          ),
        ],
      }),
      new TableRow({
        children: [
          cell(
            [
              p("Ο Ελέγξας Ηλεκτρολόγος Εγκαταστάτης", {
                bold: true,
                size: 16,
                align: AlignmentType.CENTER,
              }),
              ...buildStampParagraphs(
                i,
                doc.stampLines,
                `Τόπος: ${doc.place || "—"}  |  Ημ/νία: ${doc.date || "—"}`,
              ),
            ],
            { widthPct: 50 },
          ),
          cell(
            [
              p("Ο Παραλαμβάνων Ιδιοκτήτης / Καταναλωτής", {
                bold: true,
                size: 16,
                align: AlignmentType.CENTER,
              }),
              p(doc.owner || "…………………………………………", { align: AlignmentType.CENTER, spaceBefore: 80 }),
            ],
            { widthPct: 50 },
          ),
        ],
      }),
    ]),
  ];
}

function buildKatagrafiChildren(cfg: PanelConfig, doc: ProtocolDoc): (Paragraph | Table)[] {
  const y = cfg.yde;
  const i = doc.installer;
  const data = resolveKatagrafiData(cfg);
  const summary = summarizeKatagrafi(data);
  const useInfo = installationUseInfo(y.installCategory);
  const catLetter = useInfo?.category ?? "A";
  const feedConductors = cfg.supply === "mono" ? 3 : 5;

  const roomColWidth = Math.max(6, Math.floor(48 / Math.max(1, data.rooms.length)));
  const itemColWidth = Math.max(20, 100 - roomColWidth * data.rooms.length - 24);

  return [
    fullTable([
      new TableRow({
        children: [
          cell(
            p("ΚΑΤΑΓΡΑΦΗ ΣΤΟΙΧΕΙΩΝ ΕΣΩΤΕΡΙΚΗΣ ΗΛΕΚΤΡΙΚΗΣ ΕΓΚΑΤΑΣΤΑΣΗΣ (ΕΗΕ)", {
              bold: true,
              size: 20,
              align: AlignmentType.CENTER,
              spaceAfter: 0,
            }),
            { colSpan: 3, fill: HEADER_FILL },
          ),
        ],
      }),
      new TableRow({
        children: [
          cell(kvParagraph("Α/Α Καταχώρησης", y.protocolNo), { widthPct: 34 }),
          cell(
            kvParagraph(
              "Κατηγορία & Κωδικός",
              `${INSTALLATION_USE_CATEGORIES[catLetter].label} (${catLetter}) — ${y.installCategory} | Κωδ. ${y.installCode}`,
            ),
            { widthPct: 44 },
          ),
          cell(kvParagraph("Ημερομηνία", cfg.date), { widthPct: 22 }),
        ],
      }),
      new TableRow({
        children: [
          cell(kvParagraph("Ιδιοκτήτης / Καταναλωτής", y.owner), { colSpan: 2 }),
          cell(kvParagraph("Αρ. Παροχής ΔΕΔΔΗΕ", y.supplyNo)),
        ],
      }),
      new TableRow({
        children: [
          cell(
            kvParagraph(
              "Ηλεκτρολόγος Εγκαταστάτης",
              `${i.name || "—"} ${i.licenseNo ? `(Αρ. Αδείας: ${i.licenseNo})` : ""}`,
            ),
            { colSpan: 2 },
          ),
          cell(
            kvParagraph(
              "Παροχή & Ασφάλεια",
              `${feedConductors}×${y.feedSection.replace(".", ",")} mm² (${y.feedCableType}) / ${cfg.mainFuse} A`,
            ),
          ),
        ],
      }),
      new TableRow({
        children: [
          cell(
            kvParagraph(
              "Διεύθυνση Εγκατάστασης",
              [y.address, doc.cityLine].filter(Boolean).join(", "),
            ),
            {
              colSpan: 3,
            },
          ),
        ],
      }),
    ]),
    p("", { spaceAfter: 60 }),
    fullTable([
      new TableRow({
        children: [
          headerCell("Είδος Φορτίου / Στοιχείο", { widthPct: itemColWidth }),
          ...data.rooms.map((rm) => headerCell(rm.name, { widthPct: roomColWidth })),
          headerCell("ΣΥΝΟΛΟ", { widthPct: 8 }),
          headerCell("ΣΥΝΤΕΛΕΣΤΗΣ", { widthPct: 8 }),
          headerCell("ΙΣΧΥΣ (kW)", { widthPct: 8 }),
        ],
      }),
      ...KATAGRAFI_ROW_SPECS.map((spec) => {
        const rowState = data.rows.find((r) => r.key === spec.key);
        const tot = summary.rowTotals[spec.key];
        const factor = rowState?.factor ?? spec.defaultFactor;
        const unitKw = rowState?.unitKw ?? spec.defaultUnitKw;
        const label =
          spec.hasPower && unitKw > 0 && spec.key !== "sockets"
            ? `${spec.label} (${grNum(unitKw)} kW)`
            : spec.label;

        return new TableRow({
          children: [
            cell(p(label, { size: 15, spaceAfter: 0 })),
            ...data.rooms.map((rm) => {
              const val = rowState?.counts[rm.id] ?? 0;
              return cell(
                p(val > 0 ? String(val) : "0", {
                  size: 15,
                  align: AlignmentType.CENTER,
                  spaceAfter: 0,
                }),
              );
            }),
            cell(
              p(String(tot.qty), {
                bold: true,
                size: 15,
                align: AlignmentType.CENTER,
                spaceAfter: 0,
              }),
            ),
            cell(
              p(spec.hasPower ? grNum(factor) : "—", {
                size: 15,
                align: AlignmentType.CENTER,
                spaceAfter: 0,
              }),
            ),
            cell(
              p(spec.hasPower ? grNum(tot.absorbedKw) : "—", {
                bold: spec.hasPower,
                size: 15,
                align: AlignmentType.RIGHT,
                spaceAfter: 0,
              }),
            ),
          ],
        });
      }),
      new TableRow({
        children: [
          cell(
            p("ΣΥΝΟΛΙΚΗ ΑΠΟΡΡΟΦΩΜΕΝΗ ΙΣΧΥΣ ΦΟΡΤΙΩΝ (kW)", { bold: true, size: 15, spaceAfter: 0 }),
            {
              colSpan: data.rooms.length + 3,
              fill: HEADER_FILL,
            },
          ),
          cell(
            p(grNum(summary.absorbedKw), {
              bold: true,
              size: 16,
              align: AlignmentType.RIGHT,
              spaceAfter: 0,
            }),
            { fill: HEADER_FILL },
          ),
        ],
      }),
    ]),
    p("", { spaceAfter: 60 }),
    fullTable([
      new TableRow({
        children: [
          cell(kvParagraph("Εγκατεστημένη ισχύς (kW)", `${grNum(summary.installedKw)} kW`), {
            widthPct: 50,
            fill: HEADER_FILL,
          }),
          cell(kvParagraph("Συνολική απορροφώμενη ισχύς (kW)", `${grNum(summary.absorbedKw)} kW`), {
            widthPct: 50,
            fill: HEADER_FILL,
          }),
        ],
      }),
      new TableRow({
        children: [
          cell(
            [
              p("Σφραγίδα - Υπογραφή εγκαταστάτη", {
                bold: true,
                size: 16,
                align: AlignmentType.CENTER,
              }),
              ...buildStampParagraphs(
                i,
                doc.stampLines,
                `Τόπος: ${y.city || "—"}  |  Ημ/νία: ${cfg.date || "—"}`,
              ),
            ],
            { widthPct: 50 },
          ),
          cell(
            [
              p("Υπογραφή Ιδιοκτήτη", { bold: true, size: 16, align: AlignmentType.CENTER }),
              p(y.owner || "…………………………………………", { align: AlignmentType.CENTER, spaceBefore: 80 }),
              p(`Τόπος: ${y.city || "—"}  |  Ημ/νία: ${cfg.date || "—"}`, {
                size: 14,
                align: AlignmentType.CENTER,
                spaceBefore: 300,
              }),
            ],
            { widthPct: 50 },
          ),
        ],
      }),
    ]),
  ];
}

/** Build an editable Word (.docx) Document containing all 4 official YDE forms prefilled from project data. */
export function buildYdeDocx(cfg: PanelConfig, installer: Installer): Document {
  const doc = buildProtocolDoc(cfg, installer);
  const katSummary = summarizeKatagrafi(resolveKatagrafiData(cfg));

  return new Document({
    creator: installer.name || cfg.designer || "Σχεδιαστής ΥΔΕ",
    title: `Φάκελος ΥΔΕ - ${cfg.project || cfg.panelName || "Εγκατάσταση"}`,
    sections: [
      {
        properties: PAGE_PROPERTIES,
        children: buildDeclarationChildren(cfg, doc, katSummary.installedKw, katSummary.absorbedKw),
      },
      {
        properties: PAGE_PROPERTIES,
        children: buildDeliveryChildren(cfg, doc, katSummary.installedKw, katSummary.absorbedKw),
      },
      {
        properties: PAGE_PROPERTIES,
        children: buildProtocolChildren(doc),
      },
      {
        properties: PAGE_PROPERTIES,
        children: buildKatagrafiChildren(cfg, doc),
      },
    ],
  });
}

/** Generate and trigger browser download of the editable .docx YDE dossier. */
export async function downloadYdeDocx(cfg: PanelConfig, installer: Installer): Promise<void> {
  const docFile = buildYdeDocx(cfg, installer);
  const blob = await Packer.toBlob(docFile);
  const slug = fileSlug(cfg.yde.protocolNo || cfg.project || cfg.panelName || "yde");
  const url = URL.createObjectURL(blob);
  const link = window.document.createElement("a");
  link.href = url;
  link.download = `${slug}-fakelos-yde.docx`;
  window.document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
