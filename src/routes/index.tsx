import { createFileRoute } from "@tanstack/react-router";
import { fallback, zodValidator } from "@tanstack/zod-adapter";
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FolderKanban,
  Minus,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Printer,
  UserCog,
  Zap,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";
import { BomTable } from "@/components/panel/BomTable";
import { Diagram } from "@/components/panel/Diagram";
import { ElectricianProfileDialog } from "@/components/panel/ElectricianProfileDialog";
import { FloorPlanTab } from "@/components/panel/FloorPlanTab";
import { PanelForm } from "@/components/panel/PanelForm";
import { PanelListPrint } from "@/components/panel/PanelListPrint";
import { PinchPanViewport } from "@/components/panel/PinchPanViewport";
import {
  PrintOrientationToggle,
  type PrintOrientation,
} from "@/components/panel/print-orientation";
import { ProjectBar } from "@/components/panel/ProjectBar";
import { ScanDialog } from "@/components/panel/ScanDialog";
import { YdeTab, type YdeView } from "@/components/panel/YdeTab";
import { Button } from "@/components/ui/button";
import { buildBomCsv, downloadText, fileSlug } from "@/lib/csv";
import { downloadSvg } from "@/lib/export-svg";
import { buildBom, computeTotals } from "@/lib/hager";
import { defaultConfig, runChecks, type PanelConfig } from "@/lib/panel";
import {
  loadCurrent,
  loadInstaller,
  loadPrices,
  renameProtocolNumber,
  saveCurrent,
  saveInstaller,
  savePrices,
  startNumberedProject,
} from "@/lib/storage";
import { TEMPLATES } from "@/lib/templates";
import { emptyInstaller, type Installer } from "@/lib/yde";
import { cn } from "@/lib/utils";

const TITLE = "Σχεδιαστής Μονογραμμικού, Υλικολογίου & ΥΔΕ";

const searchSchema = z.object({
  tab: fallback(z.string(), "panel").default("panel"),
});

