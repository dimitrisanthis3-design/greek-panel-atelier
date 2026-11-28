import { resolveKatagrafiData, summarizeKatagrafi } from "@/lib/katagrafi";
import { conductLabelSafe, supplyDisplayLabel } from "@/lib/yde-helpers";
import type { PanelConfig } from "@/lib/panel";
import { feedRow, nominalVoltage, stampLines } from "@/lib/protocol";
import {
  CHECK_KIND_LABELS,
  INSTALLATION_USE_CATEGORIES,
  NETWORK_LABELS,
  RECHECK_YEARS,
  grNum,
  installationUseInfo,
  nextCheckDate,
  protocolPasses,
  type Installer,
} from "@/lib/yde";

const tdCls = "border border-black px-1.5 py-[3px] align-top";
const ON = "☑";
const OFF = "☐";
const box = (checked: boolean) => (checked ? ON : OFF);
const fill = (text: string, dots = 12) => (text.trim() ? text : "…".repeat(dots));

export function YdeStampBox({
  lines,
  stampImage,
  signatureImage = "",
}: {
  lines: string[];
  stampImage: string;
  signatureImage?: string;
}) {
  if (!lines.length && !stampImage && !signatureImage) {
    return <div className="h-[22mm] w-[68mm] border border-dashed border-black/50" />;
  }
  return (
    <div className="inline-block min-w-[66mm] border border-blue-900 px-2 py-1 text-center font-bold leading-tight text-blue-900">
      {(stampImage || signatureImage) && (
        <div className="mb-0.5 flex items-center justify-center gap-2">
          {stampImage && (
            <img
              src={stampImage}
              alt="Ψηφιακή σφραγίδα εγκαταστάτη"
              className="max-h-[15mm] max-w-[38mm] object-contain mix-blend-multiply"
            />
          )}
          {signatureImage && (
            <img
              src={signatureImage}
              alt="Ψηφιακή υπογραφή εγκαταστάτη"
              className="max-h-[14mm] max-w-[28mm] object-contain mix-blend-multiply"
            />
          )}
        </div>
      )}
      {lines.map((line, index) => (
        <div
          key={`${index}-${line}`}
          className={index === 0 ? "text-[9pt] tracking-[0.2em]" : "text-[6pt]"}
        >
          {line}
        </div>
      ))}
    </div>
  );
}

/**
 * Επίσημο έντυπο: Υπεύθυνη Δήλωση Εγκαταστάτη (ΥΔΕ) κατά Ν. 4483/1965 & ΦΕΚ Β' 4654/2021.
 */
