// Επίσημο Πρωτόκολλο Ελέγχου Εσωτερικής Ηλεκτρικής Εγκατάστασης κατά ΕΛΟΤ HD 384 / 60364,
// σχεδιασμένο 1:1 σύμφωνα με το templates/protokollo.htm σε καθαρές σελίδες Α4 (@media print).
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  PrintOrientationStyle,
  PrintOrientationToggle,
  usePrintOrientation,
} from "@/components/panel/print-orientation";
import type { DocCheck, ProtocolDoc, ProtocolRow } from "@/lib/protocol";
import { loadInstaller } from "@/lib/storage";
import {
  CHECK_RESULT_LABELS,
  type CheckKind,
  type CheckResult,
  type EarthType,
  type Installer,
  type Network,
  type OwnerRole,
  type ProtocolConclusion,
} from "@/lib/yde";

export const BOX_ON = "☑";
export const BOX_OFF = "☐";

// Συνολικές γραμμές πίνακα κυκλωμάτων στη Σελίδα 2 (μαζί με τις κενές). Κρατείται <= 36 ώστε
// το ύψος του πίνακα + το πλαίσιο σφραγίδας/υπογραφής να μην υπερβαίνει τα 280mm (Α4 portrait)
// και η σφραγίδα να εκτυπώνεται ΠΑΝΤΑ στο κάτω μέρος της Σελίδας 2, χωρίς 3η σελίδα.
const OFFICIAL_TOTAL_CIRCUIT_ROWS = 36;
const CELL_CLS = "border border-[#000] px-[4px] py-[2px] align-top text-[#000]";
const TABLE_CLS = "protocol-table w-full border-collapse border border-[#000] text-[#000]";
const SECTION_BAR_CLS = "bg-[#f2f2f2] px-[5px] py-[2px] align-middle text-[9pt] font-bold text-[#000]";
const SUBHEAD_CLS = "bg-[#fafafa] px-[4px] py-[1.5px] align-middle text-[5.5pt] font-bold text-[#000]";

/** Τοποθεσία έδρας ηλεκτρολόγου: τελευταίο τμήμα της διεύθυνσης μετά το κόμμα. */
function installerSeat(address: string): string {
  const parts = address
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  const last = parts[parts.length - 1];
  return last ?? "";
}

/** Τυπική τιμή Zs (Ω) ανά μέγεθος ασφάλειας: ≤10 A → 0,55, ≥16 A → 0,35. */
function typicalZs(amps: number, existing: string): string {
  if (existing.trim()) return existing;
  if (amps > 0 && amps <= 10) return "0,55";
  if (amps >= 16) return "0,35";
  return existing;
}

export interface ProtocolDocumentHandlers {
  onOwnerRoleChange: (role: OwnerRole) => void;
  onCheckKindChange: (kind: CheckKind) => void;
  onNetworkChange: (network: Network) => void;
  onCheckChange: (id: string, result: CheckResult) => void;
  onEarthTypeChange: (earthType: EarthType) => void;
  onLabelAffixedChange: (labelAffixed: boolean) => void;
  onConclusionChange: (conclusion: ProtocolConclusion) => void;
  onNextCheckChange: (nextCheck: string) => void;
}

interface MeasureOverride {
  value: string;
  base: string;
}

function ToggleBox({
  checked,
  label,
  onToggle,
  mark,
}: {
  checked: boolean;
  label: string;
  onToggle: () => void;
  mark?: string;
}) {
  return (
    <button
      type="button"
      className="protocol-mark inline-flex h-[1.1em] min-w-[1.1em] cursor-pointer touch-manipulation select-none items-center justify-center border-0 bg-transparent p-0 align-middle font-normal leading-none text-[#000] focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#000] print:appearance-none"
      aria-label={label}
      aria-pressed={checked}
      title={`${label}: ${checked ? "επιλεγμένο" : "μη επιλεγμένο"}`}
      onClick={onToggle}
    >
      {mark ?? (checked ? BOX_ON : BOX_OFF)}
    </button>
  );
}

function box(checked: boolean, label: string, onToggle: () => void) {
  return <ToggleBox checked={checked} label={label} onToggle={onToggle} />;
}

/** Τρία διακριτά κουτάκια ελέγχου (ΝΑΙ / ΟΧΙ / Δ.Α.) στη στήλη «Συμμόρφωση». */
function CheckChoices({
  check,
  onCheckChange,
}: {
  check: DocCheck;
  onCheckChange: ProtocolDocumentHandlers["onCheckChange"];
}) {
  const options: { key: Exclude<CheckResult, "none">; shortLabel: string }[] = [
    { key: "ok", shortLabel: "ΝΑΙ" },
    { key: "fail", shortLabel: "ΟΧΙ" },
    { key: "na", shortLabel: "Δ.Α." },
  ];
  return (
    <div
      className="inline-flex items-center justify-center gap-[3px] whitespace-nowrap text-[5.5pt] leading-none text-[#000]"
      role="group"
      aria-label={`${check.id} ${check.label}`}
    >
      {options.map((opt) => {
        const active = check.result === opt.key;
        const next: CheckResult = active ? "none" : opt.key;
        return (
          <button
            key={opt.key}
            type="button"
            className={`protocol-choice protocol-mark inline-flex cursor-pointer touch-manipulation select-none items-center gap-[1px] border-0 bg-transparent p-0 leading-none text-[#000] focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#000] ${
              active ? "font-bold" : "font-normal"
            }`}
            aria-label={`${check.id} ${opt.shortLabel} (${CHECK_RESULT_LABELS[opt.key]})`}
            aria-pressed={active}
            title={`${check.id} ${check.label} — ${CHECK_RESULT_LABELS[opt.key]}`}
            onClick={() => onCheckChange(check.id, next)}
          >
            <span>{active ? BOX_ON : BOX_OFF}</span>
            <span>{opt.shortLabel}</span>
          </button>
        );
      })}
    </div>
  );
}

function Td({
  children,
  className = "",
  colSpan,
  rowSpan,
}: {
  children?: ReactNode;
  className?: string;
  colSpan?: number;
  rowSpan?: number;
}) {
  return (
    <td
      colSpan={colSpan}
      rowSpan={rowSpan}
      className={`${CELL_CLS} ${className}`}
      style={{ borderColor: "#000" }}
    >
      {children}
    </td>
  );
}

function EditableCellInput({
  value,
  onChange,
  ariaLabel,
  className = "",
}: {
  value: string;
  onChange: (next: string) => void;
  ariaLabel: string;
  className?: string;
}) {
  return (
    <input
      type="text"
      aria-label={ariaLabel}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={`protocol-field h-full w-full min-w-0 border-0 px-[1px] py-0 text-center font-[Arial,Helvetica,sans-serif] text-[7pt] leading-tight text-[#000] outline-none ${className}`}
    />
  );
}

/** Πολυγραμμικό επεξεργάσιμο πεδίο που μεγαλώνει αυτόματα με το κείμενο (παρατηρήσεις). */
function EditableCellTextarea({
  value,
  onChange,
  ariaLabel,
  className = "",
}: {
  value: string;
  onChange: (next: string) => void;
  ariaLabel: string;
  className?: string;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);

  const resize = () => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  };

  useEffect(() => {
    resize();
  }, [value]);

  return (
    <textarea
      ref={ref}
      aria-label={ariaLabel}
      rows={1}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onInput={resize}
      className={`protocol-field block resize-none overflow-hidden border-0 p-0 font-[Arial,Helvetica,sans-serif] text-[8pt] leading-tight text-[#000] outline-none ${className}`}
    />
  );
}

