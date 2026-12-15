import { Loader2, Sparkles } from "lucide-react";
import { useRef, useState, type ChangeEvent } from "react";
import { toast } from "sonner";
import {
  PrintOrientationStyle,
  PrintOrientationToggle,
  usePrintOrientation,
} from "@/components/panel/print-orientation";
import { resolveKatagrafiData, type KatagrafiData, type KatagrafiRowKey } from "@/lib/katagrafi";
import type { PanelConfig } from "@/lib/panel";
import { stampLines } from "@/lib/protocol";
import { floorplanToKatagrafi, scanFloorplan } from "@/lib/scan-floorplan";
import {
  INSTALLATION_USE_CATEGORIES,
  grNum,
  installationUseInfo,
  round2,
  type Installer,
} from "@/lib/yde";

interface KatagrafiDocumentProps {
  cfg: PanelConfig;
  installer: Installer;
  onChangeData?: (next: KatagrafiData) => void;
  readOnly?: boolean;
}

interface KatagrafiTableRowDef {
  id: string;
  label: string;
  sublabel?: string;
  group: "equipment" | "appliances" | "lights";
  isSubRow?: boolean;
  standardKey?: KatagrafiRowKey;
  defaultUnitKw: number;
  hasPower: boolean;
  powerCategory?: "appliances" | "machinery";
  isCustom?: boolean;
}

// Προεπιλεγμένα ονόματα χώρων (επεξεργάσιμα με ένα κλικ στην κεφαλίδα κάθε στήλης).
const AUTHENTIC_DEFAULT_ROOM_NAMES = [
  "Σαλόνι",
  "Κουζίνα",
  "Υ/Δ 1",
  "Υ/Δ 2",
  "Λουτρό",
  "WC",
  "Χωλ",
  "Μπαλκόνι",
  "Λοιποί",
];

// Πλήρης λίστα 24 γραμμών ακριβώς όπως στο αυθεντικό πρότυπο templates/katagrafi.htm
const TABLE_ROW_DEFS: KatagrafiTableRowDef[] = [
  // Ομάδα 1: Ηλεκτρικός εξοπλισμός (14 γραμμές)
  {
    id: "panel_board",
    label: "Πίνακας διανομής",
    group: "equipment",
    defaultUnitKw: 0,
    hasPower: false,
  },
  {
    id: "switches",
    label: "Διακόπτης απλός",
    group: "equipment",
    standardKey: "switches",
    defaultUnitKw: 0,
    hasPower: false,
  },
  {
    id: "switches_ip65",
    label: "Στεγανός Διακόπτης IP65 (*)",
    group: "equipment",
    standardKey: "switch_ip65",
    defaultUnitKw: 0,
    hasPower: false,
  },
  {
    id: "switches_double",
    label: "Διακόπτης διπλός",
    group: "equipment",
    standardKey: "switches_double",
    defaultUnitKw: 0,
    hasPower: false,
  },
  {
    id: "switches_2way",
    label: "Διακόπτης αλλε -ρετούρ ακραίος",
    group: "equipment",
    standardKey: "switches_2way",
    defaultUnitKw: 0,
    hasPower: false,
  },
  {
    id: "switches_comm",
    label: "Διακόπτης κομμυτατέρ",
    group: "equipment",
    defaultUnitKw: 0,
    hasPower: false,
  },
  {
    id: "dimmer",
    label: "Ρυθμιστής έντασης φωτισμού",
    group: "equipment",
    defaultUnitKw: 0,
    hasPower: false,
  },
  {
    id: "shutters",
    label: "Διακόπτης ρολλων",
    group: "equipment",
    defaultUnitKw: 0,
    hasPower: false,
  },
  {
    id: "motion",
    label: "Ανιχνευτής κίνησης",
    group: "equipment",
    defaultUnitKw: 0,
    hasPower: false,
  },
  {
    id: "sockets_single",
    label: "Πρίζα σούκο",
    sublabel: "μονή",
    group: "equipment",
    standardKey: "sockets",
    defaultUnitKw: 0.2,
    hasPower: true,
    powerCategory: "appliances",
  },
  {
    id: "sockets_double",
    label: "Πρίζα σούκο",
    sublabel: "διπλή",
    group: "equipment",
    isSubRow: true,
    defaultUnitKw: 0.4,
    hasPower: true,
    powerCategory: "appliances",
  },
  {
    id: "sockets_triple",
    label: "Πρίζα σούκο",
    sublabel: "τριπλή",
    group: "equipment",
    isSubRow: true,
    standardKey: "sockets_heavy",
    defaultUnitKw: 2.0,
    hasPower: true,
    powerCategory: "appliances",
  },
  {
    id: "thermostat",
    label: "Θερμοστάτης χώρου",
    group: "equipment",
    defaultUnitKw: 0,
    hasPower: false,
  },
  {
    id: "custom_1",
    label: "………………..….",
    group: "equipment",
    defaultUnitKw: 0,
    hasPower: false,
    isCustom: true,
  },
  {
    id: "custom_2",
    label: "…………………",
    group: "equipment",
    defaultUnitKw: 0,
    hasPower: false,
    isCustom: true,
  },

  // Ομάδα 2: Σταθερές ηλεκτρικές συσκευές και ηλ. μηχανήματα (7 γραμμές)
  {
    id: "cooker",
    label: "Κουζίνα",
    group: "appliances",
    standardKey: "cooker",
    defaultUnitKw: 6.5,
    hasPower: true,
    powerCategory: "machinery",
  },
  {
    id: "heater",
    label: "Δοχείο ζεστού νερού χρήσης",
    group: "appliances",
    standardKey: "heater",
    defaultUnitKw: 4.0,
    hasPower: true,
    powerCategory: "machinery",
  },
  {
    id: "washer",
    label: "Πλυντήριο",
    group: "appliances",
    standardKey: "washer",
    defaultUnitKw: 2.2,
    hasPower: true,
    powerCategory: "appliances",
  },
  {
    id: "ac",
    label: "Κλιματιστικό",
    group: "appliances",
    standardKey: "ac",
    defaultUnitKw: 2.0,
    hasPower: true,
    powerCategory: "machinery",
  },
  {
    id: "elevator",
    label: "Ανελκυστήρας",
    group: "appliances",
    defaultUnitKw: 5.5,
    hasPower: true,
    powerCategory: "machinery",
  },
  {
    id: "hood",
    label: "Απορροφητήρας",
    group: "appliances",
    defaultUnitKw: 0.4,
    hasPower: true,
    powerCategory: "machinery",
  },
  {
    id: "heat_pump",
    label: "Αντλία θερμότητας",
    group: "appliances",
    defaultUnitKw: 3.5,
    hasPower: true,
    powerCategory: "machinery",
  },

  // Ομάδα 3: Φωτιστικά (3 γραμμές)
  {
    id: "lights_simple",
    label: "Απλό",
    group: "lights",
    standardKey: "lights",
    defaultUnitKw: 0.06,
    hasPower: true,
    powerCategory: "appliances",
  },
  {
    id: "lights_multi",
    label: "Πολλαπλό",
    group: "lights",
    defaultUnitKw: 0.12,
    hasPower: true,
    powerCategory: "appliances",
  },
  {
    id: "lights_custom",
    label: "",
    group: "lights",
    defaultUnitKw: 0,
    hasPower: false,
    isCustom: true,
  },
];

