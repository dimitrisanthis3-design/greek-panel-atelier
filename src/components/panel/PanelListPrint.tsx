// Εκτυπώσιμη «Λίστα Πίνακα (για πόρτα)»: καθαρός πίνακας Α4 με τις γραμμές Γραμμή 1, Γραμμή 2…
// (φορτίο, ασφάλεια, διατομή). Ακολουθεί τους κανόνες εκτύπωσης 1:1 (.protocol-page).
import type { PanelConfig } from "@/lib/panel";
import { circuitCode, phaseLabel } from "@/lib/panel";

const tdCls = "border border-black px-1.5 py-[4px] align-middle";

export function PanelListPrint({ cfg }: { cfg: PanelConfig }) {
  const project = cfg.project || cfg.panelName || "Ηλεκτρικός Πίνακας";
  const feed = cfg.supply === "mono" ? "Μονοφασική (1Φ)" : "Τριφασική (3Φ)";

  return (
    <section className="protocol-page mx-auto flex min-h-[297mm] w-[210mm] flex-col bg-white px-[10mm] py-[8mm] font-[Arial,Helvetica,sans-serif] text-[9pt] leading-snug text-black shadow-sheet">
      <div className="mb-3 border border-black p-2 text-center">
        <p className="text-[13pt] font-bold">ΛΙΣΤΑ ΠΙΝΑΚΑ (ΓΙΑ ΤΗΝ ΠΟΡΤΑ)</p>
        <p className="text-[8pt]">
          {project} · {feed} · Γενικός διακόπτης {cfg.mainSwitch} A ·{" "}
          {cfg.rcdEnabled ? `Ρελέ διαρροής ${cfg.rcdPoles} ${cfg.rcdAmps}A` : "Χωρίς ρελέ διαρροής"}
        </p>
      </div>

      <table className="w-full border-collapse border border-black text-[9pt]">
        <thead>
          <tr className="bg-[#f4f4f5]">
            <th className={`${tdCls} w-[16%] font-bold`}>Γραμμή</th>
            <th className={`${tdCls} w-[42%] font-bold`}>Φορτίο (περιγραφή)</th>
            <th className={`${tdCls} w-[24%] font-bold`}>Ασφάλεια</th>
            <th className={`${tdCls} w-[18%] font-bold`}>Διατομή</th>
          </tr>
        </thead>
        <tbody>
          {cfg.circuits.length === 0 ? (
            <tr>
              <td className={`${tdCls} text-center`} colSpan={4}>
                Δεν έχουν οριστεί γραμμές.
              </td>
            </tr>
          ) : (
            cfg.circuits.map((c, i) => (
              <tr key={c.id}>
                <td className={`${tdCls} font-mono font-bold`}>
                  {circuitCode(i)} — Γραμμή {i + 1}
                </td>
                <td className={tdCls}>{c.description || "—"}</td>
                <td className={tdCls}>
                  {c.amps}A · {c.curve} · {c.poles}
                  {cfg.supply === "tri" && c.poles !== "3P" ? ` · ${phaseLabel(c)}` : ""}
                </td>
                <td className={`${tdCls} font-mono`}>{c.cable} mm²</td>
              </tr>
            ))
          )}
        </tbody>
      </table>

      <table className="mt-3 w-full border-collapse border border-black text-[8.5pt]">
        <tbody>
          <tr>
            <td className={`${tdCls} w-[35%] font-bold`}>Πλήθος γραμμών</td>
            <td className={tdCls}>{cfg.circuits.length}</td>
            <td className={`${tdCls} w-[30%] font-bold`}>Πίνακας / Έργο</td>
            <td className={tdCls}>{project}</td>
          </tr>
        </tbody>
      </table>

      <p className="mt-4 text-[7.5pt] text-black/70">
        Σημείωση: τα κυκλώματα είναι σημασμένα με τα αντίστοιχα Νο (Γ1, Γ2, …) εντός του πίνακα.
        Τοποθετήστε την ετικέτα σε εμφανές σημείο εντός του πίνακα.
      </p>
    </section>
  );
}