export function YdeDeclarationDocument({
  cfg,
  installer,
}: {
  cfg: PanelConfig;
  installer: Installer;
}) {
  const y = cfg.yde;
  const katSummary = summarizeKatagrafi(resolveKatagrafiData(cfg));
  const useInfo = installationUseInfo(y.installCategory);
  const recheckCat = useInfo?.category ?? "A";
  const recheckYears = useInfo?.years ?? RECHECK_YEARS;
  const nextDate = nextCheckDate(y, cfg.date);
  const cityLine = [y.city, y.postalCode ? `ΤΚ ${y.postalCode}` : ""].filter(Boolean).join(" ");
  const lines = stampLines(installer);
  const networkText = y.network !== "none" ? NETWORK_LABELS[y.network] : "—";
  const checkKindText =
    y.checkKind !== "none" ? CHECK_KIND_LABELS[y.checkKind] : "Αρχικός / Επανέλεγχος";

  return (
    <section className="protocol-page mx-auto flex min-h-[297mm] w-[210mm] flex-col bg-white px-[10mm] py-[8mm] font-[Arial,Helvetica,sans-serif] text-[8.5pt] leading-snug text-black shadow-sheet">
      <div className="mb-2 border border-black p-2 text-center">
        <p className="text-[11pt] font-bold">ΥΠΕΥΘΥΝΗ ΔΗΛΩΣΗ ΗΛΕΚΤΡΟΛΟΓΟΥ ΕΓΚΑΤΑΣΤΑΤΗ (Υ.Δ.Ε.)</p>
        <p className="text-[7.5pt]">
          (Σύμφωνα με τον Ν. 4483/1965, τον ΕΛΟΤ 60364 / HD 384 &amp; την Υ.Α. ΦΕΚ Β&apos;
          4654/2021)
        </p>
      </div>

      <table className="protocol-table mb-2 w-full border-collapse border border-black text-[8pt]">
        <tbody>
          <tr>
            <td className={`${tdCls} w-[45%]`}>
              <b>Αρ. Πρωτοκόλλου ΥΔΕ:</b> {fill(y.protocolNo, 8)}
            </td>
            <td className={`${tdCls} w-[30%]`}>
              <b>Ημερομηνία:</b> {fill(cfg.date, 6)}
            </td>
            <td className={`${tdCls} w-[25%]`}>
              <b>Τύπος:</b> {checkKindText}
            </td>
          </tr>
        </tbody>
      </table>

      {/* Στοιχεία Εγκαταστάτη */}
      <table className="protocol-table mb-2 w-full border-collapse border border-black text-[8pt]">
        <tbody>
          <tr className="bg-[#f4f4f5]">
            <td className={`${tdCls} font-bold`} colSpan={4}>
              1. ΣΤΟΙΧΕΙΑ ΑΔΕΙΟΥΧΟΥ ΗΛΕΚΤΡΟΛΟΓΟΥ ΕΓΚΑΤΑΣΤΑΤΗ
            </td>
          </tr>
          <tr>
            <td className={`${tdCls} w-[20%] font-bold`}>Ονοματεπώνυμο</td>
            <td className={`${tdCls} w-[35%]`}>{fill(installer.name, 10)}</td>
            <td className={`${tdCls} w-[18%] font-bold`}>Ειδικότητα</td>
            <td className={tdCls}>{fill(installer.specialty || installer.title, 8)}</td>
          </tr>
          <tr>
            <td className={`${tdCls} font-bold`}>Αρ. Αδείας</td>
            <td className={tdCls}>{fill(installer.licenseNo, 8)}</td>
            <td className={`${tdCls} font-bold`}>Βεβ. Αναγγελίας</td>
            <td className={tdCls}>{fill(installer.announcementNo, 8)}</td>
          </tr>
          <tr>
            <td className={`${tdCls} font-bold`}>Κατηγορία / Α.Μ.</td>
            <td className={tdCls}>
              {fill([installer.category, installer.amNo].filter(Boolean).join(" / "), 8)}
            </td>
            <td className={`${tdCls} font-bold`}>ΑΦΜ / ΔΟΥ</td>
            <td className={tdCls}>
              {fill([installer.afm, installer.doy].filter(Boolean).join(" / "), 8)}
            </td>
          </tr>
          <tr>
            <td className={`${tdCls} font-bold`}>Διεύθυνση</td>
            <td className={tdCls}>{fill(installer.address, 10)}</td>
            <td className={`${tdCls} font-bold`}>Τηλέφωνο</td>
            <td className={tdCls}>{fill(installer.phone, 8)}</td>
          </tr>
        </tbody>
      </table>

      {/* Στοιχεία Εγκατάστασης & Ιδιοκτήτη */}
      <table className="protocol-table mb-2 w-full border-collapse border border-black text-[8pt]">
        <tbody>
          <tr className="bg-[#f4f4f5]">
            <td className={`${tdCls} font-bold`} colSpan={4}>
              2. ΣΤΟΙΧΕΙΑ ΕΣΩΤΕΡΙΚΗΣ ΗΛΕΚΤΡΙΚΗΣ ΕΓΚΑΤΑΣΤΑΣΗΣ (ΕΗΕ) &amp; ΚΑΤΑΝΑΛΩΤΗ
            </td>
          </tr>
          <tr>
            <td className={`${tdCls} w-[24%] font-bold`}>Ιδιοκτήτης / Καταναλωτής</td>
            <td className={tdCls} colSpan={3}>
              Ιδιοκτήτης {box(y.ownerRole === "owner")} &nbsp;&nbsp; Καταναλωτής{" "}
              {box(y.ownerRole === "consumer")} &nbsp;—&nbsp; <b>{fill(y.owner, 14)}</b>
            </td>
          </tr>
          <tr>
            <td className={`${tdCls} font-bold`}>Διεύθυνση Εγκατάστασης</td>
            <td className={tdCls} colSpan={3}>
              {fill([y.address, cityLine].filter(Boolean).join(", "), 18)}
            </td>
          </tr>
          <tr>
            <td className={`${tdCls} font-bold`}>Αρ. Παροχής ΔΕΔΔΗΕ</td>
            <td className={tdCls}>{fill(y.supplyNo, 10)}</td>
            <td className={`${tdCls} font-bold`}>Χρήση / Κατηγορία</td>
            <td className={tdCls}>
              {y.installCategory || "—"} ({INSTALLATION_USE_CATEGORIES[recheckCat].label} / Κωδ.{" "}
              {y.installCode || "—"})
            </td>
          </tr>
          <tr>
            <td className={`${tdCls} font-bold`}>Παροχή &amp; Ονομ. Τάση</td>
            <td className={tdCls}>
              {supplyDisplayLabel(cfg.supply)} ({nominalVoltage(cfg)} V)
            </td>
            <td className={`${tdCls} font-bold`}>Σύστημα Γείωσης</td>
            <td className={tdCls}>
              {networkText} (R<sub>a</sub>: {y.earthOhms ? `${y.earthOhms} Ω` : "…… Ω"})
            </td>
          </tr>
          <tr>
            <td className={`${tdCls} font-bold`}>Εγκατεστημένη Ισχύς</td>
            <td className={`${tdCls} font-mono font-bold`}>{grNum(katSummary.installedKw)} kW</td>
            <td className={`${tdCls} font-bold`}>Απορροφώμενη Ισχύς</td>
            <td className={`${tdCls} font-mono font-bold`}>{grNum(katSummary.absorbedKw)} kW</td>
          </tr>
        </tbody>
      </table>

      {/* Κείμενο Υπεύθυνης Δήλωσης */}
      <div className="mb-2 flex-1 border border-black p-3 text-[8.5pt] leading-relaxed">
        <p className="mb-2 font-bold">3. ΔΗΛΩΣΗ ΣΥΜΜΟΡΦΩΣΗΣ &amp; ΕΛΕΓΧΟΥ</p>
        <p className="mb-2">
          Ο υπογράφων αδειούχος ηλεκτρολόγος εγκαταστάτης δηλώνω υπεύθυνα ότι η ανωτέρω
          περιγραφόμενη εσωτερική ηλεκτρική εγκατάσταση (ΕΗΕ) μελετήθηκε, κατασκευάστηκε / ελέγχθηκε
          και δοκιμάστηκε από εμένα, σύμφωνα με τις απαιτήσεις της κείμενης νομοθεσίας, του προτύπου{" "}
          <b>ΕΛΟΤ 60364 / HD 384</b> και των τεχνικών κανονισμών ασφαλείας.
        </p>
        <p className="mb-2">
          Από τον διενεργηθέντα οπτικό έλεγχο, τις δοκιμές και τις μετρήσεις διαπιστώθηκε ότι η
          εγκατάσταση <b>ανταποκρίνεται</b> στις απαιτήσεις ασφαλείας και λειτουργεί κανονικά,
          συνοδευόμενη από τα εξής επίσημα στοιχεία του φακέλου ΥΔΕ:
        </p>
        <ul className="mb-2 list-disc space-y-0.5 pl-5 text-[8pt]">
          <li>Έκθεση Παράδοσης Ηλεκτρικής Εγκατάστασης</li>
          <li>Πρωτόκολλο Ελέγχου Ηλεκτρικής Εγκατάστασης κατά ΕΛΟΤ HD 384</li>
          <li>Καταγραφή Στοιχείων Εσωτερικής Ηλεκτρικής Εγκατάστασης (ΕΗΕ)</li>
          <li>Μονογραμμικό Διάγραμμα Ηλεκτρικού Πίνακα &amp; Κάτοψη Εγκατάστασης</li>
        </ul>
        <p className="text-[8pt]">
          <b>Επόμενος τακτικός επανέλεγχος:</b> κάθε <b>{recheckYears} έτη</b> (έως{" "}
          <b>{nextDate || "……/……/……"}</b>).
        </p>
      </div>

      {/* Υπογραφές */}
      <table className="protocol-table w-full border-collapse border border-black text-[8pt]">
        <tbody>
          <tr>
            <td className={`${tdCls} h-[34mm] w-[50%] text-center`}>
              <div className="mb-1 font-bold">Ο Δηλών Ηλεκτρολόγος Εγκαταστάτης</div>
              <div className="flex justify-center">
                <YdeStampBox
                  lines={lines}
                  stampImage={installer.stampImage}
                  signatureImage={installer.signatureImage}
                />
              </div>
              <div className="mt-1 text-[7pt]">
                Τόπος: {y.city || "…………"} &nbsp; Ημερομηνία: {cfg.date || "……/……/……"}
              </div>
            </td>
            <td className={`${tdCls} h-[34mm] w-[50%] text-center`}>
              <div className="mb-1 font-bold">Ο Ιδιοκτήτης / Καταναλωτής</div>
              <div className="mt-2 text-[7.5pt] font-semibold">{y.owner || "…………………………………………"}</div>
              <div className="mt-[16mm] text-[7pt]">(Υπογραφή παραλαβής αντιγράφου ΥΔΕ)</div>
            </td>
          </tr>
        </tbody>
      </table>
    </section>
  );
}