/**
 * Κείμενο με αυτόματη προσαρμογή μεγέθους γραμματοσειράς: μειώνει σταδιακά το μέγεθος ώστε το
 * περιεχόμενο να μην ξεπερνά ποτέ το διαθέσιμο πλάτος του κελιού και να αναδιπλώνεται όμορφα.
 */
function FitText({
  text,
  baseSize,
  minSize = 6.5,
  className = "",
}: {
  text: string;
  baseSize: number;
  minSize?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let size = baseSize;
    el.style.fontSize = `${size}pt`;
    // Μείωση μεγέθους έως ότου το περιεχόμενο χωράει οριζόντια στο κελί.
    while (size > minSize && el.scrollWidth > el.clientWidth + 1) {
      size = Math.max(minSize, size - 0.25);
      el.style.fontSize = `${size}pt`;
    }
  }, [text, baseSize, minSize]);
  return (
    <div ref={ref} className={`whitespace-normal break-words leading-tight ${className}`}>
      {text}
    </div>
  );
}

function Page({
  children,
  page,
  protocolNo = "",
}: {
  children: ReactNode;
  page: number;
  protocolNo?: string;
}) {
  const no = protocolNo.trim();
  return (
    <section className="protocol-page protokollo-sheet mx-auto flex min-h-[297mm] w-[210mm] flex-col bg-white p-[6mm] font-[Arial,Helvetica,sans-serif] text-[8.5pt] leading-tight text-[#000] shadow-sheet print:min-h-0 print:w-auto print:p-0 print:shadow-none">
      {page === 1 ? (
        <div className="mb-[3px] flex items-baseline justify-between gap-2 text-[#000]">
          <span className="flex-1 text-[9.5pt] font-bold">
            Πρωτόκολλο Ελέγχου Εσωτερικής Ηλεκτρικής Εγκατάστασης κατά ΕΛΟΤ HD 384
          </span>
          <span className="whitespace-nowrap text-[7.5pt] font-normal">Σελίδα 1 από 2</span>
        </div>
      ) : (
        <div className="mb-[3px] flex items-baseline justify-between gap-2 text-[#000]">
          <span className="text-[7.5pt] font-bold">
            Πρωτόκολλο Ελέγχου ΕΛΟΤ HD 384
            {no ? <span className="font-normal"> — Νο. {no}</span> : null}
          </span>
          <span className="whitespace-nowrap text-[7.5pt] font-normal">Σελίδα 2 από 2</span>
        </div>
      )}
      <div className="min-h-0 flex-1">{children}</div>
    </section>
  );
}

function CheckPairCells({
  check,
  onCheckChange,
}: {
  check: DocCheck | undefined;
  onCheckChange: ProtocolDocumentHandlers["onCheckChange"];
}) {
  return (
    <>
      <Td className="w-[21%] align-middle text-[6.8pt] leading-[1.15]">
        {check ? `${check.id}. ${check.label}` : ""}
      </Td>
      <Td className="w-[12.33%] text-center align-middle">
        {check ? <CheckChoices check={check} onCheckChange={onCheckChange} /> : null}
      </Td>
    </>
  );
}

function VisualChecksTable({
  checks,
  remarks,
  onRemarksChange,
  onCheckChange,
}: {
  checks: DocCheck[];
  remarks: string;
  onRemarksChange: (next: string) => void;
  onCheckChange: ProtocolDocumentHandlers["onCheckChange"];
}) {
  const columns = [checks.slice(0, 4), checks.slice(4, 8), checks.slice(8, 12)];
  return (
    <table className={`${TABLE_CLS} table-fixed border-t-0`}>
      <tbody>
        <tr>
          <Td colSpan={6} className={`border-t-0 ${SECTION_BAR_CLS}`}>
            1. Οπτικός έλεγχος
          </Td>
        </tr>
        <tr>
          <Td className={`w-[21%] ${SUBHEAD_CLS}`}>Σημείο ελέγχου</Td>
          <Td className={`w-[12.33%] text-center ${SUBHEAD_CLS}`}>Συμμόρφωση</Td>
          <Td className={`w-[21%] ${SUBHEAD_CLS}`}>Σημείο ελέγχου</Td>
          <Td className={`w-[12.33%] text-center ${SUBHEAD_CLS}`}>Συμμόρφωση</Td>
          <Td className={`w-[21%] ${SUBHEAD_CLS}`}>Σημείο ελέγχου</Td>
          <Td className={`w-[12.33%] text-center ${SUBHEAD_CLS}`}>Συμμόρφωση</Td>
        </tr>
        {Array.from({ length: 4 }, (_, rowIdx) => (
          <tr key={rowIdx} className="min-h-[5.4mm]">
            {columns.map((col, colIdx) => (
              <CheckPairCells
                key={col[rowIdx]?.id ?? `v-${colIdx}-${rowIdx}`}
                check={col[rowIdx]}
                onCheckChange={onCheckChange}
              />
            ))}
          </tr>
        ))}
        <tr>
          <Td colSpan={6} className="py-[2px] text-[8pt]">
            <div className="flex min-h-[7mm] items-start gap-1">
              <span className="whitespace-nowrap font-bold">Παρατηρήσεις:</span>
              <EditableCellTextarea
                ariaLabel="Παρατηρήσεις οπτικού ελέγχου"
                value={remarks}
                onChange={onRemarksChange}
                className="flex-1"
              />
            </div>
          </Td>
        </tr>
      </tbody>
    </table>
  );
}

