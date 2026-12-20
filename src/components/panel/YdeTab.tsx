// ΥΔΕ (ΥΔΕ) panels: installation data, circuit measurements, visual check checklist,
// ΕΗΕ registry and the printable folder (ΥΔΕ / Protocol ΕΛΟΤ 60364 / Καταγραφή ΕΗΕ).
// Η προβολή επιλέγεται από την αριστερή μπάρα 7 βημάτων μέσω του prop `view`.
// Prefills acceptable typical values: Riso > 100 MΩ, RCD < 30 ms, visual checks "Ναι".

import {
  AlertTriangle,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  ChevronsUpDown,
  ClipboardCheck,
  Copy,
  FileDown,
  FileSpreadsheet,
  FileText,
  Mail,
  Mic,
  MicOff,
  Plus,
  Printer,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DateField } from "@/components/ui/date-field";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Diagram } from "@/components/panel/Diagram";
import { FloorPlanTab } from "@/components/panel/FloorPlanTab";
import { PinchPanViewport } from "@/components/panel/PinchPanViewport";
import { KatagrafiDocument } from "@/components/yde/KatagrafiDocument";
import { ProtocolDocument } from "@/components/yde/ProtocolDocument";
import { YdeDeclarationDocument } from "@/components/yde/YdeFolderDocuments";
import { useVoiceInput, parseVoiceProject } from "@/hooks/use-voice-input";
import {
  buildKatagrafiFromConfig,
  resolveKatagrafiData,
  type KatagrafiData,
} from "@/lib/katagrafi";
import { circuitCode } from "@/lib/panel";
import { buildProtocolDoc } from "@/lib/protocol";
import { downloadYdeDocx } from "@/lib/export-yde-docx";
import type { PanelConfig } from "@/lib/panel";
import {
  ALL_CHECKS,
  CABLE_TYPES,
  CHECK_KIND_LABELS,
  CHECK_RESULT_LABELS,
  EARTH_TYPE_LABELS,
  INSTALLATION_USE_CATEGORIES,
  NETWORK_LABELS,
  NETWORK_TYPES,
  ROOM_SUGGESTIONS,
  RECHECK_YEARS,
  installationUseInfo,
  matchInstallationUse,
  nextCheckDate,
  parseMeasure,
  searchInstallationUses,
  type InstallationUseOption,
  type CheckKind,
  type CheckResult,
  type EarthType,
  type Network,
  type OwnerRole,
  type CableType,
  type ProtocolConclusion,
} from "@/lib/yde";
import type { Installer, Room } from "@/lib/yde";
import { nextProtocolNumber, renameProtocolNumber } from "@/lib/storage";
import { cn } from "@/lib/utils";

export type YdeView = "installation" | "measurements" | "katagrafi" | "folder";

type FolderDoc = "protocol" | "katagrafi" | "declaration" | "diagram" | "plan";

interface Props {
  cfg: PanelConfig;
  onChange: (next: PanelConfig) => void;
  installer: Installer;
  view: YdeView;
}

function Field({
  label,
  htmlFor,
  children,
  className,
}: {
  label: string;
  htmlFor?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("min-w-0 space-y-1.5", className)}>
      <Label htmlFor={htmlFor} className="text-xs font-medium text-muted-foreground">
        {label}
      </Label>
      {children}
    </div>
  );
}

/** Prefill all circuit measurements with acceptable typical values. */
function prefillMeasurements(cfg: PanelConfig): PanelConfig {
  const tests = { ...cfg.yde.tests };
  for (const c of cfg.circuits) {
    if (!tests[c.id]) {
      tests[c.id] = {
        cableType: "NYA",
        risoLoad: ">100",
        riso: ">100",
        imess: "<30",
        umess: "230",
        zs: "",
      };
    }
  }
  const checks = { ...cfg.yde.checks };
  for (const item of ALL_CHECKS) {
    if (!checks[item.id]) {
      checks[item.id] = item.triOnly && cfg.supply === "mono" ? "na" : "ok";
    }
  }
  return {
    ...cfg,
    yde: { ...cfg.yde, tests, checks },
  };
}

function InfoBanner({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2 rounded-md border border-electric/30 bg-electric-soft/50 px-4 py-2.5 text-sm print:hidden">
      <CheckCircle2 className="h-4 w-4 shrink-0 text-electric-ink" />
      <span>{children}</span>
    </div>
  );
}

// Το ΑΦΜ πελάτη συνοδεύει το μοναδικό πρωτόκολλο, χωρίς αλλαγή στο 1:1 έντυπο ή στο μοντέλο ΥΔΕ.
const OWNER_AFM_STORAGE_PREFIX = "msy:owner-afm:";

function ownerAfmStorageKey(protocolNo: string): string {
  const stableProtocolId = /^(\d{4}-\d{4}-\d{3,})/.exec(protocolNo)?.[1] ?? protocolNo;
  return `${OWNER_AFM_STORAGE_PREFIX}${stableProtocolId}`;
}

function loadOwnerAfm(protocolNo: string): string {
  if (!protocolNo || typeof window === "undefined") return "";
  try {
    return window.localStorage.getItem(ownerAfmStorageKey(protocolNo)) ?? "";
  } catch {
    return "";
  }
}

function submissionText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("el-GR");
}

type SubmissionTarget = "install" | "panel" | "measure" | "profile";
interface SubmissionIssue {
  id: string;
  message: string;
  target: SubmissionTarget;
  targetLabel: string;
  severity: "error" | "warning";
}