export function KatagrafiDocument({
  cfg,
  installer,
  onChangeData,
  readOnly = false,
}: KatagrafiDocumentProps) {
  const data = resolveKatagrafiData(cfg);
  const y = cfg.yde;
  const { orientation, setOrientation } = usePrintOrientation();
  const useInfo = installationUseInfo(y.installCategory);
  const categoryLetter = useInfo?.category ?? "A";
  const categoryLabel = INSTALLATION_USE_CATEGORIES[categoryLetter].label;
  const categoryDesc = y.installCategory || categoryLabel;

  const isOwner = y.ownerRole === "owner" || y.ownerRole === "none" || !y.ownerRole;
  const isConsumer = y.ownerRole === "consumer";
  const ownerDisplay = y.owner || cfg.project || "";
  const place = y.city || "....................";
  const dateStr = cfg.date || "....................";

  const editable = !readOnly && Boolean(onChangeData);

  // Τοπική κατάσταση για γραμμές που δεν ανήκουν στα fixed standardKey
  const [extraCounts, setExtraCounts] = useState<Record<string, Record<string, number>>>(() => {
    const initial: Record<string, Record<string, number>> = {};
    let hoodFound = false;
    for (const c of cfg.circuits) {
      const desc = c.description.toLocaleLowerCase("el-GR");
      if (desc.includes("απορροφ")) hoodFound = true;
    }
    if (hoodFound) {
      initial["hood"] = { room_slot_3: 1 };
    }
    return initial;
  });

  // Διαχείριση στηλών χώρων (προεπιλογή 9 αυθεντικοί χώροι)
  const [columnCount, setColumnCount] = useState(9);

  // Κατάσταση ανάλυσης κάτοψης με AI
  const floorplanInputRef = useRef<HTMLInputElement>(null);
  const [isScanningFloorplan, setIsScanningFloorplan] = useState(false);
  const [floorplanStatus, setFloorplanStatus] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const handleFloorplanFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !onChangeData) return;

    setIsScanningFloorplan(true);
    setFloorplanStatus(null);

    try {
      const res = await scanFloorplan(file);
      if (!res.ok) {
        setFloorplanStatus({ type: "error", message: res.error });
        toast.error(res.error);
        return;
      }

      if (res.result.rooms.length === 0) {
        const emptyMsg =
          "Δεν αναγνωρίστηκαν χώροι ή ηλεκτρολογικά σύμβολα στην κάτοψη. Δοκιμάστε πιο καθαρή λήψη ή PDF.";
        setFloorplanStatus({ type: "error", message: emptyMsg });
        toast.error(emptyMsg);
        return;
      }

      const nextData = floorplanToKatagrafi(res.result);
      const tableStandardKeys = new Set(
        TABLE_ROW_DEFS.map((r) => r.standardKey).filter((k): k is KatagrafiRowKey => Boolean(k)),
      );
      const totalItems = nextData.rows
        .filter((row) => tableStandardKeys.has(row.key))
        .reduce(
          (sum, row) =>
            sum + nextData.rooms.reduce((rowSum, rm) => rowSum + (row.counts[rm.id] ?? 0), 0),
          0,
        );

      setExtraCounts({});
      setColumnCount(Math.max(1, Math.min(20, nextData.rooms.length)));
      onChangeData(nextData);

      const roomCount = nextData.rooms.length;
      const roomsLabel = roomCount === 1 ? "1 χώρος" : `${roomCount} χώροι`;
      const itemsLabel = totalItems === 1 ? "1 στοιχείο" : `${totalItems} στοιχεία`;
      const successMsg = `Επιτυχής εισαγωγή κάτοψης: καταχωρήθηκαν ${roomsLabel} και ${itemsLabel}.`;
      setFloorplanStatus({ type: "success", message: successMsg });
      toast.success(successMsg);
    } catch {
      const errMsg = "Προέκυψε σφάλμα κατά την ανάλυση της κάτοψης. Δοκιμάστε ξανά.";
      setFloorplanStatus({ type: "error", message: errMsg });
      toast.error(errMsg);
    } finally {
      setIsScanningFloorplan(false);
    }
  };

  const displayRooms: { id: string; name: string }[] = [];
  for (let i = 0; i < columnCount; i++) {
    const existing = data.rooms[i];
    if (existing && existing.name && existing.name !== "Κύριος Χώρος") {
      displayRooms.push({ id: existing.id, name: existing.name });
    } else {
      displayRooms.push({
        id: existing?.id || `room_slot_${i + 1}`,
        name:
          existing?.name && existing.name !== "Κύριος Χώρος"
            ? existing.name
            : AUTHENTIC_DEFAULT_ROOM_NAMES[i] ?? `ΧΩΡΟΣ ${i + 1}`,
      });
    }
  }

  const handleAddColumn = () => {
    setColumnCount((prev) => {
      const next = Math.min(12, prev + 1);
      if (onChangeData && next > data.rooms.length) {
        const nextRooms = [...data.rooms];
        while (nextRooms.length < next) {
          const idx = nextRooms.length;
          nextRooms.push({
            id: `room_slot_${idx + 1}`,
            name: AUTHENTIC_DEFAULT_ROOM_NAMES[idx] ?? `ΧΩΡΟΣ ${idx + 1}`,
          });
        }
        onChangeData({ ...data, rooms: nextRooms });
      }
      return next;
    });
  };

  const handleRemoveColumn = () => {
    setColumnCount((prev) => Math.max(1, prev - 1));
  };

  const updateRoomName = (slotIndex: number, newName: string) => {
    if (!onChangeData) return;
    const nextRooms = [...data.rooms];
    while (nextRooms.length <= slotIndex) {
      const idx = nextRooms.length;
      nextRooms.push({
        id: `room_slot_${idx + 1}`,
        name: AUTHENTIC_DEFAULT_ROOM_NAMES[idx] ?? `ΧΩΡΟΣ ${idx + 1}`,
      });
    }
    nextRooms[slotIndex] = {
      id: nextRooms[slotIndex]?.id || `room_slot_${slotIndex + 1}`,
      name: newName,
    };
    onChangeData({ ...data, rooms: nextRooms });
  };

  const updateCellCount = (rowDef: KatagrafiTableRowDef, roomId: string, rawVal: string) => {
    const parsed =
      rawVal.trim() === "" ? 0 : Math.max(0, Math.min(999, Math.round(Number(rawVal) || 0)));

    if (rowDef.standardKey) {
      if (!onChangeData) return;
      let nextRooms = [...data.rooms];
      if (!nextRooms.some((r) => r.id === roomId)) {
        const matchingDisplay = displayRooms.find((r) => r.id === roomId);
        nextRooms.push({ id: roomId, name: matchingDisplay?.name || "" });
      }
      onChangeData({
        ...data,
        rooms: nextRooms,
        rows: data.rows.map((row) =>
          row.key === rowDef.standardKey
            ? { ...row, counts: { ...row.counts, [roomId]: parsed } }
            : row,
        ),
      });
    } else {
      setExtraCounts((prev) => ({
        ...prev,
        [rowDef.id]: {
          ...(prev[rowDef.id] ?? {}),
          [roomId]: parsed,
        },
      }));
    }
  };

  // Υπολογισμός ποσοτήτων και ισχύος ανά γραμμή
  let totalLightingAppliancesInstalledKw = 0;
  let totalMachineryInstalledKw = 0;

  const computedRows = TABLE_ROW_DEFS.map((rowDef) => {
    const isStandard = Boolean(rowDef.standardKey);
    const standardRowState = isStandard
      ? data.rows.find((r) => r.key === rowDef.standardKey)
      : undefined;

    const unitKw = standardRowState?.unitKw ?? rowDef.defaultUnitKw;

    const countsMap = isStandard
      ? standardRowState?.counts ?? {}
      : extraCounts[rowDef.id] ?? {};

    const qty = displayRooms.reduce((sum, rm) => sum + (countsMap[rm.id] ?? 0), 0);
    const installedKw = rowDef.hasPower ? round2(qty * unitKw) : 0;

    if (rowDef.hasPower && installedKw > 0) {
      if (rowDef.powerCategory === "machinery") {
        totalMachineryInstalledKw += installedKw;
      } else {
        totalLightingAppliancesInstalledKw += installedKw;
      }
    }

    return {
      rowDef,
      countsMap,
      qty,
      unitKw,
      installedKw,
    };
  });

  const totalInstalledKw = round2(
    totalLightingAppliancesInstalledKw + totalMachineryInstalledKw,
  );

  const lines = stampLines(installer);

  const group1Count = TABLE_ROW_DEFS.filter((r) => r.group === "equipment").length;
  const group2Count = TABLE_ROW_DEFS.filter((r) => r.group === "appliances").length;
  const group3Count = TABLE_ROW_DEFS.filter((r) => r.group === "lights").length;

  return (
    <section className="protocol-page mx-auto flex w-[210mm] max-w-[210mm] flex-col bg-white p-[4mm] font-[Arial,sans-serif] text-[8.5px] leading-tight text-black shadow-none print:m-0 print:h-[277mm] print:max-h-[277mm] print:min-h-0 print:w-full print:max-w-none print:p-0 print:shadow-none print:break-inside-avoid print:page-break-inside-avoid print:overflow-hidden">
      <PrintOrientationStyle orientation={orientation} />
      {/* 1. Επίσημος Τίτλος & ένδειξη σελίδας ακριβώς όπως στο πρότυπο Word */}
      <div className="mb-1 flex items-baseline justify-between text-black">
        <h1 className="text-[11px] font-bold tracking-tight">
          Καταγραφή Στοιχείων Εσωτερικής Ηλεκτρικής Εγκατάστασης (ΕΗΕ)
        </h1>
        <span className="text-[9px] text-black">Σελίδα&nbsp; 1 &nbsp;από 1 &nbsp;…...</span>
      </div>

      {/* 2. Κουμπιά προσθήκης/αφαίρεσης στηλών χώρων & εισαγωγής κάτοψης με AI (εκτός εκτύπωσης) */}
      <div className="mb-1 flex flex-wrap items-center justify-between gap-1.5 print:hidden">
        <div className="flex items-center gap-1.5 text-[8px] text-neutral-600">
          <span className="font-semibold text-black">Στήλες χώρων ({displayRooms.length}):</span>
          <span>{displayRooms.map((r) => r.name).filter(Boolean).join(", ")}</span>
        </div>
        <div className="flex items-center gap-1">
          <input
            ref={floorplanInputRef}
            type="file"
            accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png"
            onChange={handleFloorplanFileChange}
            className="hidden"
            aria-label="Επιλογή αρχείου κάτοψης (PDF, JPG, PNG)"
          />
          <button
            type="button"
            onClick={() => floorplanInputRef.current?.click()}
            disabled={isScanningFloorplan || !editable}
            className="inline-flex items-center gap-1 rounded border border-sky-600 bg-sky-50 px-2 py-0.5 text-[7.5px] font-semibold text-sky-900 shadow-xs hover:bg-sky-100 disabled:cursor-not-allowed disabled:opacity-50"
            title="Αυτόματη αναγνώριση χώρων και ηλεκτρολογικών συμβόλων από κάτοψη PDF, JPG ή PNG"
          >
            {isScanningFloorplan ? (
              <>
                <Loader2 className="h-3 w-3 animate-spin" />
                <span>Ανάλυση κάτοψης...</span>
              </>
            ) : (
              <>
                <Sparkles className="h-3 w-3" />
                <span>Εισαγωγή Κάτοψης (PDF / Εικόνα) με AI</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={handleRemoveColumn}
            disabled={columnCount <= 1 || isScanningFloorplan}
            className="inline-flex items-center rounded border border-neutral-300 bg-white px-2 py-0.5 text-[7.5px] font-semibold text-neutral-700 shadow-xs hover:bg-neutral-100 disabled:opacity-40"
            title="Αφαίρεση τελευταίας στήλης"
          >
            − Στήλη
          </button>
          <button
            type="button"
            onClick={handleAddColumn}
            disabled={columnCount >= 12 || isScanningFloorplan}
            className="inline-flex items-center rounded border border-neutral-300 bg-white px-2 py-0.5 text-[7.5px] font-semibold text-neutral-700 shadow-xs hover:bg-neutral-100 disabled:opacity-40"
            title="Προσθήκη νέας στήλης"
          >
            + Στήλη
          </button>
          <PrintOrientationToggle
            value={orientation}
            onChange={setOrientation}
            className="h-6 text-[7.5px]"
          />
        </div>
      </div>

      {floorplanStatus && (
        <div
          role="status"
          className={`mb-1.5 flex items-center justify-between gap-2 rounded border px-2 py-1 text-[8.5px] print:hidden ${
            floorplanStatus.type === "error"
              ? "border-red-300 bg-red-50 text-red-800"
              : "border-emerald-300 bg-emerald-50 text-emerald-900"
          }`}
        >
          <span>{floorplanStatus.message}</span>
          <button
            type="button"
            onClick={() => setFloorplanStatus(null)}
            className="shrink-0 font-bold opacity-70 hover:opacity-100"
            aria-label="Κλείσιμο μηνύματος"
          >
            ×
          </button>
        </div>
      )}

      {/* 3. Πάνω πλαίσιο στοιχείων (100% επίσημη διάταξη με δυναμικά πεδία) */}
      <table className="w-full border-collapse border-[1.5px] border-black text-[8.5px] leading-tight">
        <tbody>
          {/* Γραμμή 0: Νο. - Ιδιοκτήτης/Καταναλωτής - Αρ. Παροχής/Διεύθυνση */}
          <tr className="h-[11mm]">
            {/* Box 1: Καταγραφή Στοιχείων & Α/Α */}
            <td className="w-[32%] border border-black bg-[#F2F2F2] px-2 py-1 align-top print:bg-[#F2F2F2]">
              <div className="text-[9px] font-bold">Καταγραφή Στοιχείων ΕΗΕ</div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-[9px] font-bold">Νο.&nbsp;&nbsp;&nbsp;&nbsp;</span>
                <span className="text-[11px] font-bold">{y.protocolNo || "—"}</span>
              </div>
            </td>

            {/* Box 2: Ιδιοκτήτης [x] / Καταναλωτής [ ] & Όνομα */}
            <td className="w-[36%] border border-black px-2 py-1 align-top">
              <div className="flex items-center justify-between px-1">
                <span className="flex items-center gap-1.5 font-bold">
                  Ιδιοκτήτης&nbsp;&nbsp;&nbsp;&nbsp;
                  <span className="inline-flex h-3.5 w-3.5 items-center justify-center border border-black text-[8px] font-bold leading-none">
                    {isOwner ? "✓" : ""}
                  </span>
                </span>
                <span className="flex items-center gap-1.5 font-bold">
                  Καταναλωτής&nbsp;&nbsp;
                  <span className="inline-flex h-3.5 w-3.5 items-center justify-center border border-black text-[8px] font-bold leading-none">
                    {isConsumer ? "✓" : ""}
                  </span>
                </span>
              </div>
              <div className="mt-1 text-center text-[9px] font-bold uppercase tracking-wider">
                {ownerDisplay ? ownerDisplay.toLocaleUpperCase("el-GR") : "—"}
              </div>
            </td>

            {/* Box 3: Αρ. παροχής & Διεύθυνση */}
            <td className="w-[32%] border border-black px-2 py-1 align-top leading-tight">
              <div>
                <b>Αρ. παροχής:</b>{" "}
                <span className="font-['Calibri',sans-serif] text-[9px]">
                  {y.supplyNo || "—"}
                </span>
              </div>
              <div className="mt-0.5">
                <b>Διεύθυνση:</b>{" "}
                <span className="font-['Calibri',sans-serif] text-[9px]">
                  {y.address || "—"}
                </span>
              </div>
              <div className="font-['Calibri',sans-serif] text-[9px]">
                &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;
                {y.city || "—"} &nbsp;&nbsp; {y.postalCode ? `ΤΚ : ${y.postalCode}` : ""}
              </div>
            </td>
          </tr>

          {/* Γραμμή 1: Κατηγορία Εγκατάστασης - Ηλεκτρολόγος Εγκαταστάτης - Στοιχεία Αδείας */}
          <tr className="h-[13mm]">
            {/* Box 4: Κατηγορία & Κωδικός */}
            <td className="border border-black px-2 py-1 align-top">
              <div>
                <b>Κατηγορία Εγκατάστασης</b> (περιγραφή) :
              </div>
              <div className="mt-0.5 font-bold">{categoryDesc}</div>
              <div className="mt-1">
                <b>Κωδικός</b> : .…<b>{y.installCode || `${categoryLetter}1`}</b>.......…....
              </div>
            </td>

            {/* Box 5: Ηλεκτρολόγος εγκαταστάτης (Κεντραρισμένο) */}
            <td className="border border-black px-2 py-1 text-center align-top">
              <div className="text-[9px] font-bold">Ηλεκτρολόγος εγκαταστάτης</div>
              <div className="mt-1 text-[9.5px] font-bold">
                {installer.name || "—"}
              </div>
            </td>

            {/* Box 6: Αριθμός Αδείας, Αναγγελίας, Κατηγορία, Ειδικότητα */}
            <td className="border border-black px-2 py-1 align-top leading-tight">
              <div>Αριθμός Αδείας: {installer.licenseNo || "—"}</div>
              <div>Βεβ. Αναγγελίας: {installer.announcementNo || "—"}</div>
              <div>
                <b>Κατηγορία:</b> {installer.category || installer.title || "—"}
              </div>
              <div>
                <b>Ειδικότητα:</b> {installer.specialty || "—"}
              </div>
            </td>
          </tr>
        </tbody>
      </table>

      {/* 4. Κεντρικός Πίνακας Καταγραφής (100% αυθεντικός πίνακας 24 γραμμών) */}
      <table className="w-full border-collapse border-[1.5px] border-black text-[8.5px] leading-tight">
        <thead>
          <tr className="h-[65px] max-h-[65px]">
            {/* Στήλη 0: Κάθετη στήλη κατηγοριών */}
            <th className="w-[18px] border border-black bg-white p-0" />

            {/* Στήλη 1 & 2: Διαγώνιος / διαχωριστικός τίτλος Χώρων & Συσκευών */}
            <th
              colSpan={2}
              className="relative h-[65px] max-h-[65px] w-[115px] border border-black bg-white p-[2px] text-left align-top"
            >
              <div className="text-right text-[8px] font-bold leading-tight">
                Χώρος/τμήμα
                <br />
                εγκατάστασης
              </div>
              <div className="mt-2 text-left text-[7.5px] font-normal leading-tight">
                Αριθμός ηλεκτ.
                <br />
                συσκευών, &amp; ηλ. εξοπλισμού,
                <br />
                μηχανημάτων
              </div>
            </th>

            {/* Στήλες Χώρων με κάθετη γραφή (ύψος 65px) */}
            {displayRooms.map((rm, idx) => (
              <th
                key={rm.id}
                className="h-[65px] max-h-[65px] min-w-[19px] max-w-[25px] border border-black bg-white p-0 text-center align-bottom"
              >
                {editable ? (
                  <input
                    type="text"
                    value={rm.name}
                    placeholder={`ΧΩΡΟΣ ${idx + 1}`}
                    aria-label={`Όνομα χώρου ${idx + 1}`}
                    onChange={(e) => updateRoomName(idx, e.target.value)}
                    className="h-[65px] w-full border-0 bg-transparent p-0 text-center text-[8.5px] font-bold text-black [writing-mode:vertical-rl] rotate-180 focus:bg-transparent focus:outline-none print:placeholder:text-transparent"
                  />
                ) : (
                  <div className="flex h-[65px] w-full items-center justify-center py-1 text-[8.5px] font-bold [writing-mode:vertical-rl] rotate-180">
                    {rm.name}
                  </div>
                )}
              </th>
            ))}

            {/* Στήλη: Σύνολο */}
            <th className="h-[65px] max-h-[65px] w-[26px] border border-black bg-white p-0 text-center align-bottom">
              <div className="flex h-[65px] w-full items-center justify-center py-1 text-[8px] font-bold leading-none [writing-mode:vertical-rl] rotate-180">
                Σύνολο
              </div>
            </th>

            {/* Στήλη: Ισχύς φωτισμού & ηλ. συσκευών (kW) */}
            <th className="h-[65px] max-h-[65px] w-[36px] border border-black bg-white p-0 text-center align-bottom">
              <div className="flex h-[65px] w-full items-center justify-center py-1 text-[7.5px] font-bold leading-tight [writing-mode:vertical-rl] rotate-180">
                Ισχύς φωτισμού &amp;
                <br />
                ηλ. συσκευών ( kW )
              </div>
            </th>

            {/* Στήλη: Ισχύς ηλεκτρικών μηχανημάτων (kW) */}
            <th className="h-[65px] max-h-[65px] w-[36px] border border-black bg-white p-0 text-center align-bottom">
              <div className="flex h-[65px] w-full items-center justify-center py-1 text-[7.5px] font-bold leading-tight [writing-mode:vertical-rl] rotate-180">
                Ισχύς ηλεκτρικών
                <br />
                μηχανημάτων ( kW )
              </div>
            </th>
          </tr>
        </thead>

        <tbody>
          {computedRows.map((item, rowIdx) => {
            const { rowDef, countsMap, qty, installedKw } = item;

            // Spans για τις 3 κύριες κατηγορίες (Group labels)
            const isGroup1Start = rowIdx === 0;
            const isGroup2Start = rowIdx === group1Count;
            const isGroup3Start = rowIdx === group1Count + group2Count;

            // Υπο-γραμμές πριζών σούκο (μονή, διπλή, τριπλή)
            const isSocketsGroupStart = rowDef.id === "sockets_single";
            const isSocketsSubRow = Boolean(rowDef.isSubRow && rowDef.group === "equipment");

            // Έλεγχος αν η στήλη φωτισμού/συσκευών ή μηχανημάτων είναι σκιασμένη (CACACA)
            const isAppliancesColShaded = !rowDef.hasPower;
            const isMachineryColShaded =
              !rowDef.hasPower ||
              rowDef.group === "equipment" ||
              rowDef.group === "lights";

            return (
              <tr key={rowDef.id} className="h-[14px]">
                {/* Κάθετος τίτλος ομάδας εξοπλισμού */}
                {isGroup1Start && (
                  <td
                    rowSpan={group1Count}
                    className="w-[18px] border border-black p-0 text-center align-middle text-[8.5px] font-bold leading-none [writing-mode:vertical-rl] rotate-180"
                  >
                    Ηλεκτρικός εξοπλισμός
                  </td>
                )}
                {isGroup2Start && (
                  <td
                    rowSpan={group2Count}
                    className="w-[18px] border border-black p-0 text-center align-middle text-[8.5px] font-bold leading-none [writing-mode:vertical-rl] rotate-180"
                  >
                    Σταθερές ηλεκτρικές συσκευές και ηλ. μηχανήματα
                  </td>
                )}
                {isGroup3Start && (
                  <td
                    rowSpan={group3Count}
                    className="w-[18px] border border-black p-0 text-center align-middle text-[8.5px] font-bold leading-none [writing-mode:vertical-rl] rotate-180"
                  >
                    Φωτιστικά
                  </td>
                )}

                {/* Περιγραφή είδους / στοιχείου */}
                {isSocketsGroupStart ? (
                  <>
                    <td
                      rowSpan={3}
                      className="w-[72px] border border-black px-[2px] py-[1px] align-middle text-[8.5px] font-normal leading-tight"
                      style={{ padding: "1px 2px", fontSize: "8.5px" }}
                    >
                      {rowDef.label}
                    </td>
                    <td
                      className="w-[43px] border border-black px-[2px] py-[1px] align-middle text-[8.5px] font-normal leading-tight"
                      style={{ padding: "1px 2px", fontSize: "8.5px" }}
                    >
                      {rowDef.sublabel}
                    </td>
                  </>
                ) : isSocketsSubRow ? (
                  <td
                    className="w-[43px] border border-black px-[2px] py-[1px] align-middle text-[8.5px] font-normal leading-tight"
                    style={{ padding: "1px 2px", fontSize: "8.5px" }}
                  >
                    {rowDef.sublabel}
                  </td>
                ) : (
                  <td
                    colSpan={2}
                    className="border border-black px-[2px] py-[1px] align-middle text-[8.5px] font-normal leading-tight"
                    style={{ padding: "1px 2px", fontSize: "8.5px" }}
                  >
                    {rowDef.label}
                  </td>
                )}

                {/* Κελιά Χώρων (επεξεργάσιμα με πληκτρολόγηση ποσοτήτων) */}
                {displayRooms.map((rm) => {
                  const val = countsMap[rm.id] ?? 0;
                  return (
                    <td
                      key={rm.id}
                      className="border border-black px-[2px] py-[1px] text-center align-middle"
                      style={{ padding: "1px 2px", fontSize: "8.5px" }}
                    >
                      {editable ? (
                        <input
                          type="number"
                          min={0}
                          aria-label={`${rowDef.label} - ${rm.name}`}
                          value={val === 0 ? "" : val}
                          onChange={(e) => updateCellCount(rowDef, rm.id, e.target.value)}
                          className="h-[13px] w-full border-0 bg-transparent p-0 text-center font-mono text-[8.5px] text-black focus:bg-transparent focus:outline-none print:bg-transparent"
                        />
                      ) : (
                        <span className="font-mono text-[8.5px]">{val > 0 ? val : ""}</span>
                      )}
                    </td>
                  );
                })}

                {/* Σύνολο (αυτόματος υπολογισμός) */}
                <td
                  className="border border-black px-[2px] py-[1px] text-center align-middle font-mono text-[8.5px] font-bold"
                  style={{ padding: "1px 2px", fontSize: "8.5px" }}
                >
                  {qty > 0 ? qty : ""}
                </td>

                {/* Ισχύς φωτισμού & ηλ. συσκευών ( kW ) - αυτόματος υπολογισμός ή σκίαση #CACACA */}
                <td
                  className={`border border-black px-[2px] py-[1px] text-center align-middle font-mono text-[8.5px] font-semibold ${
                    isAppliancesColShaded ? "bg-[#CACACA] print:bg-[#CACACA]" : ""
                  }`}
                  style={{
                    padding: "1px 2px",
                    fontSize: "8.5px",
                    ...(isAppliancesColShaded ? { backgroundColor: "#CACACA" } : {}),
                  }}
                >
                  {!isAppliancesColShaded && rowDef.powerCategory === "appliances" && installedKw > 0
                    ? grNum(installedKw)
                    : ""}
                </td>

                {/* Ισχύς ηλεκτρικών μηχανημάτων ( kW ) - αυτόματος υπολογισμός ή σκίαση #CACACA */}
                <td
                  className={`border border-black px-[2px] py-[1px] text-center align-middle font-mono text-[8.5px] font-semibold ${
                    isMachineryColShaded ? "bg-[#CACACA] print:bg-[#CACACA]" : ""
                  }`}
                  style={{
                    padding: "1px 2px",
                    fontSize: "8.5px",
                    ...(isMachineryColShaded ? { backgroundColor: "#CACACA" } : {}),
                  }}
                >
                  {!isMachineryColShaded && rowDef.powerCategory === "machinery" && installedKw > 0
                    ? grNum(installedKw)
                    : ""}
                </td>
              </tr>
            );
          })}

          {/* Γραμμή 27: Υποσημειώσεις & Συνολική εγκατεστημένη ισχύς κατηγορίας φορτίων */}
          <tr className="h-[16px]">
            <td
              colSpan={displayRooms.length + 3}
              rowSpan={2}
              className="border border-black px-[2px] py-[1px] align-middle text-[7px] leading-tight"
              style={{ padding: "1px 2px" }}
            >
              Η ονομαστική ισχύς μονοφασικού ρευματοδότη συνιστάται κατ&apos; ελάχιστον 0,2 KW.
              <br />
              Συντελεστής ετεροχρονισμού για όλη την εγκατάσταση δεν υπολογίζεται.
              <br />* Στεγανός διακόπτης βαθμού προστασίας IP65.
            </td>
            <td
              className="border border-black px-[2px] py-[1px] text-center align-middle font-bold leading-tight text-[7.5px]"
              style={{ padding: "1px 2px" }}
            >
              Συνολική εγκατεστημένη ισχύς ( KW ) κατηγορίας φορτίων
            </td>
            <td
              className="border border-black bg-[#F2F2F2] px-[2px] py-[1px] text-center align-middle font-mono text-[8.5px] font-bold print:bg-[#F2F2F2]"
              style={{ padding: "1px 2px", fontSize: "8.5px" }}
            >
              {totalLightingAppliancesInstalledKw > 0
                ? grNum(totalLightingAppliancesInstalledKw)
                : ""}
            </td>
            <td
              className="border border-black bg-[#F2F2F2] px-[2px] py-[1px] text-center align-middle font-mono text-[8.5px] font-bold print:bg-[#F2F2F2]"
              style={{ padding: "1px 2px", fontSize: "8.5px" }}
            >
              {totalMachineryInstalledKw > 0 ? grNum(totalMachineryInstalledKw) : ""}
            </td>
          </tr>

          {/* Γραμμή 28: Συνολική εγκατεστημένη ισχύς ( KW ) εγκατάστασης */}
          <tr className="h-[16px]">
            <td
              colSpan={2}
              className="border border-black px-[2px] py-[1px] text-center align-middle font-bold leading-tight text-[8px]"
              style={{ padding: "1px 2px" }}
            >
              Συνολική εγκατεστημένη ισχύς ( KW ) εγκατάστασης
            </td>
            <td
              colSpan={2}
              className="border border-black bg-[#F2F2F2] px-[2px] py-[1px] text-center align-middle font-mono text-[9px] font-bold print:bg-[#F2F2F2]"
              style={{ padding: "1px 2px" }}
            >
              {totalInstalledKw > 0 ? grNum(totalInstalledKw) : "—"}
            </td>
          </tr>
        </tbody>
      </table>

      {/* 5. Κάτω πλαίσιο: Παράδοση ΕΗΕ & Πρόσθετη τεκμηρίωση (ακριβώς όπως Row 29) */}
      <table className="mt-1 w-full border-collapse border-[1.5px] border-b-0 border-black text-[8px]">
        <tbody>
          <tr className="h-[6mm]">
            {/* Αριστερά: Δήλωση παράδοσης έτοιμης προς χρήση */}
            <td className="w-[50%] border-r border-black px-2 py-1 align-middle">
              <div className="flex items-center justify-between">
                <span className="font-bold leading-tight">
                  Η ΕΗΕ παραδίδεται έτοιμη προς χρήση σύμφωνα με την παρούσα καταγραφή των στοιχείων της
                </span>
                <span className="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center border border-black text-[8px] font-bold leading-none">
                  ✓
                </span>
              </div>
            </td>

            {/* Δεξιά: Παράδοση πρόσθετης τεκμηρίωσης */}
            <td className="w-[50%] px-2 py-1 align-middle">
              <div className="flex items-center justify-between">
                <span className="font-bold leading-tight">
                  Παράδοση πρόσθετης τεκμηρίωσης (π.χ. φωτογραφίες, οδηγίες, κλπ.)
                </span>
                <span className="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center border border-black text-[8px] font-bold leading-none">
                  {/* Κενό checkbox */}
                </span>
              </div>
            </td>
          </tr>
        </tbody>
      </table>

      {/* 6. Πλαίσιο Σφραγίδας & Υπογραφών (100% αυθεντική διάταξη από Row 30) */}
      <table className="w-full border-collapse border-[1.5px] border-black text-[8px]">
        <tbody>
          <tr>
            <td className="px-2 py-1.5 align-top">
              <div className="grid grid-cols-2 gap-4">
                {/* Αριστερή πλευρά: Ο ηλεκτρολόγος εγκαταστάτης & Ψηφιακή Σφραγίδα */}
                <div className="flex flex-col items-center text-center">
                  <div className="text-[9px] font-bold tracking-wide">
                    Ο ηλεκτρολόγος εγκαταστάτης
                  </div>

                  {/* Περιοχή ψηφιακής σφραγίδας εγκαταστάτη */}
                  <div className="my-1 flex min-h-[19mm] max-h-[23mm] w-full items-center justify-center">
                    {installer.stampImage || installer.signatureImage ? (
                      <div className="flex items-center justify-center gap-2">
                        {installer.stampImage && (
                          <img
                            src={installer.stampImage}
                            alt="Ψηφιακή σφραγίδα εγκαταστάτη"
                            className="max-h-[68px] max-w-[190px] object-contain mix-blend-multiply"
                          />
                        )}
                        {installer.signatureImage && (
                          <img
                            src={installer.signatureImage}
                            alt="Ψηφιακή υπογραφή εγκαταστάτη"
                            className="max-h-[60px] max-w-[130px] object-contain mix-blend-multiply"
                          />
                        )}
                      </div>
                    ) : lines.length > 0 ? (
                      <div className="inline-block border border-blue-900 px-2 py-0.5 text-center font-bold leading-tight text-blue-900">
                        {lines.map((l, i) => (
                          <div
                            key={l}
                            className={i === 0 ? "text-[8px] tracking-wider" : "text-[6.5px]"}
                          >
                            {l}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="h-[16mm] w-[45mm] border border-dashed border-black/40" />
                    )}
                  </div>

                  <div className="text-[7.5px] italic text-neutral-800">
                    (Σφραγίδα, Υπογραφή)
                  </div>

                  <div className="mt-1 flex w-full justify-between px-2 text-[8px]">
                    <span>Τόπος: {place}</span>
                    <span>Ημερ/νία: {dateStr}</span>
                  </div>
                </div>

                {/* Δεξιά πλευρά: Ο παραλαμβάνων την καταγραφή ιδιοκτήτης/καταναλωτής */}
                <div className="flex flex-col justify-between text-center">
                  <div>
                    <div className="text-[9px] font-bold">
                      O παραλαμβάνων την καταγραφή στοιχείων ιδιοκτήτης/καταναλωτής
                    </div>
                    <div className="mt-1 text-[8.5px] font-bold uppercase tracking-wider">
                      {ownerDisplay ? ownerDisplay.toLocaleUpperCase("el-GR") : "—"}
                    </div>
                  </div>

                  <div className="my-1 flex min-h-[15mm] items-end justify-center">
                    <div className="w-44 border-b border-dotted border-black" />
                  </div>

                  <div>
                    <div className="text-[7.5px] italic text-neutral-800">
                      ( Όνομα, Επώνυμο, Υπογραφή )
                    </div>
                    <div className="mt-1 flex w-full justify-between px-2 text-[8px]">
                      <span>Τόπος: {place}</span>
                      <span>Ημερ/νία: {dateStr}</span>
                    </div>
                  </div>
                </div>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </section>
  );
}