function TestChecksTable({
  checks,
  onCheckChange,
}: {
  checks: DocCheck[];
  onCheckChange: ProtocolDocumentHandlers["onCheckChange"];
}) {
  const columns = [checks.slice(0, 2), checks.slice(2, 4), checks.slice(4, 6)];
  return (
    <table className={`${TABLE_CLS} table-fixed border-t-0`}>
      <tbody>
        <tr>
          <Td colSpan={6} className={`border-t-0 ${SECTION_BAR_CLS}`}>
            2. Δοκιμές
          </Td>
        </tr>
        <tr>
          <Td className={`w-[21%] ${SUBHEAD_CLS}`}>Σημείο ελέγχου</Td>
          <Td className={`w-[12.33%] text-center ${SUBHEAD_CLS}`}>Συμμόρφωση</Td>
          <Td className={`w-[21%] ${SUBHEAD_CLS}`}>Σημείο ελέγχου</Td>
          <Td className={`w-[12.33%] text-center ${SUBHEAD_CLS}`}>Συμμόρφωση</Td>
          <Td className={`w-[21%] ${SUBHEAD_CLS}`}>Σημείο ελέγχου</Td>
          <Td className={`w-[12.33%] text-center ${SUBHEAD_CLS}`}>Συμμόρφωση</Td>
        </tr>
        {Array.from({ length: 2 }, (_, rowIdx) => (
          <tr key={rowIdx} className="min-h-[5.4mm]">
            {columns.map((col, colIdx) => (
              <CheckPairCells
                key={col[rowIdx]?.id ?? `t-${colIdx}-${rowIdx}`}
                check={col[rowIdx]}
                onCheckChange={onCheckChange}
              />
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function CircuitTableHead({ detailed }: { detailed?: boolean }) {
  const vertical = "[writing-mode:vertical-rl] rotate-180 mx-auto leading-[1.05]";
  return (
    <thead className="bg-[#f2f2f2] text-center text-[6pt] leading-[1.1] text-[#000]">
      <tr>
        <Td rowSpan={2} className="w-[4%] align-middle">
          <span className={vertical}>Αρ. Ηλεκτρικού Κυκλώματος</span>
        </Td>
        <Td rowSpan={2} className="w-[26.5%] align-middle text-[7.5pt]">
          Χώρος /Τμήμα εγκατάστασης, Χρήση
        </Td>
        <Td colSpan={3} className="align-middle text-[7.5pt]">
          Γραμμή τροφοδοσίας/ καλώδιο
        </Td>
        <Td colSpan={2} className="align-middle">
          <span>
            3.2 Αντίστα-ση μόνωσης R<sub>iso</sub>(MΩ)
          </span>
          {detailed ? (
            <>
              <br />
              <span className="text-[5pt]">(άρθρα 612.3 &amp; 612.4)</span>
            </>
          ) : null}
        </Td>
        <Td colSpan={2} className="align-middle text-[6.5pt]">
          Διάταξη προστασίας από υπερένταση
        </Td>
        <Td colSpan={4} className="align-middle">
          <span>3.3 Διάταξη διαφορικού ρεύματος ({detailed ? "RCD" : "ΔΔΡ"})</span>
          {detailed ? (
            <>
              <br />
              <span className="text-[5pt]">(παράρτημα Π.61-Β)</span>
            </>
          ) : null}
        </Td>
        <Td className="w-[8.5%] align-middle">
          <span>3.4 Βρόχος σφάλματος</span>
          {detailed ? (
            <>
              <br />
              <span className="text-[5pt]">(παράγραφος 612.6.3 &amp; παράρτημα Π.61-Δ)</span>
            </>
          ) : null}
        </Td>
      </tr>
      <tr>
        <Td className="w-[5.5%] align-middle">Τύπος καλωδίου</Td>
        <Td className="w-[4%] align-middle">
          <span className={vertical}>Αριθ. Αγωγών</span>
        </Td>
        <Td className="w-[4.5%] align-middle">
          <span className={vertical}>
            Διατομή αγωγού mm<sup>2</sup>
          </span>
        </Td>
        <Td className="w-[4.5%] align-middle">
          <span className={vertical}>Με καταναλώσεις</span>
        </Td>
        <Td className="w-[4.5%] align-middle">
          <span className={vertical}>Χωρίς καταναλώσεις</span>
        </Td>
        <Td className="w-[9%] align-middle">Είδος / Χαρακτηριστική</Td>
        <Td className="w-[4%] align-middle">
          I<sub>n</sub>
          <br />
          <span className="text-[5.5pt]">(A)</span>
        </Td>
        <Td className="w-[7%] align-middle">
          Ονομαστικό ρεύμα I<sub>n</sub> (A) &amp; τύπος
        </Td>
        <Td className="w-[4.5%] align-middle">
          I<sub>ΔN</sub>
          <br />
          <span className="text-[5.5pt]">(mA)</span>
        </Td>
        <Td className="w-[4.5%] align-middle">
          I<sub>mess</sub>
          <br />
          <span className="text-[5.5pt]">(mA)</span>
        </Td>
        <Td className="w-[4.5%] align-middle">
          U<sub>mess</sub>
          <br />
          <span className="text-[5.5pt]">(V)</span>
        </Td>
        <Td className="w-[8.5%] align-middle">
          Z<sub>s</sub> (Ω)
          <br />ή<br />I<sub>k</sub> (Α)
        </Td>
      </tr>
    </thead>
  );
}

/** Σφραγίδα, ψηφιακή υπογραφή, ονοματεπώνυμο & ημερομηνία του εγκαταστάτη. */
export function Stamp({
  lines,
  image = "",
  signatureImage = "",
}: {
  lines: string[];
  image?: string;
  signatureImage?: string;
}) {
  if (!image && !signatureImage && !lines.length) {
    return <div className="h-[16mm] w-[68mm]" />;
  }
  return (
    <div className="flex flex-col items-center justify-center gap-1">
      {(image || signatureImage) && (
        <div className="flex flex-wrap items-center justify-center gap-2">
          {image && (
            <img
              src={image}
              alt="Ψηφιακή σφραγίδα εγκαταστάτη"
              className="max-h-[68px] max-w-[190px] object-contain mix-blend-multiply"
            />
          )}
          {signatureImage && (
            <img
              src={signatureImage}
              alt="Ψηφιακή υπογραφή εγκαταστάτη"
              className="max-h-[60px] max-w-[130px] object-contain mix-blend-multiply"
            />
          )}
        </div>
      )}
      {!image && lines.length > 0 && (
        <div className="inline-block border border-[#1f3b8a] px-2 py-0.5 text-center font-bold leading-tight text-[#1f3b8a]">
          {lines.map((l, idx) => (
            <div
              key={`${idx}-${l}`}
              className={idx === 0 ? "text-[8.5pt] tracking-[0.2em]" : "text-[6pt]"}
            >
              {l}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function InstallerSignatureBlock({
  doc,
  compact = false,
}: {
  doc: ProtocolDoc;
  compact?: boolean;
}) {
  const i = doc.installer;
  const fullName = i.name.trim();
  const place = installerSeat(i.address);
  const date = doc.date.trim();

  return (
    <div className="flex h-full flex-col justify-between text-center text-[#000]">
      <div className="text-[8pt] font-bold">Ο ηλεκτρολόγος εγκαταστάτης</div>
      <div className={compact ? "my-1" : "my-[2px]"}>
        <Stamp lines={doc.stampLines} image={i.stampImage} signatureImage={i.signatureImage} />
      </div>
      {fullName ? <div className="text-[8pt] font-bold">{fullName}</div> : null}
      <div className="text-[6pt]">(Σφραγίδα, Υπογραφή)</div>
      <div className="mt-[2px] flex items-baseline justify-between gap-2 text-left text-[7.5pt]">
        <span>Τόπος: {place}</span>
        <span>Ημερ/νία ελέγχου: {date}</span>
      </div>
    </div>
  );
}

export function ProtocolDocument({
  doc,
  onOwnerRoleChange,
  onCheckKindChange,
  onNetworkChange,
  onCheckChange,
  onEarthTypeChange,
  onLabelAffixedChange,
  onConclusionChange,
  onNextCheckChange,
}: ProtocolDocumentHandlers & { doc: ProtocolDoc }) {
  const i = doc.installer;
  const [overrides, setOverrides] = useState<Record<string, MeasureOverride>>({});
  const { orientation, setOrientation } = usePrintOrientation();

  const readEditable = (key: string, base: string) => {
    const entry = overrides[key];
    return entry && entry.base === base ? entry.value : base;
  };

  const writeEditable = (key: string, base: string, value: string) => {
    setOverrides((prev) => ({
      ...prev,
      [key]: { base, value },
    }));
  };

  const passes =
    doc.conclusion === "safe"
      ? true
      : doc.conclusion === "unsafe" || doc.conclusion === "none"
        ? false
        : doc.passes;
  const conclusionText =
    doc.conclusion === "none"
      ? "δεν έχει επιλεγεί συμπέρασμα"
      : passes
        ? "ανταποκρίνεται"
        : "δεν ανταποκρίνεται";
  const safeChecked = doc.conclusion === "safe" || (doc.conclusion === "auto" && doc.passes);
  const unsafeChecked = doc.conclusion === "unsafe" || (doc.conclusion === "auto" && !doc.passes);

  const feedRcdBase = doc.feed.rcd && doc.feed.rcd !== "—" ? doc.feed.rcd : "";
  const feedRcdIdnBase = doc.feed.rcdIdn && doc.feed.rcdIdn !== "—" ? doc.feed.rcdIdn : "";
  // Περιορίζουμε τις συνολικές γραμμές πίνακα (κυκλώματα + κενές) στο OFFICIAL_TOTAL_CIRCUIT_ROWS,
  // ώστε το ύψος του πίνακα μαζί με το πλαίσιο σφραγίδας/υπογραφής να χωράει στη Σελίδα 2.
  const totalCircuitSlots = Math.min(
    doc.rows.length + Math.max(0, doc.blankRows),
    OFFICIAL_TOTAL_CIRCUIT_ROWS,
  );
  const blankRowCount = Math.max(0, totalCircuitSlots - doc.rows.length);

  const renderMeasurementRow = (row: ProtocolRow) => {
    const conductorsStr = row.conductors > 0 ? String(row.conductors) : "";
    const ampsStr = row.amps > 0 ? String(row.amps) : "";
    return (
      <tr key={row.id} className="h-[4.2mm] text-center text-[7pt] even:bg-[#fafafa]">
        <Td className="py-0 align-middle">{row.no}</Td>
        <Td className="py-0 text-left align-middle">{row.use}</Td>
        <Td className="py-0 align-middle">{row.cableType}</Td>
        <Td className="py-0 align-middle">{conductorsStr}</Td>
        <Td className="py-0 align-middle">{row.section}</Td>
        <Td className="p-0 align-middle">
          <EditableCellInput
            ariaLabel={`Riso με καταναλώσεις γραμμή ${row.no}`}
            value={readEditable(`${row.id}:risoLoad`, row.risoLoad)}
            onChange={(v) => writeEditable(`${row.id}:risoLoad`, row.risoLoad, v)}
          />
        </Td>
        <Td className="p-0 align-middle">
          <EditableCellInput
            ariaLabel={`Riso χωρίς καταναλώσεις γραμμή ${row.no}`}
            value={readEditable(`${row.id}:riso`, row.riso)}
            onChange={(v) => writeEditable(`${row.id}:riso`, row.riso, v)}
          />
        </Td>
        <Td className="whitespace-nowrap py-0 align-middle text-[6.5pt]">{row.kind}</Td>
        <Td className="py-0 align-middle">{ampsStr}</Td>
        <Td className="p-0 align-middle">
          <EditableCellInput
            ariaLabel={`ΔΔΡ In και τύπος γραμμή ${row.no}`}
            value={readEditable(`${row.id}:rcd`, "")}
            onChange={(v) => writeEditable(`${row.id}:rcd`, "", v)}
          />
        </Td>
        <Td className="p-0 align-middle">
          <EditableCellInput
            ariaLabel={`IΔN mA γραμμή ${row.no}`}
            value={readEditable(`${row.id}:rcdIdn`, "")}
            onChange={(v) => writeEditable(`${row.id}:rcdIdn`, "", v)}
          />
        </Td>
        <Td className="p-0 align-middle">
          <EditableCellInput
            ariaLabel={`Imess mA γραμμή ${row.no}`}
            value={readEditable(`${row.id}:imess`, row.imess)}
            onChange={(v) => writeEditable(`${row.id}:imess`, row.imess, v)}
          />
        </Td>
        <Td className="p-0 align-middle">
          <EditableCellInput
            ariaLabel={`Umess V γραμμή ${row.no}`}
            value={readEditable(`${row.id}:umess`, row.umess)}
            onChange={(v) => writeEditable(`${row.id}:umess`, row.umess, v)}
          />
        </Td>
        <Td className="p-0 align-middle">
          <EditableCellInput
            ariaLabel={`Zs Ω ή Ik A γραμμή ${row.no}`}
            value={readEditable(`${row.id}:zs`, typicalZs(row.amps, row.zs))}
            onChange={(v) => writeEditable(`${row.id}:zs`, typicalZs(row.amps, row.zs), v)}
          />
        </Td>
      </tr>
    );
  };

  return (
    <div className="space-y-6 print:space-y-0">
      <PrintOrientationStyle orientation={orientation} />
      <div className="flex justify-end print:hidden">
        <PrintOrientationToggle value={orientation} onChange={setOrientation} />
      </div>
      <style>{`
        .protokollo-sheet,
        .protokollo-sheet * {
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }
        .protokollo-sheet table,
        .protokollo-sheet td,
        .protokollo-sheet th {
          border: 1px solid #000 !important;
          border-collapse: collapse;
        }
        /* Οθόνη: τα συμπληρώσιμα πεδία φαίνονται με διακριτικό υπόβαθρο ώστε να είναι
           προφανές ποια κελιά συμπληρώνονται (υπολογιστής & tablet). */
        .protokollo-sheet .protocol-field {
          background-color: #eef3ff;
          border-radius: 2px;
          transition: background-color 120ms ease;
        }
        .protokollo-sheet .protocol-field:hover {
          background-color: #e2ebff;
        }
        .protokollo-sheet .protocol-field:focus {
          background-color: #d7e5ff;
        }
        .protokollo-sheet button.protocol-mark {
          border-radius: 2px;
          transition: background-color 120ms ease;
        }
        @media screen {
          .protokollo-sheet button.protocol-mark:hover,
          .protokollo-sheet button.protocol-mark:focus-visible {
            background-color: #e2ebff;
          }
        }
        @media print {
          /* Τα επεξεργάσιμα κελιά τυπώνονται σαν καθαρό χαρτί: χωρίς περίγραμμα ή φόντο. */
          .protokollo-sheet input,
          .protokollo-sheet textarea,
          .protokollo-sheet select,
          .protokollo-sheet .protocol-mark {
            -webkit-appearance: none !important;
            appearance: none !important;
            border: 0 !important;
            background: transparent !important;
            box-shadow: none !important;
            outline: none !important;
            color: #000 !important;
          }
          /* Στην εκτύπωση τυπώνεται μόνο η επιλεγμένη επιλογή (ΝΑΙ / ΟΧΙ / Δ.Α.). */
          .protokollo-sheet .protocol-choice[aria-pressed="false"] {
            display: none !important;
          }
          /* Τα συμπληρώσιμα πεδία δεν έχουν φόντο στην εκτύπωση (καθαρό χαρτί). */
          .protokollo-sheet .protocol-field {
            background-color: transparent !important;
          }
        }
      `}</style>

      {/* ==================== ΣΕΛΙΔΕΣ ΠΡΩΤΟΚΟΛΛΟΥ (οριζόντια κύλιση σε κινητό) ==================== */}
      <div className="w-full overflow-x-auto pb-2 print:overflow-visible print:pb-0">
        <div className="min-w-[210mm] space-y-6 print:min-w-0 print:space-y-0">
      {/* ==================== ΣΕΛΙΔΑ 1 ==================== */}
      <Page page={1} protocolNo={doc.protocolNo}>
        {/* Πλαίσιο 1: Στοιχεία Πρωτοκόλλου, Ιδιοκτήτη, Παροχής, Εγκαταστάτη */}
        <table className={`${TABLE_CLS} table-fixed`}>
          <tbody>
            <tr className="h-[13mm]">
              <Td className="w-[33%] bg-[#f2f2f2] print:bg-[#f2f2f2]">
                {/* Μονογραμμική στοίχιση σε όλο το πλάτος του κελιού: "Πρωτόκολλο ελέγχου Νο. ..." */}
                <div className="flex w-full flex-wrap items-baseline gap-x-1 leading-tight">
                  <span className="whitespace-nowrap text-[7pt] font-bold">Πρωτόκολλο ελέγχου Νο.</span>
                  <span className="text-[8.5pt] font-bold">{doc.protocolNo.trim() || "—"}</span>
                </div>
                <FitText
                  text="με βάση την κείμενη νομοθεσία"
                  baseSize={7}
                  minSize={5.5}
                  className="text-[7pt] italic"
                />
              </Td>
              <Td className="w-[37%] text-center">
                <div className="text-[8.5pt] font-bold">
                  <span className="whitespace-nowrap">
                    Ιδιοκτήτης{" "}
                    {box(doc.ownerRole === "owner", "Ιδιοκτήτης", () =>
                      onOwnerRoleChange(doc.ownerRole === "owner" ? "none" : "owner"),
                    )}
                  </span>{" "}
                  &nbsp;&nbsp;{" "}
                  <span className="whitespace-nowrap">
                    Καταναλωτής{" "}
                    {box(doc.ownerRole === "consumer", "Καταναλωτής", () =>
                      onOwnerRoleChange(doc.ownerRole === "consumer" ? "none" : "consumer"),
                    )}
                  </span>
                </div>
                <div className="mt-1 min-h-[1.2em] text-[8.5pt] font-bold">{doc.owner.trim()}</div>
              </Td>
              <Td className="w-[30%] text-[7.5pt] leading-[1.3]">
                <div>
                  <b>Αρ. παροχής:</b> {doc.supplyNo.trim()}
                </div>
                <div>
                  <b>Διεύθυνση:</b> {doc.address.trim()}
                </div>
                <div className="pl-10">{doc.cityLine.trim()}</div>
              </Td>
            </tr>

            <tr>
              <Td rowSpan={2} className="w-[33%] text-[7.5pt] leading-[1.35]">
                <div>
                  <b>Αρχικός έλεγχος (*)</b>{" "}
                  {box(doc.checkKind === "initial", "Αρχικός έλεγχος", () =>
                    onCheckKindChange(doc.checkKind === "initial" ? "none" : "initial"),
                  )}
                </div>
                <div>
                  <b>Τακτικός επανέλεγχος</b>{" "}
                  {box(doc.checkKind === "periodic", "Τακτικός επανέλεγχος", () =>
                    onCheckKindChange(doc.checkKind === "periodic" ? "none" : "periodic"),
                  )}
                </div>
                <div>
                  <b>Έκτακτος έλεγχος</b>{" "}
                  {box(doc.checkKind === "extraordinary", "Έκτακτος έλεγχος", () =>
                    onCheckKindChange(doc.checkKind === "extraordinary" ? "none" : "extraordinary"),
                  )}
                </div>
                <div className="mt-[2px]">
                  <b>
                    <i>Αιτία έκτακτου ελέγχου</i>:
                  </b>
                </div>
                <div className="min-h-[2.2em] text-[7pt]">
                  <i>(προσδιορίστε)</i> {doc.extraReason.trim()}
                </div>
                <div className="text-[6pt]">
                  (<b>*</b>) Με τους περιορισμούς της παραγράφου 5 του άρθρου 6
                </div>
              </Td>

              <Td className="text-center align-top">
                <div className="text-[9pt] font-bold">Ηλεκτρολόγος εγκαταστάτης</div>
                <div className="mt-3 min-h-[1.2em] text-[9pt] font-bold">{i.name.trim()}</div>
              </Td>

              <Td className="align-top text-[7.5pt] leading-[1.35]">
                <div>Αριθμός Αδείας {i.licenseNo.trim()}</div>
                <div>Βεβ. Αναγγελίας {i.announcementNo.trim()}</div>
                <div>
                  <b>Κατηγορία:</b> {i.category.trim()}
                </div>
                <div>
                  <b>Ειδικότητα:</b> {i.specialty.trim()}
                </div>
              </Td>
            </tr>

            <tr>
              <Td colSpan={2} className="py-[3px] text-[8.5pt]">
                <b>Κατηγορία εγκατάστασης:</b> &nbsp;
                <b>{doc.installCategory.trim()}</b> &nbsp;&nbsp; Κωδ.{" "}
                <b>{doc.installCode.trim()}</b>
              </Td>
            </tr>

            <tr>
              <Td className="py-[3px] text-[8.5pt]">
                Ονομαστική τάση: &nbsp; {doc.voltage.trim()} (V)
              </Td>
              <Td colSpan={2} className="py-[3px] text-[7.5pt]">
                <span className="mr-2 text-[8pt]">Δίκτυο τροφοδοσίας:</span>
                <span className="mr-2 whitespace-nowrap">
                  TT -Σύστημα{" "}
                  {box(doc.network === "TT", "TT", () =>
                    onNetworkChange(doc.network === "TT" ? "none" : "TT"),
                  )}
                </span>
                <span className="mr-2 whitespace-nowrap">
                  TN-S -Σύστημα{" "}
                  {box(doc.network === "TNS", "TN-S", () =>
                    onNetworkChange(doc.network === "TNS" ? "none" : "TNS"),
                  )}
                </span>
                <span className="mr-2 whitespace-nowrap">
                  TN-C-S -Σύστημα{" "}
                  {box(doc.network === "TNCS", "TN-C-S", () =>
                    onNetworkChange(doc.network === "TNCS" ? "none" : "TNCS"),
                  )}
                </span>
                <span className="whitespace-nowrap">
                  IT-Σύστημα{" "}
                  {box(doc.network === "IT", "IT", () =>
                    onNetworkChange(doc.network === "IT" ? "none" : "IT"),
                  )}
                </span>
              </Td>
            </tr>
          </tbody>
        </table>

        {/* Πλαίσιο 2: 1. Οπτικός έλεγχος & 2. Δοκιμές */}
        <VisualChecksTable
          checks={doc.visualChecks}
          remarks={readEditable("remarksVisual", doc.remarksVisual)}
          onRemarksChange={(v) => writeEditable("remarksVisual", doc.remarksVisual, v)}
          onCheckChange={onCheckChange}
        />
        <TestChecksTable checks={doc.testChecks} onCheckChange={onCheckChange} />

        {/* Πλαίσιο 3: 3. Πρωτόκολλο Ελέγχου & Γείωση */}
        <table className={`${TABLE_CLS} table-fixed border-t-0`}>
          <tbody>
            <tr>
              <Td colSpan={2} className={`w-[33.33%] border-t-0 ${SECTION_BAR_CLS}`}>
                3. Πρωτόκολλο Ελέγχου
              </Td>
              <Td rowSpan={3} className="w-[66.67%] border-t-0 text-[7.5pt]">
                <div className="flex min-h-[8.5mm] items-start gap-1">
                  <b className="whitespace-nowrap">Παρατηρήσεις:</b>
                  <EditableCellTextarea
                    ariaLabel="Παρατηρήσεις μετρήσεων"
                    value={readEditable("remarksMeasure", doc.remarksMeasure)}
                    onChange={(v) => writeEditable("remarksMeasure", doc.remarksMeasure, v)}
                    className="flex-1"
                  />
                </div>
              </Td>
            </tr>
            <tr>
              <Td className={`w-[21%] ${SUBHEAD_CLS}`}>Σημείο ελέγχου</Td>
              <Td className={`w-[12.33%] text-center ${SUBHEAD_CLS}`}>Συμμόρφωση</Td>
            </tr>
            <tr>
              <Td className="w-[21%] align-middle text-[7pt] leading-[1.15]">
                3.1 Συνέχεια αγωγών γείωσης <span className="text-[5.5pt]">(άρθρο 612.2)</span>
              </Td>
              <Td className="w-[12.33%] text-center align-middle">
                {doc.measureChecks[0] ? (
                  <CheckChoices check={doc.measureChecks[0]} onCheckChange={onCheckChange} />
                ) : null}
              </Td>
            </tr>
            <tr>
              <Td colSpan={2} rowSpan={2} className="align-top text-[7pt]">
                <div className="font-bold">3.5. Αντίσταση ηλεκτροδίου γείωσης</div>
                <div className="text-[5.5pt]">(παράγραφος 612.6.2 &amp; παράρτημα Π.61-Γ)</div>
                <div className="mt-1 flex items-center justify-end gap-1 text-[9pt]">
                  <EditableCellInput
                    ariaLabel="Αντίσταση ηλεκτροδίου γείωσης (Ω)"
                    value={readEditable("earthOhms", doc.earthOhms)}
                    onChange={(v) => writeEditable("earthOhms", doc.earthOhms, v)}
                    className="w-16 text-right text-[9pt] font-bold"
                  />
                  <span>Ω</span>
                </div>
              </Td>
              <Td className="py-[2.5px] text-[7.5pt]">
                <span className="mr-2 font-bold">Είδος γείωσης:</span>
                {doc.earthTypes.map((earth) => (
                  <span key={earth.key} className="mr-3 whitespace-nowrap">
                    {earth.label}{" "}
                    {box(doc.earthType === earth.key, earth.label, () =>
                      onEarthTypeChange(doc.earthType === earth.key ? "none" : earth.key),
                    )}
                  </span>
                ))}
              </Td>
            </tr>
            <tr>
              <Td className="py-[2.5px] text-[7pt]">
                <b>Μέθοδος μέτρησης:</b> {doc.earthMethod.trim()}
              </Td>
            </tr>
          </tbody>
        </table>

        {/* Πλαίσιο 4 (Προεπισκόπηση κεφαλίδας πίνακα, παρατηρήσεις, όργανα, συστάσεις) */}
        <table className={`${TABLE_CLS} table-fixed border-t-0`}>
          <CircuitTableHead detailed />
          <tbody>
            <tr>
              <Td colSpan={14} className="bg-[#fafafa] py-[2px] text-[7.5pt] italic">
                Συμπληρώνεται σε επόμενη/ες σελίδα/ες του παρόντος πρωτοκόλλου ελέγχου.
              </Td>
            </tr>
            <tr>
              <Td colSpan={14} className="py-[2px] text-[8pt]">
                <div className="flex min-h-[6.5mm] items-start gap-1">
                  <span className="whitespace-nowrap font-bold">Παρατηρήσεις:</span>
                  <EditableCellTextarea
                    ariaLabel="Παρατηρήσεις ελέγχου"
                    value={readEditable("remarks", doc.remarks)}
                    onChange={(v) => writeEditable("remarks", doc.remarks, v)}
                    className="flex-1"
                  />
                </div>
              </Td>
            </tr>
          </tbody>
        </table>

        <table className={`${TABLE_CLS} table-fixed border-t-0 text-center text-[7pt]`}>
          <tbody>
            <tr className="bg-[#f2f2f2] font-bold">
              <Td rowSpan={2} className="w-[16%] border-t-0 bg-[#f2f2f2] align-middle text-[7.5pt] font-bold">
                Χρησιμοποιηθέντα όργανα μετρήσεων
              </Td>
              <Td className="w-[14%] border-t-0">Όργανο</Td>
              <Td className="w-[11%] border-t-0">Τύπος</Td>
              <Td className="w-[17%] border-t-0">Σειριακός αριθμός</Td>
              <Td className="w-[14%] border-t-0">Όργανο</Td>
              <Td className="w-[11%] border-t-0">Τύπος</Td>
              <Td className="w-[17%] border-t-0">Σειριακός αριθμός</Td>
            </tr>
            <tr className="h-[4.8mm]">
              <Td className="p-0 align-middle">
                <EditableCellInput
                  ariaLabel="Όργανο 1 ονομασία"
                  value={readEditable("inst1:name", i.instrumentName.trim())}
                  onChange={(v) => writeEditable("inst1:name", i.instrumentName.trim(), v)}
                />
              </Td>
              <Td className="p-0 align-middle">
                <EditableCellInput
                  ariaLabel="Όργανο 1 τύπος"
                  value={readEditable("inst1:type", i.instrumentType.trim())}
                  onChange={(v) => writeEditable("inst1:type", i.instrumentType.trim(), v)}
                />
              </Td>
              <Td className="p-0 align-middle">
                <EditableCellInput
                  ariaLabel="Όργανο 1 σειριακός αριθμός"
                  value={readEditable("inst1:serial", i.instrumentSerial.trim())}
                  onChange={(v) => writeEditable("inst1:serial", i.instrumentSerial.trim(), v)}
                />
              </Td>
              <Td className="p-0 align-middle">
                <EditableCellInput
                  ariaLabel="Όργανο 2 ονομασία"
                  value={readEditable("inst2:name", "")}
                  onChange={(v) => writeEditable("inst2:name", "", v)}
                />
              </Td>
              <Td className="p-0 align-middle">
                <EditableCellInput
                  ariaLabel="Όργανο 2 τύπος"
                  value={readEditable("inst2:type", "")}
                  onChange={(v) => writeEditable("inst2:type", "", v)}
                />
              </Td>
              <Td className="p-0 align-middle">
                <EditableCellInput
                  ariaLabel="Όργανο 2 σειριακός αριθμός"
                  value={readEditable("inst2:serial", "")}
                  onChange={(v) => writeEditable("inst2:serial", "", v)}
                />
              </Td>
            </tr>
          </tbody>
        </table>

        <table className={`${TABLE_CLS} table-fixed border-t-0 text-[7.5pt]`}>
          <tbody>
            <tr>
              <Td className="border-t-0 py-[2px]">
                <div className="min-h-[10mm]">
                  <b>Συστάσεις και υποδείξεις για αναβάθμιση του επιπέδου ασφάλειας της ΕΗΕ</b>{" "}
                  <i>( δεν αφορά σε μη συμμορφώσεις ):</i>{" "}
                  {doc.recommendations.trim() ? <span>{doc.recommendations}</span> : null}
                </div>
              </Td>
            </tr>
          </tbody>
        </table>

        {/* Πλαίσιο 5: Προσοχή / Ετικέτα / Επόμενος επανέλεγχος */}
        <table className={`${TABLE_CLS} table-fixed border-t-0 text-[6.8pt]`}>
          <tbody>
            <tr>
              <Td className="w-[35%] border-t-0 leading-[1.25]">
                <div className="font-bold underline">Π Ρ Ο Σ Ο Χ Η :</div>
                <div>
                  Τυχόν μη συμμορφώσεις που αφορούν στα ως άνω πεδία 1, 2 και 3 και διαπιστώθηκαν
                  κατά τον έλεγχο, αναφέρονται στα σχετικά πεδία παρατηρήσεων και αποκαθίστανται
                  πριν την υποβολή του παρόντος.
                </div>
              </Td>
              <Td className="w-[34%] border-t-0 align-middle leading-[1.25]">
                Επικόλληση ετικέτας ελέγχου στον κεντρικό πίνακα διανομής με αναγραφή της
                ημερομηνίας ελέγχου και της ημερομηνίας του επόμενου τακτικού επανελέγχου{" "}
                {box(doc.labelAffixed, "Επικόλληση ετικέτας ελέγχου", () =>
                  onLabelAffixedChange(!doc.labelAffixed),
                )}
              </Td>
              <Td className="w-[31%] border-t-0 bg-[#d9d9d9] text-center align-middle print:bg-[#d9d9d9]">
                <div className="text-[8pt] font-bold">
                  Διενέργεια επόμενου τακτικού επανελέγχου έως:
                </div>
                <div className="mx-auto mt-1 min-h-[5.5mm] w-4/5 border border-[#000] bg-white px-1 py-[1px]">
                  <input
                    aria-label="Ημερομηνία επόμενου τακτικού επανελέγχου"
                    value={doc.nextCheck}
                    placeholder="……/……/……"
                    onChange={(e) => onNextCheckChange(e.target.value)}
                    className="w-full bg-transparent text-center text-[8pt] font-bold text-[#000] outline-none"
                  />
                </div>
              </Td>
            </tr>
          </tbody>
        </table>

        {/* Πλαίσιο 6: Συμπέρασμα & Σφραγίδα / Υπογραφές */}
        <table className={`${TABLE_CLS} table-fixed border-t-0 text-[7.5pt]`}>
          <tbody>
            <tr>
              <Td colSpan={2} className="border-t-0 bg-[#fafafa] py-[3px] font-bold">
                Από τον διενεργηθέντα έλεγχο προκύπτει ότι η περιγραφόμενη ΕΗΕ, κατά τον χρόνο
                ελέγχου, {conclusionText} στις απαιτήσεις της κείμενης νομοθεσίας
                {" — "}
                <span className="whitespace-nowrap">
                  ΑΣΦΑΛΗΣ{" "}
                  {box(safeChecked, "Συμπέρασμα: Ασφαλής", () =>
                    onConclusionChange(safeChecked ? "none" : "safe"),
                  )}
                </span>{" "}
                <span className="whitespace-nowrap">
                  ΜΗ ΑΣΦΑΛΗΣ{" "}
                  {box(unsafeChecked, "Συμπέρασμα: Μη ασφαλής", () =>
                    onConclusionChange(unsafeChecked ? "none" : "unsafe"),
                  )}
                </span>
              </Td>
            </tr>
            <tr className="h-[34mm]">
              <Td className="w-[50%] p-[4px] align-top">
                <InstallerSignatureBlock doc={doc} />
              </Td>
              <Td className="w-[50%] p-[4px] align-top">
                <div className="flex h-full flex-col justify-between text-center">
                  <div className="text-[8pt] font-bold">
                    Ο παραλαμβάνων το πρωτόκολλο ελέγχου ιδιοκτήτης / καταναλωτής
                  </div>
                  <div className="my-1 min-h-[14mm] flex items-center justify-center text-[8pt] font-bold">
                    {doc.owner.trim()}
                  </div>
                  <div className="text-[6pt]">( Όνομα, Επώνυμο Υπογραφή )</div>
                  <div className="mt-[2px] flex items-baseline justify-between gap-2 text-left text-[7.5pt]">
                    <span>Τόπος: {doc.place.trim()}</span>
                    <span className="pr-10">Ημερ/νία: {doc.date.trim()}</span>
                  </div>
                </div>
              </Td>
            </tr>
          </tbody>
        </table>
      </Page>

      {/* ==================== ΣΕΛΙΔΑ 2 ==================== */}
      <Page page={2} protocolNo={doc.protocolNo}>
        <table className={`${TABLE_CLS} table-fixed`}>
          <CircuitTableHead />
          <tbody className="text-center text-[7pt]">
            {/* Γραμμή παροχής / ΠΙΝΑΚΑΣ */}
            <tr className="h-[4.6mm] bg-[#f2f2f2] font-bold">
              <Td className="py-0 align-middle" />
              <Td className="py-0 text-left align-middle font-bold">ΠΙΝΑΚΑΣ</Td>
              <Td className="py-0 align-middle">{doc.feed.cableType}</Td>
              <Td className="py-0 align-middle">
                {doc.feed.conductors > 0 ? doc.feed.conductors : ""}
              </Td>
              <Td className="py-0 align-middle">{doc.feed.section}</Td>
              <Td className="p-0 align-middle">
                <EditableCellInput
                  ariaLabel="Riso με καταναλώσεις ΠΙΝΑΚΑΣ"
                  value={readEditable("feed:risoLoad", "")}
                  onChange={(v) => writeEditable("feed:risoLoad", "", v)}
                />
              </Td>
              <Td className="p-0 align-middle">
                <EditableCellInput
                  ariaLabel="Riso χωρίς καταναλώσεις ΠΙΝΑΚΑΣ"
                  value={readEditable("feed:riso", "")}
                  onChange={(v) => writeEditable("feed:riso", "", v)}
                />
              </Td>
              <Td className="py-0 align-middle">{doc.feed.kind}</Td>
              <Td className="py-0 align-middle">{doc.feed.amps > 0 ? doc.feed.amps : ""}</Td>
              <Td className="p-0 align-middle">
                <EditableCellInput
                  ariaLabel="Γενικός ΔΔΡ In και τύπος"
                  value={readEditable("feed:rcd", feedRcdBase)}
                  onChange={(v) => writeEditable("feed:rcd", feedRcdBase, v)}
                />
              </Td>
              <Td className="p-0 align-middle">
                <EditableCellInput
                  ariaLabel="Γενικός ΔΔΡ IΔN mA"
                  value={readEditable("feed:rcdIdn", feedRcdIdnBase)}
                  onChange={(v) => writeEditable("feed:rcdIdn", feedRcdIdnBase, v)}
                />
              </Td>
              <Td className="p-0 align-middle">
                <EditableCellInput
                  ariaLabel="Γενικός ΔΔΡ Imess mA"
                  value={readEditable("feed:imess", "")}
                  onChange={(v) => writeEditable("feed:imess", "", v)}
                />
              </Td>
              <Td className="p-0 align-middle">
                <EditableCellInput
                  ariaLabel="Γενικός ΔΔΡ Umess V"
                  value={readEditable("feed:umess", "")}
                  onChange={(v) => writeEditable("feed:umess", "", v)}
                />
              </Td>
              <Td className="p-0 align-middle">
                <EditableCellInput
                  ariaLabel="Βρόχος σφάλματος ΠΙΝΑΚΑΣ Zs ή Ik"
                  value={readEditable("feed:zs", typicalZs(doc.feed.amps, ""))}
                  onChange={(v) => writeEditable("feed:zs", typicalZs(doc.feed.amps, ""), v)}
                />
              </Td>
            </tr>

            {/* Γραμμές κυκλωμάτων από τον πίνακα (Γ1, Γ2...) */}
            {doc.rows.map(renderMeasurementRow)}

            {/* Κενές γραμμές επίσημου εντύπου */}
            {Array.from({ length: blankRowCount }, (_, idx) => {
              const rowKey = `blank-${idx}`;
              return (
                <tr key={rowKey} className="h-[4.2mm] text-center text-[7pt] even:bg-[#fafafa]">
                  <Td className="py-0 align-middle" />
                  <Td className="p-0 text-left align-middle">
                    <EditableCellInput
                      ariaLabel={`Περιγραφή κενής γραμμής ${idx + 1}`}
                      value={readEditable(`${rowKey}:use`, "")}
                      onChange={(v) => writeEditable(`${rowKey}:use`, "", v)}
                      className="text-left"
                    />
                  </Td>
                  <Td className="p-0 align-middle">
                    <EditableCellInput
                      ariaLabel={`Τύπος καλωδίου κενής γραμμής ${idx + 1}`}
                      value={readEditable(`${rowKey}:cableType`, "")}
                      onChange={(v) => writeEditable(`${rowKey}:cableType`, "", v)}
                    />
                  </Td>
                  <Td className="p-0 align-middle">
                    <EditableCellInput
                      ariaLabel={`Αγωγοί κενής γραμμής ${idx + 1}`}
                      value={readEditable(`${rowKey}:conductors`, "")}
                      onChange={(v) => writeEditable(`${rowKey}:conductors`, "", v)}
                    />
                  </Td>
                  <Td className="p-0 align-middle">
                    <EditableCellInput
                      ariaLabel={`Διατομή κενής γραμμής ${idx + 1}`}
                      value={readEditable(`${rowKey}:section`, "")}
                      onChange={(v) => writeEditable(`${rowKey}:section`, "", v)}
                    />
                  </Td>
                  <Td className="p-0 align-middle">
                    <EditableCellInput
                      ariaLabel={`Riso με καταναλώσεις κενής γραμμής ${idx + 1}`}
                      value={readEditable(`${rowKey}:risoLoad`, "")}
                      onChange={(v) => writeEditable(`${rowKey}:risoLoad`, "", v)}
                    />
                  </Td>
                  <Td className="p-0 align-middle">
                    <EditableCellInput
                      ariaLabel={`Riso χωρίς καταναλώσεις κενής γραμμής ${idx + 1}`}
                      value={readEditable(`${rowKey}:riso`, "")}
                      onChange={(v) => writeEditable(`${rowKey}:riso`, "", v)}
                    />
                  </Td>
                  <Td className="p-0 align-middle">
                    <EditableCellInput
                      ariaLabel={`Ασφάλεια κενής γραμμής ${idx + 1}`}
                      value={readEditable(`${rowKey}:kind`, "")}
                      onChange={(v) => writeEditable(`${rowKey}:kind`, "", v)}
                    />
                  </Td>
                  <Td className="p-0 align-middle">
                    <EditableCellInput
                      ariaLabel={`In A κενής γραμμής ${idx + 1}`}
                      value={readEditable(`${rowKey}:amps`, "")}
                      onChange={(v) => writeEditable(`${rowKey}:amps`, "", v)}
                    />
                  </Td>
                  <Td className="p-0 align-middle">
                    <EditableCellInput
                      ariaLabel={`ΔΔΡ In κενής γραμμής ${idx + 1}`}
                      value={readEditable(`${rowKey}:rcd`, "")}
                      onChange={(v) => writeEditable(`${rowKey}:rcd`, "", v)}
                    />
                  </Td>
                  <Td className="p-0 align-middle">
                    <EditableCellInput
                      ariaLabel={`IΔN κενής γραμμής ${idx + 1}`}
                      value={readEditable(`${rowKey}:rcdIdn`, "")}
                      onChange={(v) => writeEditable(`${rowKey}:rcdIdn`, "", v)}
                    />
                  </Td>
                  <Td className="p-0 align-middle">
                    <EditableCellInput
                      ariaLabel={`Imess κενής γραμμής ${idx + 1}`}
                      value={readEditable(`${rowKey}:imess`, "")}
                      onChange={(v) => writeEditable(`${rowKey}:imess`, "", v)}
                    />
                  </Td>
                  <Td className="p-0 align-middle">
                    <EditableCellInput
                      ariaLabel={`Umess κενής γραμμής ${idx + 1}`}
                      value={readEditable(`${rowKey}:umess`, "")}
                      onChange={(v) => writeEditable(`${rowKey}:umess`, "", v)}
                    />
                  </Td>
                  <Td className="p-0 align-middle">
                    <EditableCellInput
                      ariaLabel={`Zs κενής γραμμής ${idx + 1}`}
                      value={readEditable(`${rowKey}:zs`, "")}
                      onChange={(v) => writeEditable(`${rowKey}:zs`, "", v)}
                    />
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {/* Κάτω πλαίσιο σφραγίδας / υπογραφής Σελίδας 2 */}
        <table className={`${TABLE_CLS} mt-1 table-fixed`}>
          <tbody>
            <tr>
              <Td className="w-[50%] p-[4px] align-top">
                <InstallerSignatureBlock doc={doc} compact />
              </Td>
              <Td className="w-[50%] p-[4px] align-top">
                <div className="flex h-full flex-col justify-between text-center text-[7.5pt]">
                  <div className="text-[8pt] font-bold">
                    Ο παραλαμβάνων το πρωτόκολλο ελέγχου ιδιοκτήτης / καταναλωτής
                  </div>
                  <div className="my-1 min-h-[14mm] flex items-center justify-center text-[8pt] font-bold">
                    {doc.owner.trim()}
                  </div>
                  <div className="text-[6pt]">( Όνομα, Επώνυμο Υπογραφή )</div>
                  <div className="mt-[2px] flex items-baseline justify-between gap-2 text-left text-[7.5pt]">
                    <span>Τόπος: {doc.place.trim()}</span>
                    <span className="pr-10">Ημερ/νία: {doc.date.trim()}</span>
                  </div>
                </div>
              </Td>
            </tr>
          </tbody>
        </table>
      </Page>
        </div>
      </div>
    </div>
  );
}