export function YdeTab({ cfg, onChange, installer, view }: Props) {
  const [printBundleMode, setPrintBundleMode] = useState(false);
  const [pendingPrint, setPendingPrint] = useState(false);
  const [folderPreview, setFolderPreview] = useState<FolderDoc | null>(null);
  const [includeYdeDeclaration, setIncludeYdeDeclaration] = useState(false);
  const [ownerAfm, setOwnerAfm] = useState("");
  const [installationUseOpen, setInstallationUseOpen] = useState(false);
  const [installationUseQuery, setInstallationUseQuery] = useState("");

  useEffect(() => {
    setOwnerAfm(loadOwnerAfm(cfg.yde.protocolNo));
  }, [cfg.yde.protocolNo]);

  const updateOwnerAfm = (value: string) => {
    setOwnerAfm(value);
    if (!cfg.yde.protocolNo) return;
    try {
      const key = ownerAfmStorageKey(cfg.yde.protocolNo);
      if (value.trim()) window.localStorage.setItem(key, value);
      else window.localStorage.removeItem(key);
    } catch {
      // Η τιμή παραμένει διαθέσιμη στην τρέχουσα φόρμα και αν ο χώρος αποθήκευσης είναι κλειστός.
    }
  };

  useEffect(() => {
    if (!printBundleMode) return;
    const reset = () => setPrintBundleMode(false);
    window.addEventListener("afterprint", reset);
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        window.print();
      });
    });
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      window.removeEventListener("afterprint", reset);
    };
  }, [printBundleMode]);

  // Εκτύπωση μεμονωμένου εγγράφου από τον φάκελο ΥΔΕ (μετά την προβολή του).
  useEffect(() => {
    if (!pendingPrint) return;
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        window.print();
        setPendingPrint(false);
      });
    });
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
    };
  }, [pendingPrint]);

  const printDoc = (target: FolderDoc) => {
    setFolderPreview(target);
    setPendingPrint(true);
  };

  // Auto-prefill measurements when circuits exist but have no test data.
  useEffect(() => {
    const hasUnfilled = cfg.circuits.some((c) => !cfg.yde.tests[c.id] || !cfg.yde.checks["1.1"]);
    if (hasUnfilled && cfg.circuits.length > 0) {
      onChange(prefillMeasurements(cfg));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cfg.circuits.length]);

  const setYde = (patch: Partial<PanelConfig["yde"]>) => {
    const yde = {
      ...cfg.yde,
      ...patch,
      checks: patch.checks ? { ...cfg.yde.checks, ...patch.checks } : cfg.yde.checks,
    };
    if (cfg.yde.protocolNoAuto && typeof patch.owner === "string") {
      yde.protocolNo = renameProtocolNumber(yde.protocolNo, yde.owner, cfg.project);
    }
    onChange({ ...cfg, yde });
  };

  const installationUseSuggestions = useMemo(
    () => searchInstallationUses(installationUseQuery),
    [installationUseQuery],
  );
  const selectedInstallationUse = installationUseInfo(cfg.yde.installCategory);
  const liveInstallationUse =
    installationUseOpen && installationUseQuery.trim()
      ? matchInstallationUse(installationUseQuery)
      : selectedInstallationUse;

  const chooseInstallationUse = (option: InstallationUseOption) => {
    setInstallationUseQuery(option.label);
    setYde({ installCategory: option.label, nextCheck: "" });
    setInstallationUseOpen(false);
  };

  const updateInstallationUseQuery = (query: string) => {
    setInstallationUseQuery(query);
    const match = matchInstallationUse(query);
    if (match && (cfg.yde.installCategory !== match.label || cfg.yde.nextCheck.length > 0)) {
      setYde({ installCategory: match.label, nextCheck: "" });
    }
  };

  const recheckYears = selectedInstallationUse?.years ?? RECHECK_YEARS;
  const suggestedNextCheck = nextCheckDate({ ...cfg.yde, nextCheck: "" }, cfg.date);

  const protocolDoc = useMemo(() => buildProtocolDoc(cfg, installer), [cfg, installer]);

  // Voice input for project details
  const voice = useVoiceInput({
    onResult: (text) => {
      const parsed = parseVoiceProject(text);
      const patch: Partial<PanelConfig> = {};
      if (parsed.project) patch.project = parsed.project;
      if (parsed.panelName) patch.panelName = parsed.panelName;
      if (parsed.designer) patch.designer = parsed.designer;
      if (Object.keys(patch).length > 0) {
        onChange({ ...cfg, ...patch });
        toast.success(`Φωνητική εντολή: ${text}`);
      }
    },
  });

  const updateCheck = (id: string, result: CheckResult) => {
    setYde({ checks: { ...cfg.yde.checks, [id]: result } });
  };

  const updateTest = (circuitId: string, field: string, value: string) => {
    const existing = cfg.yde.tests[circuitId] ?? {
      cableType: "NYA",
      risoLoad: "",
      riso: "",
      imess: "",
      umess: "",
      zs: "",
    };
    setYde({
      tests: { ...cfg.yde.tests, [circuitId]: { ...existing, [field]: value } },
    });
  };

  const addRoom = () => {
    const room: Room = {
      id: `r${Date.now()}`,
      name: "",
      sockets: 0,
      switches: 0,
      lights: 0,
      fixedDesc: "",
      fixedKw: 0,
    };
    setYde({ rooms: [...cfg.yde.rooms, room] });
  };

  const updateRoom = (id: string, patch: Partial<Room>) => {
    setYde({
      rooms: cfg.yde.rooms.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    });
  };

  const updateKatagrafi = (next: KatagrafiData) => {
    setYde({ katagrafi: next });
  };

  const addKatagrafiRoom = () => {
    const current = resolveKatagrafiData(cfg);
    const id = `kr-${Date.now()}`;
    const next: KatagrafiData = {
      rooms: [...current.rooms, { id, name: `Χώρος ${current.rooms.length + 1}` }],
      rows: current.rows.map((r) => ({ ...r, counts: { ...r.counts, [id]: 0 } })),
    };
    updateKatagrafi(next);
  };

  const syncKatagrafiFromPlan = () => {
    updateKatagrafi(buildKatagrafiFromConfig(cfg));
    toast.success("Η Καταγραφή Στοιχείων ΕΗΕ συγχρονίστηκε από την Κάτοψη 2D & τον πίνακα.");
  };

  const voiceButton = (
    <Button
      variant={voice.listening ? "default" : "outline"}
      size="sm"
      disabled={!voice.supported}
      aria-label={voice.listening ? "Διακοπή φωνητικής εισαγωγής" : "Φωνητική εισαγωγή"}
      title={
        voice.supported
          ? "Φωνητική εισαγωγή στοιχείων έργου (Ελληνικά)"
          : "Ο περιηγητής δεν υποστηρίζει φωνητική αναγνώριση"
      }
      onClick={() => (voice.listening ? voice.stop() : voice.start())}
    >
      {voice.listening ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
      <span>{voice.listening ? "Ακρόαση…" : "Φωνή"}</span>
    </Button>
  );

  /* ------------------------------------------------------------------ 01 · Εγκατάσταση */
  const installationView = (
    <div className="mx-auto max-w-3xl space-y-6">
      <section className="rounded-lg border border-border bg-card p-5 shadow-xs">
        <h3 className="mb-4 flex items-center gap-2 text-sm font-semibold tracking-tight">
          <Building2 className="h-4 w-4 text-electric-ink" />
          Στοιχεία Εγκατάστασης
        </h3>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Αριθμός πρωτοκόλλου" htmlFor="protocolNo">
            <div className="flex gap-2">
              <Input
                id="protocolNo"
                value={cfg.yde.protocolNo}
                onChange={(e) => setYde({ protocolNo: e.target.value, protocolNoAuto: false })}
                className="bg-card"
              />
              <Button
                type="button"
                variant="outline"
                className="shrink-0"
                onClick={() =>
                  setYde({
                    protocolNo: nextProtocolNumber(cfg.yde.owner, cfg.project),
                    protocolNoAuto: true,
                  })
                }
              >
                Επόμενος Α/Α
              </Button>
            </div>
          </Field>
          <Field label="Αριθμός παροχής" htmlFor="supplyNo">
            <Input
              id="supplyNo"
              value={cfg.yde.supplyNo}
              onChange={(e) => setYde({ supplyNo: e.target.value })}
              className="bg-card"
            />
          </Field>
          <Field label="Ιδιοκτήτης / Καταναλωτής" htmlFor="owner">
            <Input
              id="owner"
              value={cfg.yde.owner}
              placeholder="Ονοματεπώνυμο"
              onChange={(e) => setYde({ owner: e.target.value })}
              className="bg-card"
            />
          </Field>
          <Field label="ΑΦΜ Ιδιοκτήτη" htmlFor="ownerAfm">
            <Input
              id="ownerAfm"
              inputMode="numeric"
              autoComplete="off"
              value={ownerAfm}
              onChange={(e) => updateOwnerAfm(e.target.value)}
              className="bg-card font-mono text-[13px]"
            />
          </Field>
          <Field label="Ιδιότητα">
            <Select
              value={cfg.yde.ownerRole}
              onValueChange={(v) => setYde({ ownerRole: v as OwnerRole })}
            >
              <SelectTrigger className="bg-card">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="owner">Ιδιοκτήτης</SelectItem>
                <SelectItem value="consumer">Καταναλωτής</SelectItem>
                <SelectItem value="none">Χωρίς επιλογή</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field label="Διεύθυνση" htmlFor="address" className="sm:col-span-2">
            <Input
              id="address"
              value={cfg.yde.address}
              onChange={(e) => setYde({ address: e.target.value })}
              className="bg-card"
            />
          </Field>
          <Field label="Πόλη" htmlFor="city">
            <Input
              id="city"
              value={cfg.yde.city}
              onChange={(e) => setYde({ city: e.target.value })}
              className="bg-card"
            />
          </Field>
          <Field label="Ταχ. κώδικας" htmlFor="postalCode">
            <Input
              id="postalCode"
              value={cfg.yde.postalCode}
              onChange={(e) => setYde({ postalCode: e.target.value })}
              className="bg-card font-mono text-[13px]"
            />
          </Field>
          <Field label="Είδος ελέγχου">
            <Select
              value={cfg.yde.checkKind}
              onValueChange={(v) => setYde({ checkKind: v as CheckKind })}
            >
              <SelectTrigger className="bg-card">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(CHECK_KIND_LABELS) as Exclude<CheckKind, "none">[]).map((k) => (
                  <SelectItem key={k} value={k}>
                    {CHECK_KIND_LABELS[k]}
                  </SelectItem>
                ))}
                <SelectItem value="none">Χωρίς επιλογή</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field label="Ημερομηνία Σύνταξης / Ελέγχου" htmlFor="checkDate">
            <DateField
              id="checkDate"
              value={cfg.date}
              onChange={(date) => onChange({ ...cfg, date })}
            />
          </Field>
          <Field
            label="Χρήση / Κατηγορία Χώρου (ΦΕΚ Β' 4654/2021)"
            htmlFor="installCategory"
            className="sm:col-span-2"
          >
            <Popover
              open={installationUseOpen}
              onOpenChange={(open) => {
                setInstallationUseOpen(open);
                if (open) setInstallationUseQuery("");
              }}
            >
              <PopoverTrigger asChild>
                <Button
                  id="installCategory"
                  type="button"
                  variant="outline"
                  role="combobox"
                  aria-expanded={installationUseOpen}
                  className="w-full justify-between bg-card font-normal"
                >
                  <span className="truncate">
                    {cfg.yde.installCategory || "Πληκτρολόγησε ή επίλεξε χρήση χώρου"}
                  </span>
                  <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                </Button>
              </PopoverTrigger>
              <PopoverContent align="start" className="w-[var(--radix-popover-trigger-width)] p-0">
                <Command shouldFilter={false}>
                  <CommandInput
                    autoFocus
                    value={installationUseQuery}
                    onValueChange={updateInstallationUseQuery}
                    placeholder="Αναζήτηση χώρου, π.χ. φαρμακείο…"
                  />
                  <CommandList>
                    <CommandEmpty>Δεν βρέθηκαν κοντινές επιλογές.</CommandEmpty>
                    {installationUseQuery.trim() ? (
                      <CommandGroup heading="Πλησιέστερες επιλογές">
                        {installationUseSuggestions.map((option) => (
                          <CommandItem
                            key={option.label}
                            value={option.label}
                            onSelect={() => chooseInstallationUse(option)}
                          >
                            <Check
                              className={cn(
                                "h-4 w-4",
                                cfg.yde.installCategory === option.label
                                  ? "opacity-100"
                                  : "opacity-0",
                              )}
                            />
                            <span className="flex-1">{option.label}</span>
                            <span className="text-[10px] text-muted-foreground">
                              Κατηγορία {option.category} · {option.years} έτη
                            </span>
                          </CommandItem>
                        ))}
                      </CommandGroup>
                    ) : (
                      (["A", "B", "C"] as const).map((category) => {
                        const options = installationUseSuggestions.filter(
                          (option) => option.category === category,
                        );
                        const categoryInfo = INSTALLATION_USE_CATEGORIES[category];
                        return (
                          <CommandGroup
                            key={category}
                            heading={`${categoryInfo.label} · ${categoryInfo.years} έτη`}
                          >
                            {options.map((option) => (
                              <CommandItem
                                key={option.label}
                                value={option.label}
                                onSelect={() => chooseInstallationUse(option)}
                              >
                                <Check
                                  className={cn(
                                    "h-4 w-4",
                                    cfg.yde.installCategory === option.label
                                      ? "opacity-100"
                                      : "opacity-0",
                                  )}
                                />
                                <span className="flex-1">{option.label}</span>
                                <span className="text-[10px] text-muted-foreground">
                                  Κάθε {option.years} έτη
                                </span>
                              </CommandItem>
                            ))}
                          </CommandGroup>
                        );
                      })
                    )}
                  </CommandList>
                </Command>
              </PopoverContent>
            </Popover>
            <p className="text-[11px] text-muted-foreground" aria-live="polite">
              {liveInstallationUse
                ? `${INSTALLATION_USE_CATEGORIES[liveInstallationUse.category].label} — Επανέλεγχος κάθε ${liveInstallationUse.years} έτη`
                : "Επίλεξε την πλησιέστερη προτεινόμενη χρήση για να οριστεί η κατηγορία και ο επανέλεγχος."}
            </p>
          </Field>
          <Field label="Κωδ. εγκατάστασης" htmlFor="installCode">
            <Input
              id="installCode"
              value={cfg.yde.installCode}
              onChange={(e) => setYde({ installCode: e.target.value })}
              className="bg-card font-mono text-[13px]"
            />
          </Field>
          <Field label="Δίκτυο τροφοδοσίας">
            <Select
              value={cfg.yde.network}
              onValueChange={(v) => setYde({ network: v as Network })}
            >
              <SelectTrigger className="bg-card">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {NETWORK_TYPES.map((n) => (
                  <SelectItem key={n} value={n}>
                    {NETWORK_LABELS[n]}
                  </SelectItem>
                ))}
                <SelectItem value="none">Χωρίς επιλογή</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field label="Αντίσταση ηλεκτροδίου γείωσης (Ω)" htmlFor="earthOhms">
            <Input
              id="earthOhms"
              value={cfg.yde.earthOhms}
              placeholder="π.χ. 12"
              onChange={(e) => setYde({ earthOhms: e.target.value })}
              className="bg-card font-mono text-[13px]"
            />
          </Field>
          <Field label="Είδος γείωσης">
            <Select
              value={cfg.yde.earthType}
              onValueChange={(v) => setYde({ earthType: v as EarthType })}
            >
              <SelectTrigger className="bg-card">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(EARTH_TYPE_LABELS) as Exclude<EarthType, "none">[]).map((k) => (
                  <SelectItem key={k} value={k}>
                    {EARTH_TYPE_LABELS[k]}
                  </SelectItem>
                ))}
                <SelectItem value="none">Χωρίς επιλογή</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field label="Μέθοδος μέτρησης γείωσης" htmlFor="earthMethod" className="sm:col-span-2">
            <Input
              id="earthMethod"
              value={cfg.yde.earthMethod}
              onChange={(e) => setYde({ earthMethod: e.target.value })}
              className="bg-card"
            />
          </Field>
          <Field label="Τύπος καλωδίου τροφοδοσίας">
            <Select
              value={cfg.yde.feedCableType}
              onValueChange={(v) => setYde({ feedCableType: v as CableType })}
            >
              <SelectTrigger className="bg-card">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CABLE_TYPES.map((t) => (
                  <SelectItem key={t} value={t}>
                    {t}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Διατομή τροφοδοσίας (mm²)" htmlFor="feedSection">
            <Input
              id="feedSection"
              value={cfg.yde.feedSection}
              onChange={(e) => setYde({ feedSection: e.target.value })}
              className="bg-card font-mono text-[13px]"
            />
          </Field>
        </div>
      </section>
    </div>
  );

  /* ------------------------------------------------------------- 04 · Μετρήσεις & Έλεγχοι */
  const measurementsView = (
    <div className="mx-auto max-w-3xl space-y-6">
      {/* 1:1 Πρωτόκολλο Ελέγχου απευθείας στο Βήμα 04 */}
      <section className="mx-auto max-w-[210mm] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
          <h3 className="text-sm font-semibold tracking-tight">
            Πρωτόκολλο Ελέγχου
          </h3>
          <Button size="sm" variant="outline" onClick={() => window.print()}>
            <Printer className="h-3.5 w-3.5" />
            Εκτύπωση Πρωτοκόλλου
          </Button>
        </div>
        <ProtocolDocument
          doc={protocolDoc}
          onOwnerRoleChange={(ownerRole) => setYde({ ownerRole })}
          onCheckKindChange={(checkKind) => setYde({ checkKind })}
          onNetworkChange={(network) => setYde({ network })}
          onCheckChange={updateCheck}
          onEarthTypeChange={(earthType) => setYde({ earthType })}
          onLabelAffixedChange={(labelAffixed) => setYde({ labelAffixed })}
          onConclusionChange={(conclusion) => setYde({ conclusion })}
          onNextCheckChange={(nextCheck) => setYde({ nextCheck })}
        />
      </section>

      <InfoBanner>
        Προσυμπληρωμένες αποδεκτές τυπικές τιμές: R<sub>iso</sub> &gt; 100 MΩ, I<sub>mess</sub> &lt;
        30 mA, οπτικός έλεγχος «Συμμόρφωση». Οι εκτός ορίων τιμές επισημαίνονται αυτόματα.
      </InfoBanner>

      {/* Visual checks */}
      <section className="rounded-lg border border-border bg-card p-5 shadow-xs print:hidden">
        <h3 className="mb-1 text-sm font-semibold tracking-tight">1. Οπτικός έλεγχος</h3>
        <p className="mb-4 text-xs text-muted-foreground">
          Προσυμπληρωμένο με «Συμμόρφωση» (Ναι) για όλα τα σημεία.
        </p>
        <div className="space-y-2">
          {ALL_CHECKS.map((item) => {
            const result =
              cfg.yde.checks[item.id] ?? (item.triOnly && cfg.supply === "mono" ? "na" : "ok");
            return (
              <div
                key={item.id}
                className="flex items-center justify-between gap-3 rounded-md border border-border px-3 py-2"
              >
                <span className="min-w-0 text-[13px]">
                  <span className="font-mono text-xs text-electric-ink">{item.id}</span>{" "}
                  {item.label}
                  {item.triOnly && cfg.supply === "mono" && (
                    <span className="ml-2 text-xs text-muted-foreground">
                      (Δεν εφαρμόζεται σε 1Φ)
                    </span>
                  )}
                </span>
                <Select
                  value={result}
                  onValueChange={(v) => updateCheck(item.id, v as CheckResult)}
                >
                  <SelectTrigger className="h-8 w-36 bg-card text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(CHECK_RESULT_LABELS) as CheckResult[]).map((r) => (
                      <SelectItem key={r} value={r}>
                        {CHECK_RESULT_LABELS[r]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            );
          })}
        </div>
        <Field label="Παρατηρήσεις οπτικού ελέγχου" htmlFor="remarksVisual" className="mt-4">
          <Textarea
            id="remarksVisual"
            value={cfg.yde.remarksVisual}
            onChange={(e) => setYde({ remarksVisual: e.target.value })}
            className="bg-card min-h-20"
          />
        </Field>
      </section>

      {/* Circuit measurements */}
      <section className="rounded-lg border border-border bg-card p-5 shadow-xs print:hidden">
        <h3 className="mb-1 text-sm font-semibold tracking-tight">3. Μετρήσεις ανά κύκλωμα</h3>
        <p className="mb-4 text-xs text-muted-foreground">
          Προσυμπληρωμένο: R<sub>iso</sub> &gt; 100 MΩ, I<sub>mess</sub> &lt; 30 mA, U = 230V.
          Συνδέεται αυτόματα με τις γραμμές του πίνακα.
        </p>
        {cfg.circuits.length === 0 ? (
          <p className="rounded-md border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
            Δεν υπάρχουν γραμμές στον πίνακα. Προσθέστε γραμμές στο βήμα «Πίνακας &amp;
            Μονογραμμικό».
          </p>
        ) : (
          <div className="space-y-3">
            {cfg.circuits.map((c, i) => {
              const t = cfg.yde.tests[c.id] ?? {
                cableType: "NYA",
                risoLoad: ">100",
                riso: ">100",
                imess: "<30",
                umess: "230",
                zs: "",
              };
              const risoLoadNum = Number(t.risoLoad.replace(/[^\d.]/g, ""));
              const imessNum = Number(t.imess.replace(/[^\d.]/g, ""));
              const risoOutOfRange =
                t.risoLoad !== "" && Number.isFinite(risoLoadNum) && risoLoadNum < 100;
              const imessOutOfRange = t.imess !== "" && Number.isFinite(imessNum) && imessNum > 30;
              return (
                <div
                  key={c.id}
                  className={cn(
                    "rounded-md border bg-muted/30 p-3",
                    risoOutOfRange || imessOutOfRange
                      ? "border-warning bg-warning-soft"
                      : "border-border",
                  )}
                >
                  <div className="mb-2 flex items-center gap-2">
                    <span className="inline-flex h-7 min-w-9 items-center justify-center rounded-md bg-primary px-2 font-mono text-xs font-semibold text-primary-foreground">
                      {circuitCode(i)}
                    </span>
                    <span className="text-sm font-medium">
                      {c.description || "Χωρίς περιγραφή"}
                    </span>
                    {(risoOutOfRange || imessOutOfRange) && (
                      <span className="rounded-full bg-warning/20 px-2 py-0.5 text-[10px] font-semibold text-warning">
                        Εκτός ορίων
                      </span>
                    )}
                    <span className="ml-auto font-mono text-xs text-muted-foreground">
                      {c.poles} · {c.amps}A · {c.cable}mm²
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                    <Field label="Τύπος καλωδίου">
                      <Select
                        value={t.cableType}
                        onValueChange={(v) => updateTest(c.id, "cableType", v)}
                      >
                        <SelectTrigger className="h-8 bg-card text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {CABLE_TYPES.map((ct) => (
                            <SelectItem key={ct} value={ct}>
                              {ct}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </Field>
                    <Field label="Riso με φορτία (MΩ)">
                      <Input
                        aria-label={`Riso με φορτία ${circuitCode(i)}`}
                        value={t.risoLoad}
                        placeholder=">100"
                        onChange={(e) => updateTest(c.id, "risoLoad", e.target.value)}
                        className={cn(
                          "h-8 bg-card font-mono text-[13px]",
                          risoOutOfRange && "border-warning text-warning",
                        )}
                      />
                    </Field>
                    <Field label="Riso χωρίς φορτία (MΩ)">
                      <Input
                        aria-label={`Riso χωρίς φορτία ${circuitCode(i)}`}
                        value={t.riso}
                        placeholder=">100"
                        onChange={(e) => updateTest(c.id, "riso", e.target.value)}
                        className="h-8 bg-card font-mono text-[13px]"
                      />
                    </Field>
                    <Field label="Imess (mA)">
                      <Input
                        aria-label={`Imess ${circuitCode(i)}`}
                        value={t.imess}
                        placeholder="<30"
                        onChange={(e) => updateTest(c.id, "imess", e.target.value)}
                        className={cn(
                          "h-8 bg-card font-mono text-[13px]",
                          imessOutOfRange && "border-warning text-warning",
                        )}
                      />
                    </Field>
                    <Field label="Umess (V)">
                      <Input
                        aria-label={`Umess ${circuitCode(i)}`}
                        value={t.umess}
                        placeholder="230"
                        onChange={(e) => updateTest(c.id, "umess", e.target.value)}
                        className="h-8 bg-card font-mono text-[13px]"
                      />
                    </Field>
                    <Field label="Zs (Ω)">
                      <Input
                        aria-label={`Zs ${circuitCode(i)}`}
                        value={t.zs}
                        onChange={(e) => updateTest(c.id, "zs", e.target.value)}
                        className="h-8 bg-card font-mono text-[13px]"
                      />
                    </Field>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <Field label="Παρατηρήσεις μετρήσεων" htmlFor="remarksMeasure" className="mt-4">
          <Textarea
            id="remarksMeasure"
            value={cfg.yde.remarksMeasure}
            onChange={(e) => setYde({ remarksMeasure: e.target.value })}
            className="bg-card min-h-20"
          />
        </Field>
      </section>

      {/* Remarks & recommendations */}
      <section className="rounded-lg border border-border bg-card p-5 shadow-xs print:hidden">
        <h3 className="mb-4 text-sm font-semibold tracking-tight">Παρατηρήσεις &amp; Συστάσεις</h3>
        <div className="space-y-4">
          <Field label="Γενικές παρατηρήσεις" htmlFor="remarks">
            <Textarea
              id="remarks"
              value={cfg.yde.remarks}
              onChange={(e) => setYde({ remarks: e.target.value })}
              className="bg-card min-h-20"
            />
          </Field>
          <Field label="Συστάσεις αναβάθμισης επιπέδου ασφάλειας" htmlFor="recommendations">
            <Textarea
              id="recommendations"
              value={cfg.yde.recommendations}
              onChange={(e) => setYde({ recommendations: e.target.value })}
              className="bg-card min-h-20"
            />
          </Field>
          <Field label="Συμπέρασμα ασφάλειας">
            <Select
              value={cfg.yde.conclusion}
              onValueChange={(v) => setYde({ conclusion: v as ProtocolConclusion })}
            >
              <SelectTrigger className="bg-card">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="auto">Αυτόματο από ελέγχους και μετρήσεις</SelectItem>
                <SelectItem value="safe">Ασφαλής</SelectItem>
                <SelectItem value="unsafe">Μη ασφαλής</SelectItem>
                <SelectItem value="none">Χωρίς επιλογή</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <div className="flex items-center justify-between gap-3 rounded-md border border-input bg-card px-3 py-2.5">
            <Label htmlFor="labelAffixed" className="text-[13px] font-medium">
              Επικόλληση ετικέτας ελέγχου στον πίνακα
            </Label>
            <Switch
              id="labelAffixed"
              checked={cfg.yde.labelAffixed}
              onCheckedChange={(v) => setYde({ labelAffixed: v })}
            />
          </div>
          <Field
            label={`Επόμενος τακτικός επανέλεγχος (${INSTALLATION_USE_CATEGORIES[selectedInstallationUse?.category ?? "A"].label} — Επανέλεγχος κάθε ${recheckYears} έτη)`}
            htmlFor="nextCheck"
          >
            <Input
              id="nextCheck"
              value={cfg.yde.nextCheck}
              placeholder={suggestedNextCheck || "π.χ. 24/11/2040"}
              onChange={(e) => setYde({ nextCheck: e.target.value })}
              className="bg-card font-mono text-[13px]"
            />
          </Field>
        </div>
      </section>


    </div>
  );

  /* --------------------------------------------------------------- 05 · Καταγραφή ΕΗΕ */
  const katagrafiView = (
    <div className="mx-auto max-w-[210mm] space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-electric/30 bg-electric-soft/50 px-4 py-2.5 text-xs print:hidden">
        <span className="flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-electric-ink" />
          Όλα τα ονόματα χώρων, οι ποσότητες και οι συντελεστές επεξεργάζονται απευθείας πάνω στο
          έντυπο Α4.
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          <Button size="sm" variant="outline" onClick={syncKatagrafiFromPlan}>
            <RefreshCw className="h-3.5 w-3.5" />
            Συγχρονισμός από Κάτοψη 2D &amp; Πίνακα
          </Button>
          <Button size="sm" variant="outline" onClick={addKatagrafiRoom}>
            <Plus className="h-3.5 w-3.5" />
            Προσθήκη χώρου
          </Button>
          <Button size="sm" onClick={() => window.print()}>
            <Printer className="h-3.5 w-3.5" />
            Εκτύπωση Καταγραφής (PDF)
          </Button>
        </div>
      </div>

      <section className="rounded-lg border border-border bg-card p-5 shadow-xs print:hidden">
        <h3 className="mb-1 text-sm font-semibold tracking-tight">Καταγραφή χώρων ΕΗΕ</h3>
        <p className="mb-4 text-xs text-muted-foreground">
          Καταγραφή σημείων ανά χώρο για τον υπολογισμό εγκατεστημένης ισχύος.
        </p>
        {cfg.yde.rooms.length === 0 ? (
          <p className="rounded-md border border-dashed border-border px-4 py-4 text-center text-sm text-muted-foreground">
            Δεν υπάρχουν καταγεγραμμένοι χώροι ακόμα.
          </p>
        ) : (
          <div className="space-y-2">
            {cfg.yde.rooms.map((r) => (
              <div
                key={r.id}
                className="grid grid-cols-2 gap-2 rounded-md border border-border p-2 sm:grid-cols-5"
              >
                <Input
                  aria-label="Όνομα χώρου"
                  list="room-suggestions"
                  value={r.name}
                  placeholder="Χώρος"
                  onChange={(e) => updateRoom(r.id, { name: e.target.value })}
                  className="h-8 bg-card text-sm"
                />
                <Input
                  aria-label="Σούκος"
                  type="number"
                  min={0}
                  value={r.sockets || ""}
                  placeholder="Σούκοι"
                  onChange={(e) => updateRoom(r.id, { sockets: Number(e.target.value) || 0 })}
                  className="h-8 bg-card font-mono text-[13px]"
                />
                <Input
                  aria-label="Διακόπτες"
                  type="number"
                  min={0}
                  value={r.switches || ""}
                  placeholder="Διακόπτες"
                  onChange={(e) => updateRoom(r.id, { switches: Number(e.target.value) || 0 })}
                  className="h-8 bg-card font-mono text-[13px]"
                />
                <Input
                  aria-label="Φωτισμός"
                  type="number"
                  min={0}
                  value={r.lights || ""}
                  placeholder="Φωτ."
                  onChange={(e) => updateRoom(r.id, { lights: Number(e.target.value) || 0 })}
                  className="h-8 bg-card font-mono text-[13px]"
                />
                <div className="flex items-center gap-1">
                  <Input
                    aria-label="Σταθερή ισχύς kW"
                    type="number"
                    step="0.1"
                    min={0}
                    value={r.fixedKw || ""}
                    placeholder="kW"
                    onChange={(e) => updateRoom(r.id, { fixedKw: Number(e.target.value) || 0 })}
                    className="h-8 bg-card font-mono text-[13px]"
                  />
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 shrink-0 text-muted-foreground hover:text-destructive"
                    aria-label="Διαγραφή χώρου"
                    onClick={() => setYde({ rooms: cfg.yde.rooms.filter((x) => x.id !== r.id) })}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
        <datalist id="room-suggestions">
          {ROOM_SUGGESTIONS.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
        <Button variant="outline" size="sm" className="mt-3 w-full border-dashed" onClick={addRoom}>
          <Plus className="h-4 w-4" />
          Προσθήκη χώρου
        </Button>
      </section>

      <KatagrafiDocument cfg={cfg} installer={installer} onChangeData={updateKatagrafi} />
    </div>
  );

  /* ------------------------------------------------------- 07 · Φάκελος ΥΔΕ & Εκτύπωση */
  const folderCards: { key: FolderDoc; title: string; description: string }[] = [
    {
      key: "protocol",
      title: "Πρωτόκολλο Ελέγχου",
      description: "Πρωτόκολλο Ελέγχου κατά ΕΛΟΤ HD 384 με οπτικό έλεγχο, δοκιμές και μετρήσεις.",
    },
    {
      key: "katagrafi",
      title: "Καταγραφή ΕΗΕ",
      description: "Επίσημο φύλλο καταγραφής στοιχείων εσωτερικής ηλεκτρικής εγκατάστασης.",
    },
    {
      key: "declaration",
      title: "Υπεύθυνη Δήλωση ΥΔΕ",
      description: "Υπεύθυνη Δήλωση Ηλεκτρολόγου Εγκαταστάτη κατά Ν. 4483/1965 & ΦΕΚ Β' 4654/2021.",
    },
    {
      key: "diagram",
      title: "Μονογραμμικό Διάγραμμα",
      description: "Μονογραμμικό διάγραμμα πίνακα (IEC 60617) σε μία σελίδα Α4.",
    },
    {
      key: "plan",
      title: "Κάτοψη 2D",
      description: "Κάτοψη ηλεκτρολογικών σημείων με συμβολισμό IEC 60617.",
    },
  ];

  const govGrText = useMemo(() => {
    const installerName = installer.name.trim() || "____________________";
    const supplyNo = cfg.yde.supplyNo.trim() || "____________________";
    const dateStr = cfg.date.trim() || "____________________";
    return (
      `Με ατομική μου ευθύνη και γνωρίζοντας τις κυρώσεις που προβλέπονται από τις διατάξεις της παρ. 6 του άρθρου 22 του Ν. 1599/1986, δηλώνω ότι:\n\n` +
      `Ενημερώθηκα από τον αδειούχο ηλεκτρολόγο εγκαταστάτη ${installerName} για τα αποτελέσματα του ελέγχου της εσωτερικής ηλεκτρικής εγκατάστασης με αριθμό παροχής ΔΕΔΔΗΕ ${supplyNo}, καθώς και για την υποχρέωση τακτικού επανελέγχου της εγκατάστασης σύμφωνα με την κείμενη νομοθεσία (Ν. 4483/1965 & ΦΕΚ Β' 4654/2021).\n\n` +
      `Ημερομηνία: ${dateStr}`
    );
  }, [installer.name, cfg.yde.supplyNo, cfg.date]);

  const govGrMailto = useMemo(() => {
    const subject = encodeURIComponent(
      `Υπεύθυνη Δήλωση Πελάτη (gov.gr) - Παροχή ${cfg.yde.supplyNo.trim() || "ΕΗΕ"}`,
    );
    const body = encodeURIComponent(govGrText);
    return `mailto:?subject=${subject}&body=${body}`;
  }, [cfg.yde.supplyNo, govGrText]);

  const submissionIssues: SubmissionIssue[] = [];
  if (!cfg.yde.owner.trim()) {
    submissionIssues.push({
      id: "owner",
      message: "Λείπει το ονοματεπώνυμο του ιδιοκτήτη.",
      target: "install",
      targetLabel: "Βήμα 01",
      severity: "warning",
    });
  }
  if (!ownerAfm.trim()) {
    submissionIssues.push({
      id: "owner-afm",
      message: "Λείπει το ΑΦΜ του ιδιοκτήτη.",
      target: "install",
      targetLabel: "Βήμα 01",
      severity: "warning",
    });
  }
  if (!/^\d{11}$/.test(cfg.yde.supplyNo.replace(/\s/g, ""))) {
    submissionIssues.push({
      id: "supply-no",
      message: "Ο αριθμός παροχής ΔΕΔΔΗΕ πρέπει να έχει ακριβώς 11 ψηφία.",
      target: "install",
      targetLabel: "Βήμα 01",
      severity: "warning",
    });
  }
  if (!cfg.yde.address.trim()) {
    submissionIssues.push({
      id: "address",
      message: "Λείπει η διεύθυνση της εγκατάστασης.",
      target: "install",
      targetLabel: "Βήμα 01",
      severity: "warning",
    });
  }
  if (!installer.licenseNo.trim() || !installer.announcementNo.trim()) {
    submissionIssues.push({
      id: "installer-license",
      message: "Συμπληρώστε τον αριθμό άδειας και τη βεβαίωση αναγγελίας του ηλεκτρολόγου.",
      target: "profile",
      targetLabel: "Προφίλ Ηλεκτρολόγου",
      severity: "warning",
    });
  }
  if (!installer.stampImage) {
    submissionIssues.push({
      id: "installer-stamp",
      message: "Λείπει η ψηφιακή σφραγίδα του ηλεκτρολόγου.",
      target: "profile",
      targetLabel: "Προφίλ Ηλεκτρολόγου",
      severity: "warning",
    });
  }

  const residenceUse = matchInstallationUse(cfg.yde.installCategory);
  const isResidence = Boolean(
    residenceUse &&
      [residenceUse.label, ...residenceUse.keywords].some((value) =>
        /κατοικ|διαμερισμα|μονοκατοικ|σπιτι|κοινοχρηστ/.test(submissionText(value)),
      ),
  );
  const hasSocketOrLightingCircuit = cfg.circuits.some((circuit) =>
    /φωτ|πριζ|ρευματοδοτ|σουκο/.test(submissionText(circuit.description)),
  );
  if (isResidence && hasSocketOrLightingCircuit && !cfg.rcdEnabled) {
    submissionIssues.push({
      id: "rcd",
      message: "Λείπει ΔΔΡ 30mA (RCD) για τα κυκλώματα πριζών / φωτισμού της κατοικίας.",
      target: "panel",
      targetLabel: "Βήμα 02",
      severity: "error",
    });
  }
  if (parseMeasure(cfg.yde.earthOhms) === null) {
    submissionIssues.push({
      id: "earth",
      message: "Λείπει η μετρημένη αντίσταση γείωσης RA (Ω).",
      target: "install",
      targetLabel: "Βήμα 01",
      severity: "error",
    });
  }
  const lowRisoCircuits = cfg.circuits.flatMap((circuit, index) => {
    const test = cfg.yde.tests[circuit.id];
    if (!test) return [];
    const values = [parseMeasure(test.riso), parseMeasure(test.risoLoad)];
    return values.some((value) => value !== null && value < 1) ? [circuitCode(index)] : [];
  });
  if (lowRisoCircuits.length > 0) {
    submissionIssues.push({
      id: "riso",
      message: `Μέτρηση μόνωσης Riso κάτω από 1 MΩ: ${lowRisoCircuits.join(", ")}.`,
      target: "measure",
      targetLabel: "Βήμα 04",
      severity: "error",
    });
  }

  const goToSubmissionTarget = (target: SubmissionTarget) => {
    if (target === "profile") {
      const profileButton = Array.from(document.querySelectorAll<HTMLButtonElement>("button")).find(
        (button) => button.title.startsWith("Στοιχεία ηλεκτρολόγου"),
      );
      profileButton?.click();
      return;
    }
    const stepTitles: Record<Exclude<SubmissionTarget, "profile">, string> = {
      install: "01 · Στοιχεία Εγκατάστασης",
      panel: "02 · Πίνακας & Μονογραμμικό",
      measure: "04 · Μετρήσεις & Έλεγχοι",
    };
    const stepButton = Array.from(
      document.querySelectorAll<HTMLButtonElement>('nav[aria-label="Ροή εργασίας"] button'),
    ).find((button) => button.title === stepTitles[target]);
    stepButton?.click();
  };

  const folderDocView = folderPreview ? (
    <div className="mx-auto max-w-[210mm] space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Button variant="outline" size="sm" onClick={() => setFolderPreview(null)}>
          ← Πίσω στον φάκελο ΥΔΕ
        </Button>
        <Button size="sm" onClick={() => window.print()}>
          <Printer className="h-4 w-4" />
          Εκτύπωση / Αποθήκευση PDF
        </Button>
      </div>
      <div className="protocol-bundle space-y-6 print:space-y-0">
        <PinchPanViewport allowOneFingerPanWhenZoomed={false}>
        {folderPreview === "protocol" && (
          <ProtocolDocument
            doc={protocolDoc}
            onOwnerRoleChange={(ownerRole) => setYde({ ownerRole })}
            onCheckKindChange={(checkKind) => setYde({ checkKind })}
            onNetworkChange={(network) => setYde({ network })}
            onCheckChange={updateCheck}
            onEarthTypeChange={(earthType) => setYde({ earthType })}
            onLabelAffixedChange={(labelAffixed) => setYde({ labelAffixed })}
            onConclusionChange={(conclusion) => setYde({ conclusion })}
            onNextCheckChange={(nextCheck) => setYde({ nextCheck })}
          />
        )}
        {folderPreview === "katagrafi" && (
          <KatagrafiDocument cfg={cfg} installer={installer} onChangeData={updateKatagrafi} />
        )}
        {folderPreview === "declaration" && (
          <YdeDeclarationDocument cfg={cfg} installer={installer} />
        )}
        {folderPreview === "diagram" && (
          <div className="diagram-page">
            <Diagram cfg={cfg} scale="fit" />
          </div>
        )}
        {folderPreview === "plan" && (
          <div className="diagram-page bg-white">
            <FloorPlanTab cfg={cfg} onChange={onChange} />
          </div>
        )}
        </PinchPanViewport>
      </div>
    </div>
  ) : (
    <div className="mx-auto max-w-3xl space-y-6">
      <InfoBanner>
        Ενιαίος φάκελος ΥΔΕ — προβολή και εκτύπωση κάθε εντύπου, συνολικό PDF ή εξαγωγή σε Word
        (.docx).
      </InfoBanner>

      <section
        aria-label="Έλεγχος Πριν την Υποβολή στον ΔΕΔΔΗΕ"
        className={cn(
          "rounded-lg border bg-card p-5 shadow-xs print:hidden",
          submissionIssues.length === 0 ? "border-electric/50" : "border-warning/60",
        )}
      >
        <div className="flex items-start gap-3">
          {submissionIssues.length === 0 ? (
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-electric-ink" />
          ) : (
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-warning" />
          )}
          <div>
            <h3 className="text-sm font-semibold tracking-tight">
              Έλεγχος Πριν την Υποβολή στον ΔΕΔΔΗΕ
            </h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Αυτόματος έλεγχος υποχρεωτικών στοιχείων, προστασίας και μετρήσεων.
            </p>
          </div>
        </div>

        {submissionIssues.length === 0 ? (
          <div
            role="status"
            className="mt-4 flex items-center gap-2 rounded-md border border-electric/40 bg-electric-soft/50 px-3 py-2.5 text-sm font-semibold text-electric-ink"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            Έτοιμο για υποβολή στον ΔΕΔΔΗΕ
          </div>
        ) : (
          <ul className="mt-4 space-y-2" aria-live="polite">
            {submissionIssues.map((issue) => (
              <li
                key={issue.id}
                className="flex flex-col gap-2 rounded-md border border-border bg-background px-3 py-2.5 sm:flex-row sm:items-center"
              >
                <AlertTriangle
                  className={cn(
                    "h-4 w-4 shrink-0",
                    issue.severity === "error" ? "text-destructive" : "text-warning",
                  )}
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1 text-[13px]">{issue.message}</span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="shrink-0 self-end sm:self-auto"
                  onClick={() => goToSubmissionTarget(issue.target)}
                  aria-label={`Μετάβαση: ${issue.message}`}
                >
                  Μετάβαση
                  <span className="text-[10px] text-muted-foreground">· {issue.targetLabel}</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-lg border border-border bg-card p-5 shadow-xs">
        <h3 className="mb-4 text-sm font-semibold tracking-tight">Ενιαίος φάκελος</h3>
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => setPrintBundleMode(true)}>
            <Printer className="h-4 w-4" />
            Ενιαίο PDF Φακέλου
          </Button>
          <Button
            variant="outline"
            onClick={async () => {
              try {
                await downloadYdeDocx(cfg, installer);
                toast.success("Το αρχείο Word (.docx) του φακέλου ΥΔΕ εξήχθη.");
              } catch {
                toast.error("Αποτυχία δημιουργίας αρχείου Word (.docx).");
              }
            }}
            title="Εξαγωγή ΥΔΕ, Πρωτοκόλλου και Καταγραφής ΕΗΕ σε Word (.docx)"
          >
            <FileDown className="h-4 w-4" />
            Εξαγωγή σε Word (.docx)
          </Button>
          <label className="flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground select-none">
            <input
              type="checkbox"
              checked={includeYdeDeclaration}
              onChange={(e) => setIncludeYdeDeclaration(e.target.checked)}
              className="h-3.5 w-3.5 accent-primary"
            />
            <span>Συμπερίληψη Υπεύθυνης Δήλωσης (ΥΔΕ) στο Ενιαίο PDF</span>
          </label>
        </div>
      </section>

      <section className="rounded-lg border border-border bg-card p-5 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold tracking-tight">
              Κείμενο Υπεύθυνης Δήλωσης Πελάτη (gov.gr)
            </h3>
            <p className="text-xs text-muted-foreground">
              Έτοιμο κείμενο ενημέρωσης επανελέγχου (Ν. 1599/1986) με τα στοιχεία του έργου.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(govGrText);
                  toast.success("Το κείμενο gov.gr αντιγράφηκε στο πρόχειρο.");
                } catch {
                  toast.error("Δεν ήταν δυνατή η αντιγραφή στο πρόχειρο.");
                }
              }}
            >
              <Copy className="h-3.5 w-3.5" />
              Αντιγραφή Κειμένου
            </Button>
            <Button asChild size="sm" variant="outline">
              <a href={govGrMailto}>
                <Mail className="h-3.5 w-3.5" />
                Αποστολή Email στον Πελάτη (mailto:)
              </a>
            </Button>
          </div>
        </div>
        <Textarea readOnly value={govGrText} className="min-h-36 bg-muted/30 text-xs leading-relaxed" />
      </section>

      <section className="grid gap-3 sm:grid-cols-2">
        {folderCards.map((card) => (
          <div
            key={card.key}
            className="flex flex-col rounded-lg border border-border bg-card p-4 shadow-xs"
          >
            <h4 className="text-sm font-semibold tracking-tight">{card.title}</h4>
            <p className="mt-1 flex-1 text-xs text-muted-foreground">{card.description}</p>
            <div className="mt-3 flex gap-2">
              <Button size="sm" variant="outline" onClick={() => setFolderPreview(card.key)}>
                Προβολή
              </Button>
              <Button size="sm" onClick={() => printDoc(card.key)}>
                <Printer className="h-3.5 w-3.5" />
                Εκτύπωση
              </Button>
            </div>
          </div>
        ))}
      </section>
    </div>
  );

  const viewBars: Record<YdeView, React.ReactNode> = {
    installation: (
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <ClipboardCheck className="h-4 w-4 text-electric-ink" />
          01 · Στοιχεία Εγκατάστασης
        </span>
        <div className="ml-auto flex items-center gap-2">
          {voice.error && <span className="text-[11px] text-destructive">{voice.error}</span>}
          {voiceButton}
        </div>
      </div>
    ),
    measurements: (
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <CheckCircle2 className="h-4 w-4 text-electric-ink" />
          04 · Μετρήσεις &amp; Έλεγχοι
        </span>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              onChange(prefillMeasurements(cfg));
              toast.success("Προσυμπληρώθηκαν οι τυπικές αποδεκτές τιμές.");
            }}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Τυπικές τιμές
          </Button>
        </div>
      </div>
    ),
    katagrafi: (
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <FileSpreadsheet className="h-4 w-4 text-electric-ink" />
          05 · Καταγραφή ΕΗΕ
        </span>
      </div>
    ),
    folder: (
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <FileText className="h-4 w-4 text-electric-ink" />
          07 · Φάκελος ΥΔΕ &amp; Εκτύπωση
        </span>
      </div>
    ),
  };

  const viewContent: Record<YdeView, React.ReactNode> = {
    installation: installationView,
    measurements: measurementsView,
    katagrafi: katagrafiView,
    folder: folderDocView,
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border bg-card px-5 py-2.5 print:hidden">
        {viewBars[view]}
      </div>

      <div
        className={cn(
          "flex-1 overflow-y-auto p-5 print:overflow-visible print:p-0",
          printBundleMode && "print:hidden",
        )}
      >
        {viewContent[view]}
      </div>

      {/* Ενιαίος φάκελος εκτύπωσης PDF (προαιρετικά ΥΔΕ, Καταγραφή ΕΗΕ, Πρωτόκολλο, Μονογραμμικό, Κάτοψη) */}
      {printBundleMode && (
        <div className="protocol-bundle hidden print:block print:space-y-0">
          {includeYdeDeclaration && (
            <div style={{ pageBreakAfter: "always", breakAfter: "page" }}>
              <YdeDeclarationDocument cfg={cfg} installer={installer} />
            </div>
          )}
          <div style={{ pageBreakAfter: "always", breakAfter: "page" }}>
            <KatagrafiDocument cfg={cfg} installer={installer} readOnly />
          </div>
          <div style={{ pageBreakAfter: "always", breakAfter: "page" }}>
            <ProtocolDocument
              doc={protocolDoc}
              onOwnerRoleChange={(ownerRole) => setYde({ ownerRole })}
              onCheckKindChange={(checkKind) => setYde({ checkKind })}
              onNetworkChange={(network) => setYde({ network })}
              onCheckChange={updateCheck}
              onEarthTypeChange={(earthType) => setYde({ earthType })}
              onLabelAffixedChange={(labelAffixed) => setYde({ labelAffixed })}
              onConclusionChange={(conclusion) => setYde({ conclusion })}
              onNextCheckChange={(nextCheck) => setYde({ nextCheck })}
            />
          </div>
          <div className="diagram-page" style={{ pageBreakAfter: "always", breakAfter: "page" }}>
            <Diagram cfg={cfg} scale="fit" />
          </div>
          <div className="diagram-page">
            <FloorPlanTab cfg={cfg} onChange={onChange} />
          </div>
        </div>
      )}
    </div>
  );
}