/**
 * Επίσημο έντυπο: Έκθεση Παράδοσης Ηλεκτρικής Εγκατάστασης — Σελίδα 1 από 1.
 */
export function DeliveryReportDocument({
  cfg,
  installer,
}: {
  cfg: PanelConfig;
  installer: Installer;
}) {
  const y = cfg.yde;
  const feed = feedRow(cfg);
  const katSummary = summarizeKatagrafi(resolveKatagrafiData(cfg));
  const passes =
    y.conclusion === "safe"
      ? true
      : y.conclusion === "unsafe"
        ? false
        : protocolPasses(y, cfg.circuits, cfg.supply, cfg.rcdEnabled ? 30 : null);
  const nextDate = nextCheckDate(y, cfg.date);
  const cityLine = [y.city, y.postalCode ? `ΤΚ ${y.postalCode}` : ""].filter(Boolean).join(" ");
  const lines = stampLines(installer);

  return (
    <section className="protocol-page mx-auto flex min-h-[297mm] w-[210mm] flex-col bg-white px-[10mm] py-[8mm] font-[Arial,Helvetica,sans-serif] text-[8.5pt] leading-snug text-black shadow-sheet">
      <div className="mb-2 border border-black p-2 text-center">
        <p className="text-[11pt] font-bold">ΕΚΘΕΣΗ ΠΑΡΑΔΟΣΗΣ ΗΛΕΚΤΡΙΚΗΣ ΕΓΚΑΤΑΣΤΑΣΗΣ</p>
        <p className="text-[7.5pt]">
          (Συνοδευτικό Έντυπο Υπεύθυνης Δήλωσης Εγκαταστάτη κατά ΕΛΟΤ 60364 / ΦΕΚ Β&apos; 4654/2021
          — Σελίδα 1 από 1)
        </p>
      </div>

      <table className="protocol-table mb-2 w-full border-collapse border border-black text-[8pt]">
        <tbody>
          <tr>
            <td className={`${tdCls} w-[45%]`}>
              <b>Αρ. Πρωτοκόλλου:</b> {fill(y.protocolNo, 8)}
            </td>
            <td className={`${tdCls} w-[25%]`}>
              <b>Ημερομηνία:</b> {fill(cfg.date, 6)}
            </td>
            <td className={`${tdCls} w-[30%]`}>
              <b>Αρ. Παροχής:</b> {fill(y.supplyNo, 8)}
            </td>
          </tr>
          <tr>
            <td className={tdCls} colSpan={3}>
              <b>Παραλαμβάνων (Ιδιοκτήτης / Καταναλωτής):</b> {fill(y.owner, 14)}
            </td>
          </tr>
          <tr>
            <td className={tdCls} colSpan={3}>
              <b>Διεύθυνση Εγκατάστασης:</b>{" "}
              {fill([y.address, cityLine].filter(Boolean).join(", "), 18)}
            </td>
          </tr>
          <tr>
            <td className={tdCls} colSpan={3}>
              <b>Παραδίδων Εγκαταστάτης:</b> {fill(installer.name, 12)}{" "}
              {installer.licenseNo ? `(Αρ. Αδείας: ${installer.licenseNo})` : ""}
            </td>
          </tr>
        </tbody>
      </table>

      {/* Τεχνικά στοιχεία πίνακα & παροχής */}
      <table className="protocol-table mb-2 w-full border-collapse border border-black text-[8pt]">
        <tbody>
          <tr className="bg-[#f4f4f5]">
            <td className={`${tdCls} font-bold`} colSpan={4}>
              1. ΤΕΧΝΙΚΑ ΣΤΟΙΧΕΙΑ ΠΙΝΑΚΑ &amp; ΠΑΡΟΧΗΣ
            </td>
          </tr>
          <tr>
            <td className={`${tdCls} w-[26%] font-bold`}>Πίνακας / Έργο</td>
            <td className={`${tdCls} w-[24%]`}>{cfg.panelName || cfg.project || "—"}</td>
            <td className={`${tdCls} w-[26%] font-bold`}>Παροχή &amp; Αγωγοί</td>
            <td className={tdCls}>
              {supplyDisplayLabel(cfg.supply)} ({conductLabelSafe(cfg.supply)})
            </td>
          </tr>
          <tr>
            <td className={`${tdCls} font-bold`}>Γενικός Διακόπτης / Ασφάλεια</td>
            <td className={tdCls}>
              {cfg.mainSwitch} A / {feed.kind} {cfg.mainFuse} A
            </td>
            <td className={`${tdCls} font-bold`}>Ρελέ Διαρροής (ΔΔΡ / RCD)</td>
            <td className={tdCls}>
              {cfg.rcdEnabled ? `${feed.rcd} / ${feed.rcdIdn} mA` : "Χωρίς ΔΔΡ"}
            </td>
          </tr>
          <tr>
            <td className={`${tdCls} font-bold`}>Γραμμή Παροχής</td>
            <td className={tdCls}>
              {feed.cableType} {feed.conductors}×{feed.section} mm²
            </td>
            <td className={`${tdCls} font-bold`}>Πλήθος Κυκλωμάτων</td>
            <td className={tdCls}>{cfg.circuits.length} αναχωρήσεις</td>
          </tr>
          <tr>
            <td className={`${tdCls} font-bold`}>Εγκατεστημένη Ισχύς</td>
            <td className={`${tdCls} font-mono font-bold`}>{grNum(katSummary.installedKw)} kW</td>
            <td className={`${tdCls} font-bold`}>Απορροφώμενη Ισχύς</td>
            <td className={`${tdCls} font-mono font-bold`}>{grNum(katSummary.absorbedKw)} kW</td>
          </tr>
        </tbody>
      </table>

      {/* Παραδοθέντα στοιχεία & οδηγίες */}
      <div className="mb-2 flex-1 border border-black p-3 text-[8.5pt] leading-relaxed">
        <p className="mb-2 font-bold">2. ΠΑΡΑΔΟΘΕΝΤΑ ΣΤΟΙΧΕΙΑ &amp; ΟΔΗΓΙΕΣ ΑΣΦΑΛΟΥΣ ΧΡΗΣΗΣ</p>
        <p className="mb-2">
          Η ηλεκτρική εγκατάσταση παραδίδεται στον Ιδιοκτήτη / Καταναλωτή σε πλήρη λειτουργική
          ετοιμότητα, έχοντας υποβληθεί στους προβλεπόμενους ελέγχους ασφαλείας (Συμπέρασμα:{" "}
          <b>{passes ? "ΑΣΦΑΛΗΣ" : "ΜΗ ΑΣΦΑΛΗΣ"}</b>). Μαζί με την παρούσα έκθεση παραδόθηκαν:
        </p>
        <ul className="mb-3 list-disc space-y-1 pl-5 text-[8pt]">
          <li>Υπεύθυνη Δήλωση Εγκαταστάτη (ΥΔΕ) &amp; Πρωτόκολλο Ελέγχου κατά ΕΛΟΤ HD 384</li>
          <li>Καταγραφή Στοιχείων Εσωτερικής Ηλεκτρικής Εγκατάστασης (ΕΗΕ)</li>
          <li>Μονογραμμικό Διάγραμμα και σήμανση κυκλωμάτων εντός του ηλεκτρικού πίνακα</li>
          <li>Κάτοψη ηλεκτρολογικών σημείων εγκατάστασης (IEC 60617)</li>
        </ul>
        <p className="mb-1.5 font-bold text-[8pt]">Οδηγίες προς τον χρήστη:</p>
        <ul className="mb-2 list-disc space-y-1 pl-5 text-[8pt]">
          <li>
            Περιοδικός έλεγχος λειτουργίας του ΔΔΡ (RCD) μέσω του πλήκτρου <b>TEST</b> τουλάχιστον
            μία φορά ανά 6 μήνες.
          </li>
          <li>
            Απαγορεύεται κάθε επέμβαση στον ηλεκτρικό πίνακα ή σε γραμμές από μη αδειούχο
            ηλεκτρολόγο.
          </li>
          <li>
            Επόμενος τακτικός επανέλεγχος εγκατάστασης: <b>{nextDate || "……/……/……"}</b>.
          </li>
        </ul>
        {(y.remarks || y.recommendations) && (
          <div className="mt-2 border-t border-black pt-1.5 text-[8pt]">
            <b>Παρατηρήσεις / Συστάσεις:</b>{" "}
            {[y.remarks, y.recommendations].filter(Boolean).join(" — ")}
          </div>
        )}
      </div>

      {/* Διπλό πλαίσιο υπογραφών */}
      <table className="protocol-table w-full border-collapse border border-black text-[8pt]">
        <tbody>
          <tr>
            <td className={`${tdCls} h-[34mm] w-[50%] text-center`}>
              <div className="mb-1 font-bold">Ο Παραδίδων Ηλεκτρολόγος Εγκαταστάτης</div>
              <div className="flex justify-center">
                <YdeStampBox
                  lines={lines}
                  stampImage={installer.stampImage}
                  signatureImage={installer.signatureImage}
                />
              </div>
              <div className="mt-1 text-[7pt]">
                Τόπος: {y.city || "…………"} &nbsp; Ημερομηνία: {cfg.date || "……/……/……"}
              </div>
            </td>
            <td className={`${tdCls} h-[34mm] w-[50%] text-center`}>
              <div className="mb-1 font-bold">Ο Παραλαμβάνων Ιδιοκτήτης / Καταναλωτής</div>
              <div className="mt-2 text-[7.5pt] font-semibold">{y.owner || "…………………………………………"}</div>
              <div className="mt-[16mm] text-[7pt]">
                Τόπος: {y.city || "…………"} &nbsp; Ημερομηνία: {cfg.date || "……/……/……"}
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </section>
  );
}
