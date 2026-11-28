import { Trash2 } from "lucide-react";
import {
  KATAGRAFI_ROW_SPECS,
  resolveKatagrafiData,
  summarizeKatagrafi,
  type KatagrafiData,
  type KatagrafiRowKey,
} from "@/lib/katagrafi";
import type { PanelConfig } from "@/lib/panel";
import { stampLines } from "@/lib/protocol";
import {
  INSTALLATION_USE_CATEGORIES,
  grNum,
  installationUseInfo,
  round2,
  type Installer,
} from "@/lib/yde";
import { YdeStampBox } from "./YdeFolderDocuments";

const tdCls = "border border-black px-1.5 py-[2px] align-middle";
const thCls = "border border-black px-1 py-[3px] text-center font-bold align-middle bg-[#f4f4f5]";

interface KatagrafiDocumentProps {
  cfg: PanelConfig;
  installer: Installer;
  onChangeData?: (next: KatagrafiData) => void;
  readOnly?: boolean;
}

export function KatagrafiDocument({
  cfg,
  installer,
  onChangeData,
  readOnly = false,
}: KatagrafiDocumentProps) {
  const data = resolveKatagrafiData(cfg);
  const summary = summarizeKatagrafi(data);
  const y = cfg.yde;
  const useInfo = installationUseInfo(y.installCategory);
  const categoryLetter = useInfo?.category ?? "A";
  const categoryLabel = INSTALLATION_USE_CATEGORIES[categoryLetter].label;
  const cityLine = [y.city, y.postalCode ? `ΤΚ ${y.postalCode}` : ""].filter(Boolean).join(" ");
  const feedConductors = cfg.supply === "mono" ? 3 : 5;
  const roleLabel =
    y.ownerRole === "owner"
      ? "Ιδιοκτήτης"
      : y.ownerRole === "consumer"
        ? "Καταναλωτής"
        : "Ιδιοκτήτης / Καταναλωτής";

  const editable = !readOnly && Boolean(onChangeData);

  const updateRoomName = (roomId: string, name: string) => {
    if (!onChangeData) return;
    onChangeData({
      ...data,
      rooms: data.rooms.map((r) => (r.id === roomId ? { ...r, name } : r)),
    });
  };

  const removeRoom = (roomId: string) => {
    if (!onChangeData || data.rooms.length <= 1) return;
    const rooms = data.rooms.filter((r) => r.id !== roomId);
    const rows = data.rows.map((row) => {
      const nextCounts = { ...row.counts };
      delete nextCounts[roomId];
      return { ...row, counts: nextCounts };
    });
    onChangeData({ rooms, rows });
  };

  const updateCellCount = (rowKey: KatagrafiRowKey, roomId: string, rawVal: string) => {
    if (!onChangeData) return;
    const parsed =
      rawVal.trim() === "" ? 0 : Math.max(0, Math.min(999, Math.round(Number(rawVal) || 0)));
    onChangeData({
      ...data,
      rows: data.rows.map((row) =>
        row.key === rowKey ? { ...row, counts: { ...row.counts, [roomId]: parsed } } : row,
      ),
    });
  };

  const updateFactor = (rowKey: KatagrafiRowKey, rawVal: string) => {
    if (!onChangeData) return;
    const parsed = Math.max(0, Math.min(1, round2(Number(rawVal.replace(",", ".")) || 0)));
    onChangeData({
      ...data,
      rows: data.rows.map((row) => (row.key === rowKey ? { ...row, factor: parsed } : row)),
    });
  };

  const lines = stampLines(installer);

  return (
    <section className="protocol-page mx-auto flex min-h-[297mm] w-[210mm] flex-col bg-white px-[9mm] py-[7mm] font-[Arial,Helvetica,sans-serif] text-[8pt] leading-tight text-black shadow-sheet">
      <p className="mb-1.5 flex items-baseline gap-2 text-[9.5pt] font-bold">
        <span className="flex-1 text-center">
          Καταγραφή Στοιχείων Εσωτερικής Ηλεκτρικής Εγκατάστασης (ΕΗΕ)
        </span>
        <span className="whitespace-nowrap text-[7pt] font-normal">Σελίδα 1 από 1</span>
      </p>

      {/* Πάνω πλαίσιο στοιχείων */}
      <table className="protocol-table mb-2 w-full border-collapse border border-black text-[7.5pt]">
        <tbody>
          <tr>
            <td className={`${tdCls} w-[34%]`}>
              <b>Α/Α Καταχώρησης:</b> {y.protocolNo || "…………………"}
            </td>
            <td className={`${tdCls} w-[42%]`}>
              <b>Κατηγορία &amp; Κωδικός:</b> {categoryLabel} ({categoryLetter}) —{" "}
              {y.installCategory || "—"} | Κωδ. <b>{y.installCode || "—"}</b>
            </td>
            <td className={`${tdCls} w-[24%]`}>
              <b>Ημερομηνία:</b> {cfg.date || "……/……/……"}
            </td>
          </tr>
          <tr>
            <td className={tdCls} colSpan={2}>
              <b>{roleLabel}:</b> {y.owner || "……………………………………"}
            </td>
            <td className={tdCls}>
              <b>Αρ. Παροχής ΔΕΔΔΗΕ:</b> {y.supplyNo || "……………"}
            </td>
          </tr>
          <tr>
            <td className={tdCls} colSpan={2}>
              <b>Ηλεκτρολόγος Εγκαταστάτης:</b> {installer.name || "…………………………"}{" "}
              {installer.licenseNo ? `(Αρ. Αδείας: ${installer.licenseNo})` : ""}
            </td>
            <td className={tdCls}>
              <b>Διατομή &amp; Ασφάλεια Παροχής:</b> {feedConductors}×
              {y.feedSection.replace(".", ",")} mm² ({y.feedCableType}) / {cfg.mainFuse} A
            </td>
          </tr>
          <tr>
            <td className={tdCls} colSpan={3}>
              <b>Διεύθυνση Εγκατάστασης:</b>{" "}
              {[y.address, cityLine].filter(Boolean).join(", ") || "……………………………………………………"}
            </td>
          </tr>
        </tbody>
      </table>

      {/* Κεντρικός πίνακας καταγραφής ανά χώρο */}
      <div className="min-h-0 flex-1">
        <table className="protocol-table w-full border-collapse border border-black text-[7.5pt]">
          <thead>
            <tr>
              <th className={`${thCls} w-[26%] text-left`}>Είδος Φορτίου / Στοιχείο</th>
              {data.rooms.map((rm) => (
                <th key={rm.id} className={`${thCls} min-w-[44px]`}>
                  {editable ? (
                    <div className="flex items-center justify-center gap-0.5">
                      <input
                        type="text"
                        aria-label={`Όνομα χώρου ${rm.name}`}
                        value={rm.name}
                        onChange={(e) => updateRoomName(rm.id, e.target.value)}
                        className="w-full border-0 bg-transparent p-0 text-center text-[7pt] font-bold text-black focus:bg-blue-50 focus:outline-none print:bg-transparent"
                      />
                      {data.rooms.length > 1 && (
                        <button
                          type="button"
                          title="Αφαίρεση στήλης χώρου"
                          aria-label={`Αφαίρεση χώρου ${rm.name}`}
                          onClick={() => removeRoom(rm.id)}
                          className="shrink-0 text-slate-400 hover:text-red-600 print:hidden"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  ) : (
                    <span>{rm.name}</span>
                  )}
                </th>
              ))}
              <th className={`${thCls} w-[7%]`}>ΣΥΝΟΛΟ</th>
              <th className={`${thCls} w-[9%]`}>ΣΥΝΤΕΛΕΣΤΗΣ</th>
              <th className={`${thCls} w-[9%]`}>ΙΣΧΥΣ (kW)</th>
            </tr>
          </thead>
          <tbody>
            {KATAGRAFI_ROW_SPECS.map((spec) => {
              const rowState = data.rows.find((r) => r.key === spec.key) ?? {
                key: spec.key,
                counts: {},
                unitKw: spec.defaultUnitKw,
                factor: spec.defaultFactor,
              };
              const tot = summary.rowTotals[spec.key];
              return (
                <tr key={spec.key} className="h-[6.4mm]">
                  <td className={`${tdCls} font-medium`}>
                    <span>{spec.label}</span>
                    {spec.hasPower && rowState.unitKw > 0 && spec.key !== "sockets" && (
                      <span className="ml-1 text-[6.5pt] text-slate-600">
                        ({grNum(rowState.unitKw)} kW)
                      </span>
                    )}
                  </td>
                  {data.rooms.map((rm) => {
                    const count = rowState.counts[rm.id] ?? 0;
                    return (
                      <td key={rm.id} className={`${tdCls} text-center`}>
                        {editable ? (
                          <input
                            type="number"
                            min={0}
                            aria-label={`${spec.label} - ${rm.name}`}
                            value={count === 0 ? "" : count}
                            placeholder="0"
                            onChange={(e) => updateCellCount(spec.key, rm.id, e.target.value)}
                            className="w-full border-0 bg-transparent p-0 text-center font-mono text-[7.5pt] text-black placeholder:text-slate-300 focus:bg-blue-50 focus:outline-none print:bg-transparent print:placeholder:text-transparent"
                          />
                        ) : (
                          <span>{count > 0 ? count : ""}</span>
                        )}
                      </td>
                    );
                  })}
                  <td className={`${tdCls} bg-[#fafafa] text-center font-bold`}>
                    {tot.qty > 0 ? tot.qty : "0"}
                  </td>
                  <td className={`${tdCls} text-center`}>
                    {spec.hasPower ? (
                      editable ? (
                        <input
                          type="number"
                          min={0}
                          max={1}
                          step={0.05}
                          aria-label={`Συντελεστής ${spec.label}`}
                          value={rowState.factor}
                          onChange={(e) => updateFactor(spec.key, e.target.value)}
                          className="w-full border-0 bg-transparent p-0 text-center font-mono text-[7.5pt] text-black focus:bg-blue-50 focus:outline-none print:bg-transparent"
                        />
                      ) : (
                        <span>{grNum(rowState.factor)}</span>
                      )
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className={`${tdCls} bg-[#fafafa] text-right font-mono font-semibold`}>
                    {spec.hasPower ? grNum(tot.absorbedKw) : "—"}
                  </td>
                </tr>
              );
            })}
            <tr className="h-[6.5mm] bg-[#f4f4f5] font-bold">
              <td className={tdCls} colSpan={data.rooms.length + 3}>
                ΣΥΝΟΛΙΚΗ ΑΠΟΡΡΟΦΩΜΕΝΗ ΙΣΧΥΣ ΦΟΡΤΙΩΝ (kW)
              </td>
              <td className={`${tdCls} text-right font-mono text-[8.5pt]`}>
                {grNum(summary.absorbedKw)}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Κάτω πλαίσιο: Εγκατεστημένη & Απορροφώμενη Ισχύς + Υπογραφές */}
      <table className="protocol-table mt-2 w-full border-collapse border border-black text-[8pt]">
        <tbody>
          <tr className="bg-[#f4f4f5]">
            <td className={`${tdCls} w-[50%] py-1.5`}>
              <b>Εγκατεστημένη ισχύς (kW):</b>{" "}
              <span className="font-mono text-[9pt] font-bold">
                {grNum(summary.installedKw)} kW
              </span>
            </td>
            <td className={`${tdCls} w-[50%] py-1.5`}>
              <b>Συνολική απορροφώμενη ισχύς (kW):</b>{" "}
              <span className="font-mono text-[9pt] font-bold">{grNum(summary.absorbedKw)} kW</span>
            </td>
          </tr>
          <tr>
            <td className={`${tdCls} h-[34mm] w-[50%] text-center align-top`}>
              <div className="mb-1 font-bold">Σφραγίδα - Υπογραφή εγκαταστάτη</div>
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
            <td className={`${tdCls} h-[34mm] w-[50%] text-center align-top`}>
              <div className="mb-1 font-bold">Υπογραφή Ιδιοκτήτη</div>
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