export const Route = createFileRoute("/")({
  validateSearch: zodValidator(searchSchema),
  head: () => ({
    meta: [
      { title: TITLE },
      {
        name: "description",
        content:
          "Ζωντανό μονογραμμικό διάγραμμα ηλεκτρικού πίνακα, αυτόματο υλικολόγιο Hager και πλήρες Πρωτόκολλο Ελέγχου ΥΔΕ κατά ΕΛΟΤ 60364.",
      },
      { property: "og:title", content: TITLE },
      {
        property: "og:description",
        content: "Μονογραμμικό σε SVG/PDF, υλικολόγιο Hager και Έντυπα ΥΔΕ / Πρωτόκολλο Ελέγχου.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2];

type StepKey = "install" | "panel" | "plan" | "measure" | "katagrafi" | "bom" | "folder";

interface StepDef {
  key: StepKey;
  n: string;
  title: string;
  hint: string;
  /** YdeTab view that renders this step (when the step is served by YdeTab). */
  ydeView?: YdeView;
}

const STEPS: readonly StepDef[] = [
  {
    key: "install",
    n: "01",
    title: "Στοιχεία Εγκατάστασης",
    hint: "Πελάτης, διεύθυνση, παροχή, κατηγορία",
    ydeView: "installation",
  },
  { key: "panel", n: "02", title: "Πίνακας & Μονογραμμικό", hint: "Γραμμές πίνακα και διάγραμμα" },
  { key: "plan", n: "03", title: "Κάτοψη 2D & Υπολογισμοί", hint: "Σχεδιαστής και πτώση τάσης" },
  {
    key: "measure",
    n: "04",
    title: "Μετρήσεις & Έλεγχοι",
    hint: "Οπτικός έλεγχος, δοκιμές, μετρήσεις",
    ydeView: "measurements",
  },
  {
    key: "katagrafi",
    n: "05",
    title: "Καταγραφή ΕΗΕ",
    hint: "Επίσημο φύλλο καταγραφής",
    ydeView: "katagrafi",
  },
  { key: "bom", n: "06", title: "Υλικολόγιο & Προσφορά", hint: "Υλικολόγιο Hager και προσφορά" },
  {
    key: "folder",
    n: "07",
    title: "Φάκελος ΥΔΕ & Εκτύπωση",
    hint: "Έντυπα, PDF και Word",
    ydeView: "folder",
  },
] as const;

/** Map old URL values (diagram/yde) and any unknown value to a valid step. */
function normalizeStep(raw: string): StepKey {
  if (raw === "diagram") return "panel";
  if (raw === "yde") return "install";
  return STEPS.some((s) => s.key === raw) ? (raw as StepKey) : "panel";
}

function Index() {
  const { tab: rawTab } = Route.useSearch();
  const step = normalizeStep(rawTab);
  const navigate = Route.useNavigate();
  const [cfg, setCfg] = useState<PanelConfig>(defaultConfig);
  const [installer, setInstaller] = useState<Installer>(emptyInstaller);
  const [installerReady, setInstallerReady] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [navCollapsed, setNavCollapsed] = useState(false);
  const [prices, setPrices] = useState<Record<string, number>>({});
  const [ready, setReady] = useState(false);
  const [savedOk, setSavedOk] = useState(true);
  const [zoom, setZoom] = useState<number | "fit">("fit");
  const [includeLoadTable, setIncludeLoadTable] = useState(true);
  const [diagramOrientation, setDiagramOrientation] = useState<PrintOrientation>("landscape");
  const [printList, setPrintList] = useState(false);
  const svgRef = useRef<SVGSVGElement>(null);
  const idRef = useRef(1000);
  const checks = useMemo(() => runChecks(cfg), [cfg]);
  const bom = useMemo(() => buildBom(cfg), [cfg]);
  const totals = useMemo(
    () => computeTotals(bom, prices, cfg.customItems, cfg.vatPercent),
    [bom, prices, cfg],
  );

  useEffect(() => {
    const stored = loadCurrent();
    const today = new Date().toLocaleDateString("el-GR");
    const initial = stored
      ? stored.date
        ? stored
        : { ...stored, date: today }
      : { ...defaultConfig(), date: today };
    setCfg(
      initial.yde.protocolNo || !initial.yde.protocolNoAuto
        ? initial
        : startNumberedProject(initial),
    );
    setPrices(loadPrices());
    setInstaller(loadInstaller());
    setInstallerReady(true);
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready || !cfg.yde.protocolNoAuto || !cfg.yde.protocolNo) return;
    const protocolNo = renameProtocolNumber(cfg.yde.protocolNo, cfg.yde.owner, cfg.project);
    if (protocolNo !== cfg.yde.protocolNo) {
      setCfg((current) =>
        current.yde.protocolNoAuto ? { ...current, yde: { ...current.yde, protocolNo } } : current,
      );
    }
  }, [cfg.project, cfg.yde.owner, cfg.yde.protocolNo, cfg.yde.protocolNoAuto, ready]);

  useEffect(() => {
    if (ready) setSavedOk(saveCurrent(cfg));
  }, [cfg, ready]);
  useEffect(() => {
    if (ready) savePrices(prices);
  }, [prices, ready]);
  useEffect(() => {
    if (installerReady) saveInstaller(installer);
  }, [installer, installerReady]);

  // Κάθε βήμα ανοίγει στην κορυφή της σελίδας.
  useEffect(() => {
    if (typeof window !== "undefined") window.scrollTo({ top: 0 });
  }, [step]);

  // Εκτύπωση «Λίστας Πίνακα (για πόρτα)» — προβολή του Α4, εκτύπωση, επαναφορά.
  useEffect(() => {
    if (!printList) return;
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        window.print();
        setPrintList(false);
      });
    });
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
    };
  }, [printList]);

  const newId = () => {
    idRef.current += 1;
    return `n${Date.now().toString(36)}${idRef.current}`;
  };

  const stepZoom = (dir: 1 | -1) => {
    const current = zoom === "fit" ? 1 : zoom;
    const idx = ZOOMS.findIndex((z) => z >= current);
    const next =
      ZOOMS[Math.min(ZOOMS.length - 1, Math.max(0, (idx === -1 ? ZOOMS.length - 1 : idx) + dir))];
    setZoom(next ?? 1);
  };

  const setStep = (t: StepKey) =>
    navigate({ search: (prev) => ({ ...prev, tab: t }), replace: true });

  const applyTemplate = (templateId: string) => {
    const found = TEMPLATES.find((t) => t.id === templateId);
    if (!found) return;
    setCfg(startNumberedProject(found.build()));
  };

  const renderToolbar = () => {
    if (printList) return null;
    if (step === "panel") {
      return (
        <>
          <Button
            onClick={() =>
              svgRef.current &&
              downloadSvg(
                svgRef.current,
                `${fileSlug(cfg.project || cfg.panelName)}-monogrammiko.svg`,
              )
            }
            variant="outline"
          >
            <Download />
            Λήψη SVG
          </Button>
          <Button onClick={() => window.print()}>
            <Printer />
            Εκτύπωση / Αποθήκευση PDF
          </Button>
          <label className="flex cursor-pointer items-center gap-1.5 text-xs text-foreground">
            <input
              type="checkbox"
              checked={includeLoadTable}
              onChange={(e) => setIncludeLoadTable(e.target.checked)}
              className="h-3.5 w-3.5 accent-primary"
            />
            <span>Συμπερίληψη Πίνακα Φορτίων στην εκτύπωση (2η σελίδα Α4)</span>
          </label>
          <PrintOrientationToggle value={diagramOrientation} onChange={setDiagramOrientation} />
          <div className="ml-auto flex items-center gap-1 rounded-md border border-input bg-background p-0.5">
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              aria-label="Σμίκρυνση"
              onClick={() => stepZoom(-1)}
            >
              <Minus />
            </Button>
            <button
              type="button"
              onClick={() => setZoom("fit")}
              className={cn(
                "h-7 min-w-16 rounded px-2 font-mono text-xs",
                zoom === "fit" ? "bg-primary text-primary-foreground" : "hover:bg-accent",
              )}
            >
              {zoom === "fit" ? "Προσαρμ." : `${Math.round(zoom * 100)}%`}
            </button>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              aria-label="Μεγέθυνση"
              onClick={() => stepZoom(1)}
            >
              <Plus />
            </Button>
          </div>
        </>
      );
    }
    if (step === "bom") {
      return (
        <>
          <Button
            className="bg-electric text-electric-foreground hover:bg-electric/85"
            onClick={() =>
              downloadText(
                buildBomCsv(cfg, bom, prices, totals),
                `ylikologio-${fileSlug(cfg.project || cfg.panelName)}.csv`,
                "text/csv;charset=utf-8",
              )
            }
          >
            <FileSpreadsheet />
            Εξαγωγή σε Excel / CSV
          </Button>
          <Button variant="outline" onClick={() => window.print()}>
            <Printer />
            Εκτύπωση προσφοράς
          </Button>
        </>
      );
    }
    return null;
  };

  const renderStepContent = () => {
    if (printList) {
      return (
        <div
          id="print-area"
          className="min-h-0 flex-1 overflow-auto bg-muted p-6 print:overflow-visible"
        >
          <PanelListPrint cfg={cfg} />
        </div>
      );
    }

    if (step === "panel") {
      return (
        <div className="grid min-h-0 flex-1 lg:grid-cols-[400px_minmax(0,1fr)] print:block">
          <aside className="min-h-0 border-border bg-background lg:overflow-y-auto lg:border-r print:hidden">
            <div className="space-y-3 border-b border-border px-5 py-4">
              <ScanDialog cfg={cfg} onApply={setCfg} newId={newId} />
              <div className="flex items-center gap-2">
                <FolderKanban className="h-4 w-4 shrink-0 text-muted-foreground" />
                <select
                  aria-label="Έτοιμα Πρότυπα Έργων"
                  defaultValue=""
                  onChange={(e) => {
                    if (e.target.value) {
                      applyTemplate(e.target.value);
                      e.target.value = "";
                    }
                  }}
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs font-medium text-foreground shadow-xs focus:outline-none focus:ring-1 focus:ring-ring"
                >
                  <option value="" disabled>
                    Φόρτωση Έτοιμου Προτύπου (1Φ, 3Φ, Εργοταξιακό...)
                  </option>
                  {TEMPLATES.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <PanelForm
              cfg={cfg}
              onChange={setCfg}
              newId={newId}
              onPrintList={() => setPrintList(true)}
            />
          </aside>
          <div id="print-area" className="min-h-0 overflow-auto print:overflow-visible">
            <div
              className={cn(
                "mx-auto p-4 print:shadow-none",
                zoom === "fit" ? "w-full max-w-[1500px]" : "w-max",
              )}
            >
              <PinchPanViewport allowOneFingerPanWhenZoomed wheelZoom>
                <Diagram
                  ref={svgRef}
                  cfg={cfg}
                  scale={zoom}
                  includeLoadTable={includeLoadTable}
                  printOrientation={diagramOrientation}
                />
              </PinchPanViewport>
            </div>
          </div>
        </div>
      );
    }

    if (step === "plan") {
      return (
        <div id="print-area" className="min-h-0 flex-1 overflow-auto print:overflow-visible">
          <FloorPlanTab cfg={cfg} onChange={setCfg} />
        </div>
      );
    }

    if (step === "bom") {
      return (
        <div id="print-area" className="min-h-0 flex-1 overflow-auto print:overflow-visible">
          <BomTable
            cfg={cfg}
            lines={bom}
            prices={prices}
            totals={totals}
            onPrice={(code, p) => setPrices((prev) => ({ ...prev, [code]: p }))}
            onChange={setCfg}
            newId={newId}
          />
        </div>
      );
    }

    const def = STEPS.find((s) => s.key === step);
    const view: YdeView = def?.ydeView ?? "installation";
    return (
      <div id="print-area" className="min-h-0 flex-1 overflow-auto print:overflow-visible">
        <YdeTab cfg={cfg} onChange={setCfg} installer={installer} view={view} />
      </div>
    );
  };

  const toolbar = renderToolbar();

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground lg:h-screen print:block print:h-auto">
      <header className="flex h-14 shrink-0 items-center gap-3 bg-primary px-4 text-primary-foreground print:hidden">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-electric text-electric-foreground">
          <Zap className="h-4.5 w-4.5" fill="currentColor" />
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[15px] font-semibold leading-tight tracking-tight">
            {TITLE}
          </h1>
          <p className="truncate text-[11px] text-primary-foreground/60">
            {ready
              ? savedOk
                ? "Αποθηκεύεται αυτόματα σε αυτή τη συσκευή"
                : "Η αυτόματη αποθήκευση απέτυχε"
              : "Σύμβολα IEC 60617 · Κωδικοί Hager · ΕΛΟΤ 60364"}
          </p>
        </div>
        <span
          title="Ημερομηνία Σύνταξης / Ελέγχου (επεξεργάσιμη στο Βήμα 01)"
          className="hidden items-center gap-1.5 rounded-md bg-primary-foreground/10 px-2.5 py-1 font-mono text-xs sm:inline-flex"
        >
          <CalendarDays className="h-3.5 w-3.5 opacity-80" />
          {cfg.date || "—"}
        </span>
        <Button
          size="sm"
          variant="ghost"
          className="text-primary-foreground hover:bg-primary-foreground/10 hover:text-primary-foreground"
          onClick={() => setProfileOpen(true)}
          title="Στοιχεία ηλεκτρολόγου και ψηφιακή σφραγίδα / υπογραφή — περνούν σε κάθε έργο"
        >
          <UserCog />
          <span className="hidden sm:inline">Προφίλ Ηλεκτρολόγου</span>
        </Button>
        <ProjectBar
          cfg={cfg}
          prices={prices}
          onLoad={setCfg}
          onImportPrices={(p) => setPrices((prev) => ({ ...prev, ...p }))}
        />
      </header>

      <main
        className={cn(
          "grid min-h-0 flex-1 print:block",
          navCollapsed ? "lg:grid-cols-[68px_minmax(0,1fr)]" : "lg:grid-cols-[304px_minmax(0,1fr)]",
        )}
      >
        <nav
          aria-label="Ροή εργασίας"
          className="min-h-0 border-b border-border bg-card lg:overflow-y-auto lg:border-b-0 lg:border-r print:hidden"
        >
          <div
            className={cn(
              "flex items-center gap-2 border-b border-border py-2.5",
              navCollapsed ? "justify-center px-2" : "justify-between px-4",
            )}
          >
            {!navCollapsed && (
              <span className="text-[11px] font-semibold tracking-wide text-muted-foreground">
                ΡΟΗ ΕΡΓΑΣΙΑΣ
              </span>
            )}
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              aria-label={navCollapsed ? "Ανάπτυξη πλοήγησης" : "Σύμπτυξη πλοήγησης"}
              title={navCollapsed ? "Ανάπτυξη πλοήγησης" : "Σύμπτυξη πλοήγησης"}
              onClick={() => setNavCollapsed((v) => !v)}
            >
              {navCollapsed ? (
                <PanelLeftOpen className="h-4 w-4" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )}
            </Button>
          </div>
          <ol className="space-y-1 p-2">
            {STEPS.map((s) => {
              const active = step === s.key;
              return (
                <li key={s.key}>
                  <button
                    type="button"
                    aria-current={active ? "step" : undefined}
                    onClick={() => setStep(s.key)}
                    title={`${s.n} · ${s.title}`}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-md px-2.5 py-2 text-left transition-colors",
                      navCollapsed && "justify-center px-0",
                      active
                        ? "bg-primary text-primary-foreground shadow-xs"
                        : "text-foreground hover:bg-accent",
                    )}
                  >
                    <span
                      className={cn(
                        "inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md font-mono text-xs font-semibold",
                        active ? "bg-primary-foreground/15" : "bg-muted text-electric-ink",
                      )}
                    >
                      {s.n}
                    </span>
                    {!navCollapsed && (
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-semibold">{s.title}</span>
                        <span
                          className={cn(
                            "block truncate text-[11px]",
                            active ? "text-primary-foreground/70" : "text-muted-foreground",
                          )}
                        >
                          {s.hint}
                        </span>
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>

        <section className="flex min-h-[70vh] min-w-0 flex-col lg:min-h-0">
          {toolbar && (
            <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border bg-card px-4 py-2.5 print:hidden">
              {toolbar}
            </div>
          )}

          {step === "panel" && !printList && (
            <div
              className={cn(
                "flex shrink-0 items-start gap-2 border-b border-border px-4 py-2 text-xs print:hidden",
                checks.length ? "bg-warning-soft" : "bg-card",
              )}
            >
              {checks.length ? (
                <>
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" />
                  <ul className="space-y-0.5">
                    {checks.map((c) => (
                      <li key={c.message}>• {c.message}</li>
                    ))}
                  </ul>
                </>
              ) : (
                <>
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-electric-ink" />
                  <span>Δεν βρέθηκαν παρατηρήσεις στη διαστασιολόγηση.</span>
                </>
              )}
            </div>
          )}

          {renderStepContent()}
        </section>
      </main>

      <ElectricianProfileDialog
        open={profileOpen}
        onOpenChange={setProfileOpen}
        installer={installer}
        onChange={setInstaller}
      />
    </div>
  );
}
