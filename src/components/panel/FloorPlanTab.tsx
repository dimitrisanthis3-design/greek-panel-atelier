import {
  Calculator,
  Crosshair,
  Download,
  Eraser,
  ImagePlus,
  LayoutGrid,
  Loader2,
  MousePointer2,
  Plus,
  Printer,
  Redo2,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Ruler,
  Scale,
  Sparkles,
  Trash2,
  Undo2,
  Wand2,
  Zap,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { downloadSvg } from "@/lib/export-svg";
import { fileSlug } from "@/lib/csv";
import { scanFloorplan } from "@/lib/scan-floorplan";
import { loadInstaller } from "@/lib/storage";
import { defaultInstaller, type InstallerInfo } from "@/lib/yde";
import {
  balanceThreePhaseCircuits,
  calculateVoltageDrop,
  estimatePanelPower,
} from "@/lib/electrical-calc";
import {
  circuitCode,
  normalizeRotation,
  PLAN_PX_PER_METER,
  PLAN_SYMBOL_KINDS,
  type PanelConfig,
  type PlanData,
  type PlanRoom,
  type PlanSymbol,
  type PlanSymbolKind,
} from "@/lib/panel";
import {
  EMPTY_PLAN_HISTORY,
  plansEqual,
  recordPlanHistory,
  rotatePlanSymbol,
  stepRedoPlan,
  stepUndoPlan,
  type PlanHistoryState,
} from "@/lib/plan-history";
import { computeCalibratedScale, mapPlanToYdeRooms } from "@/lib/plan-sync";
import { cn } from "@/lib/utils";

interface Props {
  cfg: PanelConfig;
  onChange: (next: PanelConfig) => void;
}

const SYMBOL_LABELS: Record<PlanSymbolKind, string> = {
  panel: "Ηλ. Πίνακας (ΓΠ)",
  light: "Φωτιστικό Οροφής",
  wall_light: "Απλίκα (Τοίχου)",
  switch: "Απλός Διακόπτης",
  switch_double: "Διπλός / Κομμιτατέρ",
  switch_2way: "Διακόπτης Αλέ-Ρετούρ",
  pushbutton: "Μπουτόν",
  socket: "Ρευματοδότης Σούκο",
  socket_double: "Διπλός Ρευματοδότης",
  socket_heavy: "Ενισχυμένος Ρευματοδότης",
  cooker: "Ηλ. Κουζίνα",
  heater: "Θερμοσίφωνας",
  ac: "Κλιματιστικό (A/C)",
  earth: "Γείωση",
};

const SWITCH_KINDS = new Set<PlanSymbolKind>([
  "switch",
  "switch_double",
  "switch_2way",
  "pushbutton",
]);

const LIGHT_KINDS = new Set<PlanSymbolKind>(["light", "wall_light"]);

const LEGEND_LABELS: Record<PlanSymbolKind, string> = {
  panel: "ΗΛΕΚΤΡΙΚΟΣ ΠΙΝΑΚΑΣ (Γ.Π.)",
  light: "ΦΩΤΙΣΤΙΚΟ ΣΗΜΕΙΟ ΟΡΟΦΗΣ",
  wall_light: "ΦΩΤΙΣΤΙΚΟ ΤΟΙΧΟΥ (ΑΠΛΙΚΑ)",
  switch: "ΔΙΑΚΟΠΤΗΣ ΑΠΛΟΣ",
  switch_double: "ΔΙΑΚΟΠΤΗΣ ΚΟΜΜΙΤΑΤΕΡ",
  switch_2way: "ΔΙΑΚΟΠΤΗΣ ΑΛΕ-ΡΕΤΟΥΡ",
  pushbutton: "ΜΠΟΥΤΟΝ",
  socket: "ΡΕΥΜΑΤΟΔΟΤΗΣ ΣΟΥΚΟ",
  socket_double: "ΔΙΠΛΟΣ ΡΕΥΜΑΤΟΔΟΤΗΣ",
  socket_heavy: "ΕΝΙΣΧΥΜΕΝΟΣ ΡΕΥΜΑΤΟΔΟΤΗΣ",
  cooker: "ΗΛΕΚΤΡΙΚΗ ΚΟΥΖΙΝΑ",
  heater: "ΗΛΕΚΤΡΙΚΟΣ ΘΕΡΜΟΣΙΦΩΝΑΣ",
  ac: "ΚΛΙΜΑΤΙΣΤΙΚΟ (A/C)",
  earth: "ΓΕΙΩΣΗ ΕΓΚΑΤΑΣΤΑΣΗΣ",
};

const SECTIONS = [1.5, 2.5, 4, 6, 10, 16, 25, 35, 50];
const CANVAS_W = 1190;
const CANVAS_H = 760;

interface DragState {
  kind: "room" | "symbol";
  id: string;
  offsetX: number;
  offsetY: number;
  initialPlan: PlanData;
  moved: boolean;
}

/**
 * Official IEC 60617 architectural/installation symbol glyph centered at (0, 0).
 * Uses plain SVG presentation attributes and Arial so exported SVGs open standalone in CAD.
 */
function PlanSymbolGlyph({
  kind,
  stroke = "#0f172a",
  fillBg = "#ffffff",
}: {
  kind: PlanSymbolKind;
  stroke?: string;
  fillBg?: string;
}) {
  switch (kind) {
    case "panel":
      // IEC 60617 / ΥΔΕ — Ηλεκτρικός Πίνακας (ορθογώνιο διαγώνια χωρισμένο μαύρο/λευκό + αναμονές κορυφής)
      return (
        <>
          <line
            x1="-8"
            y1="-6"
            x2="-8"
            y2="-11"
            stroke={stroke}
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <line
            x1="8"
            y1="-6"
            x2="8"
            y2="-11"
            stroke={stroke}
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <polygon points="-18,-6 18,6 -18,6" fill={fillBg} />
          <polygon points="-18,-6 18,-6 18,6" fill={stroke} />
          <rect
            x="-18"
            y="-6"
            width="36"
            height="12"
            fill="none"
            stroke={stroke}
            strokeWidth="1.6"
          />
        </>
      );
    case "light":
      // IEC 60617 S00865 / S00974 — Ceiling luminaire (circle with cross)
      return (
        <>
          <circle cx="0" cy="0" r="8.5" fill={fillBg} stroke={stroke} strokeWidth="1.8" />
          <line
            x1="-6"
            y1="-6"
            x2="6"
            y2="6"
            stroke={stroke}
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <line
            x1="6"
            y1="-6"
            x2="-6"
            y2="6"
            stroke={stroke}
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </>
      );
    case "wall_light":
      // IEC 60617 S00975 — Wall-mounted luminaire (wall base + stem + luminaire)
      return (
        <>
          <line
            x1="-9"
            y1="9"
            x2="9"
            y2="9"
            stroke={stroke}
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <line
            x1="0"
            y1="9"
            x2="0"
            y2="2"
            stroke={stroke}
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <circle cx="0" cy="-5" r="7" fill={fillBg} stroke={stroke} strokeWidth="1.8" />
          <line
            x1="-4.9"
            y1="-9.9"
            x2="4.9"
            y2="-0.1"
            stroke={stroke}
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <line
            x1="4.9"
            y1="-9.9"
            x2="-4.9"
            y2="-0.1"
            stroke={stroke}
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </>
      );
    case "switch":
      // IEC 60617 S00946 — One-pole switch (circle + hooked stem)
      return (
        <>
          <circle cx="0" cy="0" r="4.5" fill={fillBg} stroke={stroke} strokeWidth="1.8" />
          <path
            d="M 3.2 -3.2 L 11.5 -11.5 L 14.5 -8.5"
            fill="none"
            stroke={stroke}
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      );
    case "switch_double":
      // IEC 60617 S00948 — Series / commutator switch (two hooked stems)
      return (
        <>
          <circle cx="0" cy="0" r="4.5" fill={fillBg} stroke={stroke} strokeWidth="1.8" />
          <path
            d="M 3.2 -3.2 L 11 -11 L 14 -8"
            fill="none"
            stroke={stroke}
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M -3.2 -3.2 L -11 -11 L -14 -8"
            fill="none"
            stroke={stroke}
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      );
    case "switch_2way":
      // IEC 60617 S00949 — Two-way switch (two opposite hooked stems)
      return (
        <>
          <circle cx="0" cy="0" r="4.5" fill={fillBg} stroke={stroke} strokeWidth="1.8" />
          <path
            d="M 3.2 -3.2 L 11.5 -11.5 L 14.5 -8.5"
            fill="none"
            stroke={stroke}
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M -3.2 3.2 L -11.5 11.5 L -14.5 8.5"
            fill="none"
            stroke={stroke}
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      );
    case "pushbutton":
      // IEC 60617 S00953 — Push-button (circle with filled inner dot)
      return (
        <>
          <circle cx="0" cy="0" r="6" fill={fillBg} stroke={stroke} strokeWidth="1.8" />
          <circle cx="0" cy="0" r="2.4" fill={stroke} />
        </>
      );
    case "socket":
      // IEC 60617 S00965 — Socket outlet with protective contact (Schuko)
      return (
        <>
          <line
            x1="-10"
            y1="4"
            x2="10"
            y2="4"
            stroke={stroke}
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <path d="M -8 4 A 8 8 0 0 1 8 4" fill={fillBg} stroke={stroke} strokeWidth="1.8" />
          <line
            x1="0"
            y1="-4"
            x2="0"
            y2="-12"
            stroke={stroke}
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </>
      );
    case "socket_double":
      // IEC 60617 S00966 — Multiple (double) socket outlet with protective contact
      return (
        <>
          <line
            x1="-11"
            y1="4"
            x2="11"
            y2="4"
            stroke={stroke}
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <path
            d="M -8.5 4 A 8.5 8.5 0 0 1 8.5 4"
            fill={fillBg}
            stroke={stroke}
            strokeWidth="1.8"
          />
          <line
            x1="-3.5"
            y1="-3.7"
            x2="-6.5"
            y2="-12"
            stroke={stroke}
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <line
            x1="3.5"
            y1="-3.7"
            x2="6.5"
            y2="-12"
            stroke={stroke}
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </>
      );
    case "socket_heavy":
      // IEC 60617 — Heavy-duty / dedicated power socket outlet (filled semicircle + cross-tick)
      return (
        <>
          <line
            x1="-11"
            y1="4"
            x2="11"
            y2="4"
            stroke={stroke}
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path
            d="M -8.5 4 A 8.5 8.5 0 0 1 8.5 4 Z"
            fill={stroke}
            stroke={stroke}
            strokeWidth="1.8"
          />
          <line
            x1="0"
            y1="-4.5"
            x2="0"
            y2="-13"
            stroke={stroke}
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <line
            x1="-3.5"
            y1="-9.5"
            x2="3.5"
            y2="-9.5"
            stroke={stroke}
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </>
      );
    case "cooker":
      // ΥΔΕ / IEC 60617 — Ηλεκτρική Κουζίνα (τετράγωνο με 4 εστίες και γραμμή σύνδεσης στον τοίχο)
      return (
        <>
          <line
            x1="-8"
            y1="12"
            x2="8"
            y2="12"
            stroke={stroke}
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <line
            x1="0"
            y1="8"
            x2="0"
            y2="12"
            stroke={stroke}
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <rect
            x="-10"
            y="-12"
            width="20"
            height="20"
            fill={fillBg}
            stroke={stroke}
            strokeWidth="1.8"
          />
          <circle cx="-4.5" cy="-6.5" r="2.4" fill="none" stroke={stroke} strokeWidth="1.5" />
          <circle cx="4.5" cy="-6.5" r="2.4" fill="none" stroke={stroke} strokeWidth="1.5" />
          <circle cx="-4.5" cy="2.5" r="2.4" fill="none" stroke={stroke} strokeWidth="1.5" />
          <circle cx="4.5" cy="2.5" r="2.4" fill="none" stroke={stroke} strokeWidth="1.5" />
        </>
      );
    case "heater":
      // ΥΔΕ / IEC 60617 — Ηλεκτρικός Θερμοσίφωνας (κύκλος με ημιτονοειδές τόξο αντίστασης & γραμμή παροχής/διπολικού)
      return (
        <>
          <line
            x1="-8"
            y1="12"
            x2="8"
            y2="12"
            stroke={stroke}
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <line
            x1="0"
            y1="7"
            x2="0"
            y2="12"
            stroke={stroke}
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <line
            x1="-3.5"
            y1="9.5"
            x2="3.5"
            y2="9.5"
            stroke={stroke}
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <circle cx="0" cy="-1" r="8" fill={fillBg} stroke={stroke} strokeWidth="1.8" />
          <path
            d="M -5.5 -1 Q -2.75 -5.5 0 -1 T 5.5 -1"
            fill="none"
            stroke={stroke}
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </>
      );
    case "ac":
      return (
        <>
          <rect
            x="-13"
            y="-8"
            width="26"
            height="16"
            fill={fillBg}
            stroke={stroke}
            strokeWidth="1.8"
          />
          <text
            y="3"
            textAnchor="middle"
            fontSize="8.5"
            fontWeight="bold"
            fontFamily="Arial"
            fill={stroke}
          >
            A/C
          </text>
        </>
      );
    case "earth":
      // IEC 60617 S00199 — Earth (general)
      return (
        <>
          <line
            x1="0"
            y1="-10"
            x2="0"
            y2="1"
            stroke={stroke}
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <line
            x1="-9"
            y1="1"
            x2="9"
            y2="1"
            stroke={stroke}
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <line
            x1="-5.5"
            y1="5"
            x2="5.5"
            y2="5"
            stroke={stroke}
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <line
            x1="-2"
            y1="9"
            x2="2"
            y2="9"
            stroke={stroke}
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </>
      );
  }
}

export function FloorPlanTab({ cfg, onChange }: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const aiInputRef = useRef<HTMLInputElement>(null);
  const [subView, setSubView] = useState<"plan" | "calc">("plan");
  const [aiScanning, setAiScanning] = useState(false);
  const [installer, setInstaller] = useState<InstallerInfo>(() => defaultInstaller());

  useEffect(() => {
    setInstaller(loadInstaller());
  }, []);

  // Δωμάτια & σύμβολα ζουν μέσα στο PanelConfig (cfg.plan) ώστε να αποθηκεύονται
  // αυτόματα στο localStorage και να μη χάνονται όταν αλλάζει καρτέλα.
  const rooms = cfg.plan.rooms;
  const symbols = cfg.plan.symbols;

  const cfgRef = useRef(cfg);
  cfgRef.current = cfg;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const [history, setHistory] = useState<PlanHistoryState>(EMPTY_PLAN_HISTORY);
  const historyRef = useRef<PlanHistoryState>(EMPTY_PLAN_HISTORY);
  const setHistoryBoth = useCallback((next: PlanHistoryState) => {
    historyRef.current = next;
    setHistory(next);
  }, []);
  const [autoSyncYde, setAutoSyncYde] = useState<boolean>(true);
  const autoSyncYdeRef = useRef(autoSyncYde);
  autoSyncYdeRef.current = autoSyncYde;

  const applyPlanUpdate = useCallback((nextPlan: PlanData) => {
    const curr = cfgRef.current;
    const nextCfg = autoSyncYdeRef.current
      ? { ...curr, plan: nextPlan, yde: { ...curr.yde, rooms: mapPlanToYdeRooms(nextPlan) } }
      : { ...curr, plan: nextPlan };
    onChangeRef.current(nextCfg);
  }, []);

  const handleAiFloorplanFile = useCallback(
    async (file: File) => {
      setAiScanning(true);
      try {
        const res = await scanFloorplan(file);
        if (!res.ok) {
          toast.error(res.error);
          return;
        }
        const recognizedRooms = res.data.rooms;
        if (recognizedRooms.length === 0) {
          toast.error("Δεν αναγνωρίστηκαν χώροι στην κάτοψη.");
          return;
        }

        const cols = Math.min(3, Math.max(1, Math.ceil(Math.sqrt(recognizedRooms.length))));
        const nextRooms: PlanRoom[] = [];
        const nextSymbols: PlanSymbol[] = [];
        const startX = 40;
        const startY = 40;
        const cellW = 280;
        const cellH = 220;

        const addSym = (
          kind: PlanSymbolKind,
          rx: number,
          ry: number,
          idx: number,
          roomW: number,
          roomH: number,
        ) => {
          const perRow = Math.max(2, Math.floor((roomW - 40) / 42));
          const col = idx % perRow;
          const row = Math.floor(idx / perRow);
          const x = Math.min(rx + roomW - 22, rx + 26 + col * 42);
          const y = Math.min(ry + roomH - 22, ry + 48 + row * 38);
          nextSymbols.push({
            id: `ai-s-${nextSymbols.length + 1}-${Date.now()}`,
            kind,
            x,
            y,
            rotation: 0,
          });
        };

        recognizedRooms.forEach((rm, i) => {
          const col = i % cols;
          const row = Math.floor(i / cols);
          const x = startX + col * (cellW + 16);
          const y = startY + row * (cellH + 16);
          const wMeters = 4.5;
          const hMeters = 3.5;
          const roomW = wMeters * PLAN_PX_PER_METER;
          const roomH = hMeters * PLAN_PX_PER_METER;

          nextRooms.push({
            id: `ai-r-${i + 1}-${Date.now()}`,
            name: rm.name || `Χώρος ${i + 1}`,
            x,
            y,
            wMeters,
            hMeters,
          });

          let sIdx = 0;
          const pushMany = (kind: PlanSymbolKind, count: number) => {
            const n = Math.min(12, Math.max(0, Math.round(count || 0)));
            for (let k = 0; k < n; k++) {
              addSym(kind, x, y, sIdx++, roomW, roomH);
            }
          };
          pushMany("light_ceiling", rm.counts.lights);
          pushMany("switch_1way", rm.counts.switches);
          pushMany("switch_2way", rm.counts.switches_2way);
          pushMany("switch_double", rm.counts.switches_double);
          pushMany("socket_single", rm.counts.sockets + rm.counts.sockets_waterproof);
          pushMany("socket_double", rm.counts.sockets_heavy);
          pushMany("cooker", rm.counts.cooker);
          pushMany("heater", rm.counts.heater);
          pushMany("ac", rm.counts.ac);
          pushMany("washer", rm.counts.washer);
        });

        setHistoryBoth(pushPlanHistory(historyRef.current, cfgRef.current.plan));
        applyPlanUpdate({ rooms: nextRooms, symbols: nextSymbols });
        toast.success(
          `Αναγνωρίστηκαν ${nextRooms.length} χώροι και ${nextSymbols.length} σύμβολα από την κάτοψη.`,
        );
      } catch {
        toast.error("Σφάλμα κατά την ανάλυση της κάτοψης με AI.");
      } finally {
        setAiScanning(false);
        if (aiInputRef.current) aiInputRef.current.value = "";
      }
    },
    [applyPlanUpdate, setHistoryBoth],
  );

  const usedLegendKinds = useMemo(() => {
    const counts = new Map<PlanSymbolKind, number>();
    for (const s of symbols) {
      counts.set(s.kind, (counts.get(s.kind) ?? 0) + 1);
    }
    const used = PLAN_SYMBOL_KINDS.filter((k) => (counts.get(k) ?? 0) > 0);
    const list = used.length > 0 ? used.slice(0, 6) : PLAN_SYMBOL_KINDS.slice(0, 6);
    return list.map((kind) => ({ kind, count: counts.get(kind) ?? 0 }));
  }, [symbols]);

  const commitPlan = useCallback(
    (nextPlan: PlanData, coalesceKey?: string) => {
      const prevPlan = cfgRef.current.plan;
      if (plansEqual(prevPlan, nextPlan)) return;
      setHistoryBoth(
        recordPlanHistory(
          historyRef.current,
          prevPlan,
          nextPlan,
          coalesceKey ? { coalesceKey } : undefined,
        ),
      );
      applyPlanUpdate(nextPlan);
    },
    [applyPlanUpdate, setHistoryBoth],
  );

  const previewPlan = useCallback((nextPlan: PlanData) => {
    onChangeRef.current({ ...cfgRef.current, plan: nextPlan });
  }, []);

  const [activeTool, setActiveTool] = useState<PlanSymbolKind | "select" | "measure" | "calibrate">(
    "select",
  );
  const [selectedSymbolId, setSelectedSymbolId] = useState<string | null>(null);
  const [selectedCircuitId, setSelectedCircuitId] = useState<string>(cfg.circuits[1]?.id ?? "");
  const [bgImage, setBgImage] = useState<string | null>(null);
  const [bgOpacity, setBgOpacity] = useState<number>(0.45);
  const [bgScale, setBgScale] = useState<number>(1);
  const [bgOffsetX, setBgOffsetX] = useState<number>(0);
  const [bgOffsetY, setBgOffsetY] = useState<number>(0);
  const [bgRotation, setBgRotation] = useState<number>(0);
  const [calibStart, setCalibStart] = useState<{ x: number; y: number } | null>(null);
  const [calibMeters, setCalibMeters] = useState<number>(3);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const suppressNextCanvasClickRef = useRef(false);

  // Μέτρηση απόστασης πάνω στην κάτοψη (σε μέτρα)
  const [measureStart, setMeasureStart] = useState<{ x: number; y: number } | null>(null);
  const [measuredMeters, setMeasuredMeters] = useState<number>(15);

  // Υπολογιστής πτώσης τάσης
  const [vdLength, setVdLength] = useState<number>(18);
  const [vdSection, setVdSection] = useState<number>(2.5);
  const [vdKw, setVdKw] = useState<number>(3.5);
  const [vdAmps, setVdAmps] = useState<number>(16);
  const [vdMode, setVdMode] = useState<"kw" | "a">("kw");
  const [vdSupply, setVdSupply] = useState<"mono" | "tri">(cfg.supply);
  const [vdMaterial, setVdMaterial] = useState<"copper" | "aluminum">("copper");
  const [vdCosPhi, setVdCosPhi] = useState<number>(0.92);
  const [vdLighting, setVdLighting] = useState<boolean>(false);

  const vdResult = useMemo(
    () =>
      calculateVoltageDrop({
        supply: vdSupply,
        lengthMeters: vdLength,
        sectionMm2: vdSection,
        ...(vdMode === "kw" ? { powerKw: vdKw } : { currentAmps: vdAmps }),
        cosPhi: vdCosPhi,
        isLighting: vdLighting,
        material: vdMaterial,
      }),
    [vdSupply, vdLength, vdSection, vdKw, vdAmps, vdMode, vdCosPhi, vdLighting, vdMaterial],
  );

  const deddieRec = useMemo(() => estimatePanelPower(cfg), [cfg]);

  const selectedSymbol = useMemo(
    () => symbols.find((s) => s.id === selectedSymbolId) ?? null,
    [symbols, selectedSymbolId],
  );

  const canUndo = history.past.length > 0;
  const canRedo = history.future.length > 0;

  const handleUndo = useCallback(() => {
    const res = stepUndoPlan(historyRef.current, cfgRef.current.plan);
    if (!res) return;
    setHistoryBoth(res.history);
    applyPlanUpdate(res.plan);
    setSelectedSymbolId((curr) =>
      curr && res.plan.symbols.some((s) => s.id === curr) ? curr : null,
    );
  }, [applyPlanUpdate, setHistoryBoth]);

  const handleRedo = useCallback(() => {
    const res = stepRedoPlan(historyRef.current, cfgRef.current.plan);
    if (!res) return;
    setHistoryBoth(res.history);
    applyPlanUpdate(res.plan);
    setSelectedSymbolId((curr) =>
      curr && res.plan.symbols.some((s) => s.id === curr) ? curr : null,
    );
  }, [applyPlanUpdate, setHistoryBoth]);

  const handleClearPlan = useCallback(() => {
    if (cfgRef.current.plan.rooms.length === 0 && cfgRef.current.plan.symbols.length === 0) return;
    setSelectedSymbolId(null);
    commitPlan({ rooms: [], symbols: [] });
    toast.success("Η κάτοψη καθαρίστηκε. Πατήστε Ctrl+Z για αναίρεση.");
  }, [commitPlan]);

  const resetBgTransform = () => {
    setBgScale(1);
    setBgOffsetX(0);
    setBgOffsetY(0);
    setBgRotation(0);
    setCalibStart(null);
  };

  const rotateSymbolBy = useCallback(
    (id: string, delta = 45) => {
      const currentPlan = cfgRef.current.plan;
      commitPlan({
        ...currentPlan,
        symbols: rotatePlanSymbol(currentPlan.symbols, id, delta),
      });
    },
    [commitPlan],
  );

  const removeSymbol = useCallback(
    (id: string) => {
      const currentPlan = cfgRef.current.plan;
      commitPlan({
        ...currentPlan,
        symbols: currentPlan.symbols.filter((s) => s.id !== id),
      });
      setSelectedSymbolId((curr) => (curr === id ? null : curr));
    },
    [commitPlan],
  );

  // Συντομεύσεις πληκτρολογίου: Ctrl+Z (Undo), Ctrl+Y / Ctrl+Shift+Z (Redo), R (Περιστροφή 45°), Delete
  useEffect(() => {
    if (subView !== "plan") return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName ?? "";
      const isTextControl =
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        Boolean(target?.isContentEditable);

      const mod = e.ctrlKey || e.metaKey;
      if (mod && !e.altKey) {
        if (isTextControl) return;
        const isZ = e.code === "KeyZ" || e.key.toLowerCase() === "z";
        const isY = e.code === "KeyY" || e.key.toLowerCase() === "y";
        if (isZ && !e.shiftKey) {
          e.preventDefault();
          handleUndo();
          return;
        }
        if (isY || (isZ && e.shiftKey)) {
          e.preventDefault();
          handleRedo();
          return;
        }
      }

      if (isTextControl || mod || e.altKey) return;

      if ((e.code === "KeyR" || e.key.toLowerCase() === "r") && selectedSymbolId) {
        e.preventDefault();
        rotateSymbolBy(selectedSymbolId, e.shiftKey ? -45 : 45);
        return;
      }

      if ((e.key === "Delete" || e.key === "Backspace") && selectedSymbolId) {
        e.preventDefault();
        removeSymbol(selectedSymbolId);
        return;
      }

      if (e.key === "Escape") {
        setSelectedSymbolId(null);
        setMeasureStart(null);
        setActiveTool("select");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [subView, selectedSymbolId, handleUndo, handleRedo, rotateSymbolBy, removeSymbol]);

  /** Μετατρέπει συντεταγμένες οθόνης (clientX/Y) σε συντεταγμένες του viewBox (950x620). */
  const pointFromEvent = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return null;
    const ctm = svg.getScreenCTM();
    if (!ctm) return null;
    const pt = svg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const p = pt.matrixTransform(ctm.inverse());
    return { x: p.x, y: p.y };
  };

  // Έναρξη συρσίματος (drag) δωματίου ή συμβόλου — μόνο με το εργαλείο Επιλογής.
  const startDrag = (e: React.PointerEvent, kind: "room" | "symbol", id: string) => {
    if (activeTool !== "select") return;
    const p = pointFromEvent(e.clientX, e.clientY);
    if (!p) return;
    const item =
      kind === "room" ? rooms.find((r) => r.id === id) : symbols.find((s) => s.id === id);
    if (!item) return;
    e.stopPropagation();
    if (kind === "symbol") {
      setSelectedSymbolId(id);
    } else {
      setSelectedSymbolId(null);
    }
    dragRef.current = {
      kind,
      id,
      offsetX: p.x - item.x,
      offsetY: p.y - item.y,
      initialPlan: cfg.plan,
      moved: false,
    };
    setDraggingId(id);
    try {
      svgRef.current?.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const p = pointFromEvent(e.clientX, e.clientY);
    if (!p) return;
    const x = Math.round(p.x - drag.offsetX);
    const y = Math.round(p.y - drag.offsetY);
    const currentPlan = cfgRef.current.plan;
    if (drag.kind === "room") {
      const target = currentPlan.rooms.find((rm) => rm.id === drag.id);
      if (!target || (target.x === x && target.y === y)) return;
      drag.moved = true;
      previewPlan({
        ...currentPlan,
        rooms: currentPlan.rooms.map((rm) => (rm.id === drag.id ? { ...rm, x, y } : rm)),
      });
    } else {
      const target = currentPlan.symbols.find((s) => s.id === drag.id);
      if (!target || (target.x === x && target.y === y)) return;
      drag.moved = true;
      previewPlan({
        ...currentPlan,
        symbols: currentPlan.symbols.map((s) => (s.id === drag.id ? { ...s, x, y } : s)),
      });
    }
  };

  const endDrag = (e: React.PointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;
    setDraggingId(null);
    if (drag.moved) {
      suppressNextCanvasClickRef.current = true;
      setHistoryBoth(recordPlanHistory(historyRef.current, drag.initialPlan, cfgRef.current.plan));
    }
    try {
      if (svgRef.current?.hasPointerCapture(e.pointerId)) {
        svgRef.current.releasePointerCapture(e.pointerId);
      }
    } catch {
      /* ignore */
    }
  };

  // Προσθήκη νέου δωματίου με διαστάσεις
  const addRoom = () => {
    const newRm: PlanRoom = {
      id: `rm${Date.now()}`,
      name: `Δωμάτιο ${rooms.length + 1}`,
      x: 60 + (rooms.length % 2) * 240,
      y: 380,
      wMeters: 3,
      hMeters: 3,
    };
    commitPlan({ ...cfg.plan, rooms: [...rooms, newRm] });
  };

  const updateRoom = (id: string, patch: Partial<PlanRoom>, fieldKey?: string) => {
    commitPlan(
      {
        ...cfg.plan,
        rooms: rooms.map((rm) => (rm.id === id ? { ...rm, ...patch } : rm)),
      },
      fieldKey ? `room:${id}:${fieldKey}` : undefined,
    );
  };

  const removeRoom = (id: string) => {
    commitPlan({ ...cfg.plan, rooms: rooms.filter((rm) => rm.id !== id) });
  };

  // Αυτόματη τοποθέτηση φωτιστικών, διακοπτών και πριζών σε όλα τα δωμάτια
  const autoPopulateElectrical = () => {
    const generated: PlanSymbol[] = [
      {
        id: "sp-panel",
        kind: "panel",
        x: (rooms[0]?.x ?? 60) + 12,
        y: (rooms[0]?.y ?? 60) + 45,
        circuitId: "",
        rotation: 90,
      },
    ];
    const lightCircuit = cfg.circuits[0]?.id ?? "";
    const socketCircuit = cfg.circuits[1]?.id ?? lightCircuit;

    rooms.forEach((rm, idx) => {
      const wPx = rm.wMeters * PLAN_PX_PER_METER;
      const hPx = rm.hMeters * PLAN_PX_PER_METER;
      // Φωτιστικό στο κέντρο
      generated.push({
        id: `auto-l-${idx}`,
        kind: "light",
        x: rm.x + wPx / 2,
        y: rm.y + hPx / 2,
        circuitId: lightCircuit,
        rotation: 0,
      });
      // Διακόπτης κοντά στην είσοδο
      generated.push({
        id: `auto-sw-${idx}`,
        kind: "switch",
        x: rm.x + 22,
        y: rm.y + hPx - 25,
        circuitId: lightCircuit,
        rotation: 0,
      });
      // Πρίζες ανάλογα με τα τετραγωνικά (εκτός αν είναι Λουτρό)
      if (!rm.name.toLowerCase().includes("λουτρ") && !rm.name.toLowerCase().includes("wc")) {
        generated.push({
          id: `auto-sk1-${idx}`,
          kind: "socket",
          x: rm.x + wPx - 14,
          y: rm.y + 35,
          circuitId: socketCircuit,
          rotation: 270,
        });
        if (rm.wMeters * rm.hMeters >= 9) {
          generated.push({
            id: `auto-sk2-${idx}`,
            kind: "socket",
            x: rm.x + wPx / 2,
            y: rm.y + hPx - 12,
            circuitId: socketCircuit,
            rotation: 0,
          });
        }
      } else {
        generated.push({
          id: `auto-ht-${idx}`,
          kind: "heater",
          x: rm.x + wPx / 2,
          y: rm.y + 30,
          circuitId: cfg.circuits[3]?.id ?? socketCircuit,
          rotation: 0,
        });
      }
    });
    setSelectedSymbolId(null);
    commitPlan({ ...cfg.plan, symbols: generated });
  };

  // Συγχρονισμός καταγραφής στοιχείων στην καρτέλα ΥΔΕ
  const syncRoomsToYde = () => {
    const mappedRooms = mapPlanToYdeRooms(cfg.plan);
    onChange({
      ...cfg,
      yde: { ...cfg.yde, rooms: mappedRooms },
    });
    toast.success("Η Καταγραφή Στοιχείων ΕΗΕ (ΥΔΕ) ενημερώθηκε από την κάτοψη.");
  };

  // Κλικ πάνω στον καμβά SVG
  const handleCanvasClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (suppressNextCanvasClickRef.current) {
      suppressNextCanvasClickRef.current = false;
      return;
    }

    const p = pointFromEvent(e.clientX, e.clientY);
    if (!p) return;
    const x = Math.round(p.x);
    const y = Math.round(p.y);

    if (activeTool === "measure") {
      if (!measureStart) {
        setMeasureStart({ x, y });
      } else {
        // Υπολογισμός ορθογώνιας όδευσης καλωδίου (Manhattan distance) σε μέτρα
        const distPx = Math.abs(x - measureStart.x) + Math.abs(y - measureStart.y);
        const meters = Math.max(1, Number((distPx / PLAN_PX_PER_METER).toFixed(1)));
        setMeasuredMeters(meters);
        setVdLength(meters);
        setMeasureStart(null);
        setActiveTool("select");
      }
      return;
    }

    if (activeTool === "calibrate") {
      if (!calibStart) {
        setCalibStart({ x, y });
      } else {
        const nextScale = computeCalibratedScale(bgScale, calibStart, { x, y }, calibMeters);
        if (nextScale !== null) {
          setBgScale(nextScale);
          toast.success(`Το υπόβαθρο βαθμονομήθηκε (${Math.round(nextScale * 100)}%).`);
        } else {
          toast.error("Επιλέξτε δύο διακριτά σημεία και έγκυρο μήκος σε μέτρα.");
        }
        setCalibStart(null);
        setActiveTool("select");
      }
      return;
    }

    if (activeTool === "select") {
      setSelectedSymbolId(null);
      return;
    }

    const id = `sym-${Date.now()}`;
    const newSym: PlanSymbol = {
      id,
      kind: activeTool,
      x,
      y,
      circuitId: activeTool === "panel" || activeTool === "earth" ? "" : selectedCircuitId,
      rotation: 0,
    };
    setSelectedSymbolId(id);
    commitPlan({ ...cfg.plan, symbols: [...symbols, newSym] });
  };

  const handleBgUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setBgImage(String(reader.result));
    reader.readAsDataURL(file);
  };

  const handleExportSvg = () => {
    const svg = svgRef.current;
    if (!svg) return;
    const clone = svg.cloneNode(true) as SVGSVGElement;
    clone.querySelectorAll("[data-ui-only='true']").forEach((el) => el.remove());
    downloadSvg(clone, `${fileSlug(cfg.project || cfg.panelName)}-katopsi.svg`);
  };

  const circuitLabelFor = (circuitId: string) => {
    const idx = cfg.circuits.findIndex((c) => c.id === circuitId);
    return idx >= 0 ? circuitCode(idx) : "";
  };

  const actionButtonClass =
    "flex h-auto w-full justify-start gap-2 px-3 py-2 text-left text-xs font-medium";

  const selectedRotation = normalizeRotation(selectedSymbol?.rotation ?? 0);

  return (
    <div className="flex h-full flex-col">
      {/* Επάνω μπάρα εργαλείων */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-card px-4 py-2.5 print:hidden">
        <div className="flex rounded-md border border-input bg-muted p-0.5">
          <button
            type="button"
            onClick={() => setSubView("plan")}
            className={cn(
              "flex items-center gap-1.5 rounded px-3 py-1 text-xs font-medium",
              subView === "plan" ? "bg-primary text-primary-foreground" : "text-muted-foreground",
            )}
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            Σχεδιαστής Κάτοψης 2D
          </button>
          <button
            type="button"
            onClick={() => setSubView("calc")}
            className={cn(
              "flex items-center gap-1.5 rounded px-3 py-1 text-xs font-medium",
              subView === "calc" ? "bg-primary text-primary-foreground" : "text-muted-foreground",
            )}
          >
            <Calculator className="h-3.5 w-3.5" />
            Πτώση Τάσης & Παροχή ΔΕΔΔΗΕ
          </button>
        </div>

        {subView === "plan" && (
          <div className="flex items-center gap-1.5" role="toolbar" aria-label="Ιστορικό κάτοψης">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleUndo}
              disabled={!canUndo}
              title="Αναίρεση (Ctrl+Z)"
              className="h-8 gap-1.5 px-2.5 text-xs"
            >
              <Undo2 className="h-3.5 w-3.5" />
              Αναίρεση
              <span className="hidden rounded bg-muted px-1 py-0.5 font-mono text-[10px] text-muted-foreground sm:inline">
                Ctrl+Z
              </span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleRedo}
              disabled={!canRedo}
              title="Επανάληψη (Ctrl+Y)"
              className="h-8 gap-1.5 px-2.5 text-xs"
            >
              <Redo2 className="h-3.5 w-3.5" />
              Επανάληψη
              <span className="hidden rounded bg-muted px-1 py-0.5 font-mono text-[10px] text-muted-foreground sm:inline">
                Ctrl+Y
              </span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => aiInputRef.current?.click()}
              disabled={aiScanning}
              title="Αυτόματη αναγνώριση χώρων και συμβόλων από PDF ή εικόνα κάτοψης με AI"
              className="h-8 gap-1.5 px-2.5 text-xs"
            >
              {aiScanning ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5 text-electric-ink" />
              )}
              {aiScanning ? "Ανάλυση AI…" : "Εισαγωγή Κάτοψης (PDF / Εικόνα) με AI"}
            </Button>
            <input
              ref={aiInputRef}
              type="file"
              accept="image/jpeg,image/png,application/pdf,.pdf"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleAiFloorplanFile(f);
              }}
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleClearPlan}
              disabled={rooms.length === 0 && symbols.length === 0}
              title="Διαγραφή όλων των δωματίων και συμβόλων με ένα κλικ"
              className="h-8 gap-1.5 px-2.5 text-xs text-destructive hover:text-destructive"
            >
              <Eraser className="h-3.5 w-3.5" />
              Καθαρισμός Κάτοψης
            </Button>
          </div>
        )}
      </div>

      {subView === "plan" ? (
        <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
          {/* Πλαϊνό πάνελ: δωμάτια, υπόβαθρο, σύμβολα και ενέργειες */}
          <aside className="w-full shrink-0 space-y-3 overflow-y-auto border-b border-border bg-card p-3 lg:w-76 lg:border-b-0 lg:border-r print:hidden">
            {/* Δωμάτια */}
            <div className="space-y-2 rounded-md border border-border p-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold">Δωμάτια</span>
                <Button size="sm" variant="outline" className="h-7 px-2" onClick={addRoom}>
                  <Plus className="h-3.5 w-3.5" />
                </Button>
              </div>
              <div className="space-y-2">
                {rooms.map((rm) => (
                  <div key={rm.id} className="space-y-1 rounded border border-border p-2">
                    <div className="flex items-center gap-1">
                      <Input
                        aria-label="Όνομα δωματίου"
                        value={rm.name}
                        onChange={(e) => updateRoom(rm.id, { name: e.target.value }, "name")}
                        className="h-8 bg-card text-sm"
                      />
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 shrink-0 text-muted-foreground hover:text-destructive"
                        aria-label="Διαγραφή δωματίου"
                        onClick={() => removeRoom(rm.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      <Label className="text-[11px] text-muted-foreground">
                        Πλάτος (μ)
                        <Input
                          type="number"
                          min={1}
                          step={0.5}
                          value={rm.wMeters}
                          onChange={(e) =>
                            updateRoom(rm.id, { wMeters: Number(e.target.value) || 1 }, "w")
                          }
                          className="mt-1 h-7 bg-card font-mono text-xs"
                        />
                      </Label>
                      <Label className="text-[11px] text-muted-foreground">
                        Ύψος (μ)
                        <Input
                          type="number"
                          min={1}
                          step={0.5}
                          value={rm.hMeters}
                          onChange={(e) =>
                            updateRoom(rm.id, { hMeters: Number(e.target.value) || 1 }, "h")
                          }
                          className="mt-1 h-7 bg-card font-mono text-xs"
                        />
                      </Label>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Υπόβαθρο κάτοψης */}
            <div className="space-y-2 rounded-md border border-border p-3">
              <span className="text-sm font-semibold">Υπόβαθρο Κάτοψης</span>
              <label className="flex cursor-pointer items-center justify-center gap-1.5 rounded border border-dashed border-input px-2 py-2 text-[11px] hover:bg-accent">
                <ImagePlus className="h-3.5 w-3.5" />
                Εισαγωγή εικόνας (σκαρίφημα / φωτογραφία)
                <input type="file" accept="image/*" onChange={handleBgUpload} className="hidden" />
              </label>
              {bgImage && (
                <div className="space-y-2">
                  <Label className="text-[11px] text-muted-foreground">
                    Διαφάνεια: {Math.round(bgOpacity * 100)}%
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={bgOpacity}
                      onChange={(e) => setBgOpacity(Number(e.target.value))}
                      className="mt-1 w-full"
                    />
                  </Label>
                  <Label className="text-[11px] text-muted-foreground">
                    Κλίμακα: {Math.round(bgScale * 100)}%
                    <input
                      type="range"
                      min={0.25}
                      max={2.5}
                      step={0.05}
                      value={Math.min(2.5, Math.max(0.25, bgScale))}
                      onChange={(e) => setBgScale(Number(e.target.value))}
                      className="mt-1 w-full"
                    />
                  </Label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <Label className="text-[11px] text-muted-foreground">
                      Θέση X: {bgOffsetX}
                      <input
                        type="range"
                        min={-300}
                        max={300}
                        step={5}
                        value={bgOffsetX}
                        onChange={(e) => setBgOffsetX(Number(e.target.value))}
                        className="mt-1 w-full"
                      />
                    </Label>
                    <Label className="text-[11px] text-muted-foreground">
                      Θέση Y: {bgOffsetY}
                      <input
                        type="range"
                        min={-300}
                        max={300}
                        step={5}
                        value={bgOffsetY}
                        onChange={(e) => setBgOffsetY(Number(e.target.value))}
                        className="mt-1 w-full"
                      />
                    </Label>
                  </div>
                  <Label className="text-[11px] text-muted-foreground">
                    Περιστροφή: {bgRotation}°
                    <input
                      type="range"
                      min={-180}
                      max={180}
                      step={1}
                      value={bgRotation}
                      onChange={(e) => setBgRotation(Number(e.target.value))}
                      className="mt-1 w-full"
                    />
                  </Label>
                  <div className="space-y-1.5 rounded border border-border/70 bg-muted/40 p-2">
                    <Label className="text-[11px] text-muted-foreground">
                      Πραγματικό μήκος αναφοράς (μ)
                      <Input
                        type="number"
                        min={0.5}
                        step={0.5}
                        value={calibMeters}
                        onChange={(e) => setCalibMeters(Math.max(0.5, Number(e.target.value) || 1))}
                        className="mt-1 h-7 bg-card font-mono text-xs"
                      />
                    </Label>
                    <Button
                      type="button"
                      size="sm"
                      variant={activeTool === "calibrate" ? "default" : "outline"}
                      className="h-7 w-full gap-1.5 text-[11px]"
                      onClick={() => {
                        setCalibStart(null);
                        setActiveTool((t) => (t === "calibrate" ? "select" : "calibrate"));
                      }}
                    >
                      <Crosshair className="h-3.5 w-3.5" />
                      {activeTool === "calibrate"
                        ? calibStart
                          ? "Κλικ στο 2ο σημείο…"
                          : "Κλικ στο 1ο σημείο…"
                        : "Βαθμονόμηση 2 σημείων"}
                    </Button>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-[11px]"
                      onClick={resetBgTransform}
                    >
                      Επαναφορά
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-[11px]"
                      onClick={() => {
                        setBgImage(null);
                        resetBgTransform();
                      }}
                    >
                      Αφαίρεση
                    </Button>
                  </div>
                </div>
              )}
            </div>

            {/* Παλέτα Συμβόλων IEC 60617 & Μέτρηση Πτώσης Τάσης */}
            <div className="space-y-2 rounded-md border border-border p-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold">Σύμβολα IEC 60617 (ΥΔΕ)</span>
              </div>
              <div>
                <Label className="text-[11px] text-muted-foreground">Γραμμή Πίνακα:</Label>
                <select
                  value={selectedCircuitId}
                  onChange={(e) => setSelectedCircuitId(e.target.value)}
                  className="mt-1 h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
                >
                  {cfg.circuits.map((c, i) => (
                    <option key={c.id} value={c.id}>
                      {circuitCode(i)} - {c.description} ({c.amps}A)
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={() => setActiveTool("select")}
                className={cn(
                  "flex w-full items-center gap-1.5 rounded border px-2 py-1.5 text-left text-[11px] font-medium transition-colors",
                  activeTool === "select"
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-input hover:bg-accent",
                )}
              >
                <MousePointer2 className="h-3.5 w-3.5" />
                Επιλογή / Μετακίνηση / Περιστροφή (R)
              </button>

              <div className="grid grid-cols-2 gap-1.5">
                {PLAN_SYMBOL_KINDS.map((kind) => {
                  const isActive = activeTool === kind;
                  return (
                    <button
                      key={kind}
                      type="button"
                      onClick={() => setActiveTool(kind)}
                      className={cn(
                        "flex items-center gap-1.5 rounded border px-1.5 py-1.5 text-left text-[11px] leading-tight transition-colors",
                        isActive
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-input hover:bg-accent",
                      )}
                    >
                      <svg viewBox="-20 -18 40 36" className="h-5 w-5 shrink-0" aria-hidden="true">
                        <PlanSymbolGlyph
                          kind={kind}
                          stroke={isActive ? "#ffffff" : "#0f172a"}
                          fillBg={isActive ? "transparent" : "#ffffff"}
                        />
                      </svg>
                      <span className="line-clamp-2">{SYMBOL_LABELS[kind]}</span>
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-muted-foreground">
                Κλικ για τοποθέτηση, <strong>R</strong> για περιστροφή ανά 45°, διπλό κλικ ή{" "}
                <strong>Delete</strong> για διαγραφή.
              </p>

              <Button
                size="sm"
                variant={activeTool === "measure" ? "default" : "outline"}
                className="mt-2 w-full"
                onClick={() => {
                  setMeasureStart(null);
                  setActiveTool("measure");
                }}
              >
                <Ruler className="h-3.5 w-3.5" />
                Μέτρηση Πτώσης Τάσης (2 κλικ)
              </Button>
              <p className="text-[11px] text-muted-foreground">
                Τελευταία μέτρηση: <strong>{measuredMeters} m</strong> (ΔV:{" "}
                <strong>{vdResult.deltaPercent}%</strong>)
              </p>
            </div>

            {/* Ενέργειες */}
            <div className="space-y-2 rounded-md border border-border p-3">
              <span className="text-sm font-semibold">Ενέργειες</span>
              <Button
                size="sm"
                variant="outline"
                className={actionButtonClass}
                onClick={autoPopulateElectrical}
              >
                <Wand2 className="h-3.5 w-3.5" />
                Αυτόματη τοποθέτηση συμβόλων
              </Button>
              <Button
                size="sm"
                variant="outline"
                className={actionButtonClass}
                onClick={syncRoomsToYde}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Συγχρονισμός με Έντυπα ΥΔΕ
              </Button>
              <label className="flex cursor-pointer items-center gap-2 px-1 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  checked={autoSyncYde}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setAutoSyncYde(checked);
                    if (checked) {
                      onChange({
                        ...cfg,
                        yde: { ...cfg.yde, rooms: mapPlanToYdeRooms(cfg.plan) },
                      });
                    }
                  }}
                  className="h-3.5 w-3.5 accent-primary"
                />
                Αυτόματος συγχρονισμός με ΥΔΕ
              </label>
              <Button
                size="sm"
                variant="outline"
                className={actionButtonClass}
                onClick={handleExportSvg}
              >
                <Download className="h-3.5 w-3.5" />
                Λήψη κάτοψης SVG
              </Button>
              <Button
                size="sm"
                variant="outline"
                className={actionButtonClass}
                onClick={() => window.print()}
              >
                <Printer className="h-3.5 w-3.5" />
                Εκτύπωση κάτοψης
              </Button>
            </div>
          </aside>

          {/* Καμβάς SVG Κάτοψης & Μπάρα Επιλογής */}
          <div className="bg-drafting flex min-w-0 flex-1 flex-col overflow-auto p-4 print:p-0">
            {/* Μπάρα επιλογής συμβόλου */}
            <div
              className="mx-auto mb-3 flex w-full max-w-[1220px] flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-card px-3 py-2 text-xs shadow-xs print:hidden"
              role="region"
              aria-label="Μπάρα επιλογής συμβόλου"
            >
              {selectedSymbol ? (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <svg viewBox="-20 -18 40 36" className="h-5 w-5 shrink-0" aria-hidden="true">
                      <g transform={`rotate(${selectedRotation})`}>
                        <PlanSymbolGlyph kind={selectedSymbol.kind} />
                      </g>
                    </svg>
                    <span className="font-semibold text-foreground">
                      {SYMBOL_LABELS[selectedSymbol.kind]}
                    </span>
                    <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">
                      Γωνία: {selectedRotation}°
                    </span>
                    {selectedSymbol.kind !== "panel" && selectedSymbol.kind !== "earth" && (
                      <select
                        aria-label="Γραμμή επιλεγμένου συμβόλου"
                        value={selectedSymbol.circuitId}
                        onChange={(e) =>
                          commitPlan({
                            ...cfg.plan,
                            symbols: symbols.map((s) =>
                              s.id === selectedSymbol.id ? { ...s, circuitId: e.target.value } : s,
                            ),
                          })
                        }
                        className="h-7 rounded border border-input bg-background px-1.5 text-xs"
                      >
                        <option value="">Χωρίς γραμμή</option>
                        {cfg.circuits.map((c, i) => (
                          <option key={c.id} value={c.id}>
                            {circuitCode(i)} - {c.description}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => rotateSymbolBy(selectedSymbol.id, -45)}
                      title="Περιστροφή αριστερόστροφα -45° (Shift+R)"
                      className="h-7 gap-1 px-2 text-xs"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      -45°
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="default"
                      onClick={() => rotateSymbolBy(selectedSymbol.id, 45)}
                      title="Περιστροφή δεξιόστροφα +45° (R)"
                      className="h-7 gap-1.5 px-2.5 text-xs"
                    >
                      <RotateCw className="h-3.5 w-3.5" />
                      Περιστροφή 45° (R)
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => removeSymbol(selectedSymbol.id)}
                      title="Διαγραφή συμβόλου (Delete)"
                      className="h-7 gap-1 px-2 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Διαγραφή
                    </Button>
                  </div>
                </>
              ) : (
                <>
                  <span className="text-muted-foreground">
                    Κάντε κλικ σε ένα σύμβολο στην κάτοψη για επιλογή, ευθυγράμμιση στον τοίχο (
                    <strong>R</strong>) ή διαγραφή.
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled
                    className="h-7 gap-1.5 px-2.5 text-xs"
                  >
                    <RotateCw className="h-3.5 w-3.5" />
                    Περιστροφή 45° (R)
                  </Button>
                </>
              )}
            </div>

            <div className="mx-auto w-full max-w-[1220px] bg-white p-3 shadow-sheet print:shadow-none">
              <svg
                ref={svgRef}
                xmlns="http://www.w3.org/2000/svg"
                viewBox={`0 0 ${CANVAS_W} ${CANVAS_H}`}
                fontFamily="Arial"
                onClick={handleCanvasClick}
                onPointerMove={handlePointerMove}
                onPointerUp={endDrag}
                onPointerCancel={endDrag}
                style={{ touchAction: "none" }}
                className={cn(
                  "w-full border border-slate-400 bg-white",
                  activeTool === "select" ? "cursor-move" : "cursor-crosshair",
                )}
              >
                {bgImage && (
                  <image
                    href={bgImage}
                    x="20"
                    y="20"
                    width="910"
                    height="500"
                    opacity={bgOpacity}
                    preserveAspectRatio="xMidYMid meet"
                    transform={`translate(${bgOffsetX}, ${bgOffsetY}) translate(475, 270) rotate(${bgRotation}) scale(${bgScale}) translate(-475, -270)`}
                  />
                )}

                {rooms.map((rm) => {
                  const w = rm.wMeters * PLAN_PX_PER_METER;
                  const h = rm.hMeters * PLAN_PX_PER_METER;
                  const active = draggingId === rm.id;
                  return (
                    <g
                      key={rm.id}
                      onPointerDown={(e) => startDrag(e, "room", rm.id)}
                      className={activeTool === "select" ? "cursor-move" : undefined}
                    >
                      <rect
                        x={rm.x}
                        y={rm.y}
                        width={w}
                        height={h}
                        fill={bgImage ? "transparent" : "#f8fafc"}
                        stroke={active ? "#2563eb" : "#0f172a"}
                        strokeWidth={active ? 5 : 4}
                      />
                      <path
                        d={`M ${rm.x + 12} ${rm.y + h} A 30 30 0 0 1 ${rm.x + 42} ${rm.y + h - 30} L ${rm.x + 42} ${rm.y + h}`}
                        fill="none"
                        stroke="#0f172a"
                        strokeWidth="1.5"
                      />
                      <text
                        x={rm.x + w / 2}
                        y={rm.y + 22}
                        textAnchor="middle"
                        fontSize="12"
                        fontWeight="bold"
                        fontFamily="Arial"
                        fill="#1e293b"
                      >
                        {rm.name}
                      </text>
                      <text
                        x={rm.x + w / 2}
                        y={rm.y + 36}
                        textAnchor="middle"
                        fontSize="10"
                        fontFamily="Arial"
                        fill="#64748b"
                      >
                        {rm.wMeters}μ x {rm.hMeters}μ ({(rm.wMeters * rm.hMeters).toFixed(1)} τ.μ.)
                      </text>
                    </g>
                  );
                })}

                {symbols.map((sym) => {
                  const code = circuitLabelFor(sym.circuitId);
                  const rot = normalizeRotation(sym.rotation ?? 0);
                  const isSelected = sym.id === selectedSymbolId;
                  return (
                    <g
                      key={sym.id}
                      transform={`translate(${sym.x}, ${sym.y})`}
                      onPointerDown={(e) => startDrag(e, "symbol", sym.id)}
                      onClick={(e) => {
                        if (activeTool === "select") {
                          e.stopPropagation();
                          setSelectedSymbolId(sym.id);
                        }
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        removeSymbol(sym.id);
                      }}
                      className={activeTool === "select" ? "cursor-move" : undefined}
                    >
                      {/* Αόρατη περιοχή κλικ για εύκολη επιλογή λεπτών συμβόλων */}
                      <circle r="15" fill="transparent" data-ui-only="true" />
                      {isSelected && (
                        <circle
                          r="17"
                          fill="rgba(37, 99, 235, 0.08)"
                          stroke="#2563eb"
                          strokeWidth="1.5"
                          strokeDasharray="3 2"
                          data-ui-only="true"
                        />
                      )}
                      <g transform={`rotate(${rot})`}>
                        <PlanSymbolGlyph kind={sym.kind} />
                      </g>
                      {sym.kind === "panel" && (
                        <text
                          transform={`rotate(${rot}) translate(0, -17) rotate(${-rot})`}
                          textAnchor="middle"
                          dominantBaseline="central"
                          fontSize="10"
                          fontWeight="bold"
                          fontFamily="Arial"
                          fill="#0f172a"
                        >
                          Γ.Π.
                        </text>
                      )}
                      {code && (
                        <text
                          transform={`rotate(${rot}) translate(17, 0) rotate(${-rot})`}
                          textAnchor="middle"
                          dominantBaseline="central"
                          fontSize="10"
                          fontWeight="bold"
                          fontFamily="Arial"
                          fill="#0369a1"
                        >
                          {code}
                        </text>
                      )}
                    </g>
                  );
                })}

                {activeTool === "measure" && measureStart && (
                  <g data-ui-only="true">
                    <circle
                      cx={measureStart.x}
                      cy={measureStart.y}
                      r="5"
                      fill="#2563eb"
                      stroke="#ffffff"
                      strokeWidth="1.5"
                    />
                  </g>
                )}
                {activeTool === "calibrate" && calibStart && (
                  <g data-ui-only="true">
                    <circle
                      cx={calibStart.x}
                      cy={calibStart.y}
                      r="6"
                      fill="#dc2626"
                      stroke="#ffffff"
                      strokeWidth="1.5"
                    />
                  </g>
                )}

                {/* ΥΠΟΜΝΗΜΑ Συμβόλων IEC 60617 / ΥΔΕ */}
                <g aria-label="Υπόμνημα συμβόλων">
                  <rect
                    x="935"
                    y="20"
                    width="235"
                    height="505"
                    fill="#ffffff"
                    stroke="#0f172a"
                    strokeWidth="1.8"
                  />
                  <line x1="935" y1="52" x2="1170" y2="52" stroke="#0f172a" strokeWidth="1.6" />
                  <text
                    x="1052.5"
                    y="41"
                    textAnchor="middle"
                    fontSize="14"
                    fontWeight="bold"
                    fontFamily="Arial"
                    fill="#0f172a"
                  >
                    ΥΠΟΜΝΗΜΑ
                  </text>
                  {PLAN_SYMBOL_KINDS.map((kind, i) => {
                    const rowY = 74 + i * 32;
                    return (
                      <g key={kind}>
                        <g transform={`translate(966, ${rowY}) scale(0.8)`}>
                          <PlanSymbolGlyph kind={kind} />
                        </g>
                        <text
                          x="996"
                          y={rowY + 3.5}
                          fontSize="9.5"
                          fontWeight="bold"
                          fontFamily="Arial"
                          fill="#0f172a"
                        >
                          {LEGEND_LABELS[kind]}
                        </text>
                      </g>
                    );
                  })}
                </g>

                {/* Κάτω Υπόμνημα Χρησιμοποιούμενων Συμβόλων IEC 60617 (πλέγμα 2x3) */}
                <g aria-label="Υπόμνημα χρησιμοποιούμενων συμβόλων IEC 60617">
                  <rect
                    x="20"
                    y="535"
                    width="1150"
                    height="100"
                    fill="#ffffff"
                    stroke="#0f172a"
                    strokeWidth="1.4"
                  />
                  <line x1="20" y1="559" x2="1170" y2="559" stroke="#0f172a" strokeWidth="1" />
                  <text
                    x="34"
                    y="551"
                    fontSize="11"
                    fontWeight="bold"
                    fontFamily="Arial"
                    fill="#0f172a"
                  >
                    ΥΠΟΜΝΗΜΑ ΣΥΜΒΟΛΩΝ IEC 60617
                  </text>
                  {usedLegendKinds.map((item, idx) => {
                    const col = idx % 3;
                    const row = Math.floor(idx / 3);
                    const cellX = 36 + col * 380;
                    const cellY = 582 + row * 34;
                    return (
                      <g key={item.kind}>
                        <g transform={`translate(${cellX + 14}, ${cellY}) scale(0.75)`}>
                          <PlanSymbolGlyph kind={item.kind} />
                        </g>
                        <text
                          x={cellX + 42}
                          y={cellY + 4}
                          fontSize="10.5"
                          fontWeight="bold"
                          fontFamily="Arial"
                          fill="#0f172a"
                        >
                          {LEGEND_LABELS[item.kind]}
                          {item.count > 0 ? ` (${item.count})` : ""}
                        </text>
                      </g>
                    );
                  })}
                </g>

                {/* Καρτούλα Τίτλου CAD (ίδια δομή με Μονογραμμικό) */}
                <g aria-label="Καρτούλα τίτλου CAD">
                  <rect
                    x="20"
                    y="645"
                    width="1150"
                    height="100"
                    fill="#ffffff"
                    stroke="#0f172a"
                    strokeWidth="1.6"
                  />
                  <line x1="20" y1="675" x2="940" y2="675" stroke="#0f172a" strokeWidth="1.1" />
                  <line x1="940" y1="645" x2="940" y2="745" stroke="#0f172a" strokeWidth="1.4" />
                  <line x1="480" y1="675" x2="480" y2="745" stroke="#0f172a" strokeWidth="1" />
                  <line x1="20" y1="710" x2="940" y2="710" stroke="#0f172a" strokeWidth="1" />
                  <text
                    x="34"
                    y="665"
                    fontSize="13"
                    fontWeight="bold"
                    fontFamily="Arial"
                    fill="#0f172a"
                  >
                    ΚΑΤΟΨΗ ΗΛΕΚΤΡΟΛΟΓΙΚΗΣ ΕΓΚΑΤΑΣΤΑΣΗΣ
                  </text>
                  <text x="34" y="697" fontSize="11" fontFamily="Arial" fill="#0f172a">
                    <tspan fontWeight="bold">Έργο:</tspan> {cfg.project || "—"}
                  </text>
                  <text x="494" y="697" fontSize="11" fontFamily="Arial" fill="#0f172a">
                    <tspan fontWeight="bold">Ιδιοκτήτης:</tspan> {cfg.yde.ownerName || "—"}
                  </text>
                  <text x="34" y="732" fontSize="11" fontFamily="Arial" fill="#0f172a">
                    <tspan fontWeight="bold">Μελετητής:</tspan>{" "}
                    {cfg.designer || installer.name || "—"}
                  </text>
                  <text x="494" y="732" fontSize="11" fontFamily="Arial" fill="#0f172a">
                    <tspan fontWeight="bold">Ημερομηνία:</tspan>{" "}
                    {cfg.date || new Date().toLocaleDateString("el-GR")}
                  </text>
                  <text
                    x="1055"
                    y="661"
                    textAnchor="middle"
                    fontSize="9"
                    fontWeight="bold"
                    fontFamily="Arial"
                    fill="#334155"
                  >
                    ΣΦΡΑΓΙΔΑ – ΥΠΟΓΡΑΦΗ
                  </text>
                  {installer.stampImage && installer.signatureImage ? (
                    <>
                      <image
                        href={installer.stampImage}
                        x="950"
                        y="667"
                        width="100"
                        height="72"
                        preserveAspectRatio="xMidYMid meet"
                      />
                      <image
                        href={installer.signatureImage}
                        x="1058"
                        y="667"
                        width="100"
                        height="72"
                        preserveAspectRatio="xMidYMid meet"
                      />
                    </>
                  ) : installer.stampImage ? (
                    <image
                      href={installer.stampImage}
                      x="965"
                      y="667"
                      width="180"
                      height="72"
                      preserveAspectRatio="xMidYMid meet"
                    />
                  ) : installer.signatureImage ? (
                    <image
                      href={installer.signatureImage}
                      x="965"
                      y="667"
                      width="180"
                      height="72"
                      preserveAspectRatio="xMidYMid meet"
                    />
                  ) : null}
                </g>
              </svg>
            </div>
          </div>
        </div>
      ) : (
        /* Υπολογισμοί: Πτώση τάσης & Παροχή ΔΕΔΔΗΕ */
        <div className="flex-1 overflow-y-auto bg-drafting p-5 print:p-0">
          <div className="mx-auto max-w-4xl space-y-6">
            <section className="rounded-lg border border-border bg-card p-5 shadow-xs">
              <h3 className="mb-4 flex items-center gap-2 text-sm font-semibold tracking-tight">
                <Scale className="h-4 w-4 text-electric-ink" />
                Υπολογισμός Πτώσης Τάσης
              </h3>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <span className="text-xs font-medium text-muted-foreground">Δίκτυο</span>
                  <div className="grid auto-cols-fr grid-flow-col gap-1 rounded-md border border-input bg-muted p-1">
                    {(["mono", "tri"] as const).map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setVdSupply(s)}
                        className={cn(
                          "rounded-[5px] px-2 py-1.5 text-[13px] font-medium transition-colors",
                          vdSupply === s
                            ? "bg-primary text-primary-foreground shadow-xs"
                            : "text-muted-foreground hover:bg-card hover:text-foreground",
                        )}
                      >
                        {s === "mono" ? "Μονοφασικό (1Φ)" : "Τριφασικό (3Φ)"}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="space-y-1.5">
                  <span className="text-xs font-medium text-muted-foreground">Υλικό αγωγού</span>
                  <div className="grid auto-cols-fr grid-flow-col gap-1 rounded-md border border-input bg-muted p-1">
                    {(["copper", "aluminum"] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setVdMaterial(m)}
                        className={cn(
                          "rounded-[5px] px-2 py-1.5 text-[13px] font-medium transition-colors",
                          vdMaterial === m
                            ? "bg-primary text-primary-foreground shadow-xs"
                            : "text-muted-foreground hover:bg-card hover:text-foreground",
                        )}
                      >
                        {m === "copper" ? "Χαλκός (Cu)" : "Αλουμίνιο (Al)"}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <span className="text-xs font-medium text-muted-foreground">
                    Στοιχείο εισόδου
                  </span>
                  <div className="grid auto-cols-fr grid-flow-col gap-1 rounded-md border border-input bg-muted p-1 sm:max-w-md">
                    {(["kw", "a"] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setVdMode(m)}
                        className={cn(
                          "rounded-[5px] px-2 py-1.5 text-[13px] font-medium transition-colors",
                          vdMode === m
                            ? "bg-primary text-primary-foreground shadow-xs"
                            : "text-muted-foreground hover:bg-card hover:text-foreground",
                        )}
                      >
                        {m === "kw" ? "Ισχύς (kW)" : "Ρεύμα (A)"}
                      </button>
                    ))}
                  </div>
                </div>
                <Label className="text-xs font-medium text-muted-foreground">
                  Μήκος γραμμής (m)
                  <Input
                    type="number"
                    min={1}
                    value={vdLength}
                    onChange={(e) => setVdLength(Number(e.target.value) || 0)}
                    className="mt-1.5 bg-card font-mono text-[13px]"
                  />
                </Label>
                <Label className="text-xs font-medium text-muted-foreground">
                  Διατομή αγωγού (mm²)
                  <select
                    value={vdSection}
                    onChange={(e) => setVdSection(Number(e.target.value))}
                    className="mt-1.5 h-9 w-full rounded-md border border-input bg-card px-2 font-mono text-[13px]"
                  >
                    {SECTIONS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </Label>
                {vdMode === "kw" ? (
                  <>
                    <Label className="text-xs font-medium text-muted-foreground">
                      Ισχύς φορτίου (kW)
                      <Input
                        type="number"
                        min={0}
                        step={0.1}
                        value={vdKw}
                        onChange={(e) => setVdKw(Number(e.target.value) || 0)}
                        className="mt-1.5 bg-card font-mono text-[13px]"
                      />
                    </Label>
                    <Label className="text-xs font-medium text-muted-foreground">
                      Συντελεστής ισχύος (cosφ)
                      <Input
                        type="number"
                        min={0.5}
                        max={1}
                        step={0.01}
                        value={vdCosPhi}
                        onChange={(e) => setVdCosPhi(Number(e.target.value) || 0.9)}
                        className="mt-1.5 bg-card font-mono text-[13px]"
                      />
                    </Label>
                  </>
                ) : (
                  <Label className="text-xs font-medium text-muted-foreground">
                    Ρεύμα φορτίου (A)
                    <Input
                      type="number"
                      min={0}
                      step={0.5}
                      value={vdAmps}
                      onChange={(e) => setVdAmps(Number(e.target.value) || 0)}
                      className="mt-1.5 bg-card font-mono text-[13px]"
                    />
                  </Label>
                )}
                <Label className="flex items-center gap-2 self-end text-[13px] sm:col-span-2">
                  <input
                    type="checkbox"
                    checked={vdLighting}
                    onChange={(e) => setVdLighting(e.target.checked)}
                  />
                  Γραμμή φωτισμού (όριο πτώσης τάσης 3% αντί 4% ΕΛΟΤ HD 384)
                </Label>
              </div>
              <div
                className={cn(
                  "mt-4 rounded-md border px-3 py-2 text-sm",
                  vdResult.ok
                    ? "border-electric/40 bg-electric-soft/50"
                    : "border-destructive/40 bg-destructive/5",
                )}
              >
                Ρεύμα γραμμής: <strong>{vdResult.currentAmps} A</strong> · Πτώση τάσης:{" "}
                <strong>
                  {vdResult.deltaVolts} V ({vdResult.deltaPercent}%)
                </strong>{" "}
                · Όριο ΕΛΟΤ HD 384: {vdResult.maxAllowedPercent}% ·{" "}
                {vdResult.ok ? (
                  <strong className="text-electric-ink">Εντός ορίων</strong>
                ) : (
                  <>
                    <strong className="text-destructive">Εκτός ορίων</strong> — Προτεινόμενη
                    διατομή: <strong>{vdResult.recommendedSection} mm²</strong>.
                  </>
                )}
              </div>
            </section>

            <section className="rounded-lg border border-border bg-card p-5 shadow-xs">
              <h3 className="mb-4 flex items-center gap-2 text-sm font-semibold tracking-tight">
                <Zap className="h-4 w-4 text-electric-ink" />
                Εκτίμηση Παροχής ΔΕΔΔΗΕ
              </h3>
              <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-3">
                <div>
                  <dt className="text-xs text-muted-foreground">Εγκατεστημένη ισχύς</dt>
                  <dd className="font-mono">{deddieRec.installedKw} kW</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Ισχύς αιχμής (με ετεροχρονισμό)</dt>
                  <dd className="font-mono">{deddieRec.demandKw} kW</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Προτεινόμενη παροχή</dt>
                  <dd className="font-mono">{deddieRec.deddieNumber}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Γενική ασφάλεια</dt>
                  <dd className="font-mono">{deddieRec.mainFuseAmps} A</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Καλώδιο παροχής</dt>
                  <dd className="font-mono">{deddieRec.supplyCable}</dd>
                </div>
              </dl>
              {cfg.supply === "tri" && (
                <Button
                  size="sm"
                  variant="outline"
                  className="mt-4"
                  onClick={() =>
                    onChange({ ...cfg, circuits: balanceThreePhaseCircuits(cfg.circuits) })
                  }
                >
                  <Wand2 className="h-3.5 w-3.5" />
                  Εξισορρόπηση φάσεων L1/L2/L3
                </Button>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
