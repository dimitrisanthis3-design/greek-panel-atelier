import { forwardRef, useEffect, useState } from "react";
import {
  CIRCUITS_PER_DIAGRAM_PAGE,
  paginateCircuitPages,
  shouldPaginateDiagram,
} from "@/lib/diagram-layout";
import { estimateCircuitPowerKw } from "@/lib/electrical-calc";
import { fuseFor, mainSwitchCode, mcbCode, rcdCode } from "@/lib/hager";
import { loadInstaller } from "@/lib/storage";
import {
  cableCores,
  circuitCode,
  conductorsLabel,
  phaseLabel,
  rcdLabel,
  supplyLabel,
  type Circuit,
  type PanelConfig,
} from "@/lib/panel";
import { emptyInstaller, type Installer } from "@/lib/yde";
import {
  ArrowDown,
  Dot,
  Earth,
  FONT,
  Fuse,
  GREY,
  INK,
  Lamp,
  Rcd,
  SwitchSym,
  Terminal,
  Ticks,
  Txt,
} from "./symbols";

// ── Layout constants ────────────────────────────────────────────────────────
const TABLE_LEFT = 48;

// Column widths for the circuit zone table (horizontal rows)
const COL_W = 86; // width of each circuit column
const CIRC_START = 190; // x of first circuit column centre

// Horizontal zone Y positions (single-page layout)
const ZY = {
  // ── Incoming chain ──────────────────────────────────────────────────────
  supply: 56,       // ΠΑΡΟΧΗ label
  terminal: 76,     // ○ terminal
  ticksIn: 100,     // conductor ticks
  sw1: 110,         // main switch top
  sw2: 162,         // main switch bottom
  fuse1: 174,       // main fuse top
  fuse2: 224,       // main fuse bottom
  junction: 244,    // lamp tap-off dot
  rcd1: 268,        // RCD top
  rcd2: 350,        // RCD bottom
  bus: 374,         // busbar
  // ── Departure zones (horizontal rows) ──────────────────────────────────
  zoneTop: 374,     // busbar = zone separator top
  row0: 374,        // Busbar
  row1: 400,        // ── Zone 1: code / phase ─────────── height 26
  row2: 426,        // ── Zone 2: MCB symbol ─────────────  height 56 (sw top→bot)
  row3: 482,        // ── Zone 3: Amps / Curve / Poles ─── height 26
  row4: 508,        // ── Zone 4: Cable / section ────────  height 26
  row5: 534,        // ── Zone 5: Conductor ticks out ─────  height 20
  row6: 554,        // ── Zone 6: Arrow + Load label ──────  height 92
  row7: 646,        // ── Zone 7: kW row ──────────────────  height 26
  frameBottom: 672, // bottom of departure frame
  // ── Table + title area ──────────────────────────────────────────────────
  tableTop: 682,
  tableRow: 24,
  title: 718,
  height: 826,
};

function clip(s: string, n: number): string {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

// ── Sheet frame ─────────────────────────────────────────────────────────────
function SheetFrame({ width, height }: { width: number; height: number }) {
  return (
    <>
      <rect x={0} y={0} width={width} height={height} fill="#ffffff" />
      <rect x={12} y={12} width={width - 24} height={height - 24} fill="none" stroke={INK} strokeWidth={0.5} />
      <rect x={26} y={26} width={width - 52} height={height - 52} fill="none" stroke={INK} strokeWidth={1.4} />
    </>
  );
}

// ── Title block ──────────────────────────────────────────────────────────────
function TitleBlock({
  cfg,
  installer,
  width,
  pageNumber,
  totalPages,
}: {
  cfg: PanelConfig;
  installer: Installer;
  width: number;
  pageNumber: number;
  totalPages: number;
}) {
  const tbW = 420;
  const tbX = width - 26 - tbW;
  const tbY = ZY.title - 16;
  const tbH = ZY.height - 26 - tbY;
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
  const rowH = tbH / rows.length;

  return (
    <g>
      <rect x={tbX} y={tbY} width={tbW} height={tbH} fill="#ffffff" stroke={INK} strokeWidth={1.2} />
      <line x1={tbX + 270} y1={tbY} x2={tbX + 270} y2={tbY + tbH} stroke={INK} strokeWidth={0.8} />
      {rows.map(([k], r) =>
        r > 0 ? (
          <line
            key={k}
            x1={tbX}
            y1={tbY + rowH * r}
            x2={tbX + 270}
            y2={tbY + rowH * r}
            stroke={INK}
            strokeWidth={0.5}
          />
        ) : null,
      )}
      {rows.map(([k, v], r) => (
        <g key={k}>
          <Txt x={tbX + 5} y={tbY + rowH * r + rowH / 2 + 3} size={5.5} fill={GREY} weight="bold">
            {k}
          </Txt>
          <Txt x={tbX + 74} y={tbY + rowH * r + rowH / 2 + 3} size={7.5}>
            {clip(v || "—", 40)}
          </Txt>
        </g>
      ))}
      {hasAnyMark ? (
        <g>
          <Txt x={tbX + 345} y={tbY + 10} anchor="middle" size={7} weight="bold">
            ΣΦΡΑΓΙΔΑ – ΥΠΟΓΡΑΦΗ
          </Txt>
          {hasStamp && hasSignature ? (
            <>
              <image
                href={installer.stampImage}
                x={tbX + 274}
                y={tbY + 14}
                width={68}
                height={tbH - 24}
                preserveAspectRatio="xMidYMid meet"
              >
                <title>Ψηφιακή σφραγίδα εγκαταστάτη</title>
              </image>
              <image
                href={installer.signatureImage}
                x={tbX + 346}
                y={tbY + 14}
                width={68}
                height={tbH - 24}
                preserveAspectRatio="xMidYMid meet"
              >
                <title>Ψηφιακή υπογραφή εγκαταστάτη</title>
              </image>
            </>
          ) : (
            <image
              href={installer.stampImage || installer.signatureImage}
              x={tbX + 274}
              y={tbY + 14}
              width={140}
              height={tbH - 24}
              preserveAspectRatio="xMidYMid meet"
            >
              <title>Ψηφιακή σφραγίδα και υπογραφή εγκαταστάτη</title>
            </image>
          )}
          <Txt x={tbX + 345} y={tbY + tbH - 4} anchor="middle" size={7} fill={GREY}>
            Φύλλο {pageNumber}/{totalPages}
          </Txt>
        </g>
      ) : (
        <g>
          <Txt x={tbX + 345} y={tbY + 20} anchor="middle" size={10} weight="bold">
            ΜΟΝΟΓΡΑΜΜΙΚΟ
          </Txt>
          <Txt x={tbX + 345} y={tbY + 33} anchor="middle" size={10} weight="bold">
            ΔΙΑΓΡΑΜΜΑ
          </Txt>
          <Txt x={tbX + 345} y={tbY + 48} anchor="middle" size={7.5} fill={GREY}>
            Σύμβολα κατά IEC 60617
          </Txt>
          <Txt x={tbX + 345} y={tbY + 61} anchor="middle" size={7.5} fill={GREY}>
            Φύλλο {pageNumber}/{totalPages} · NTS
          </Txt>
        </g>
      )}
    </g>
  );
}

// ── Dynamic legend (only symbols actually in use) ────────────────────────────
interface LegendUsage {
  hasRcd: boolean;
  hasFuse: boolean;    // main protection is fuse
  hasMcb: boolean;     // MCB or MCCB used somewhere (always true for departures)
  hasDisconnector: boolean; // main switch
  hasLamp: boolean;
  hasEarth: boolean;
  hasTerminal: boolean;
  has1PN: boolean;
  has3P: boolean;
}

function computeLegendUsage(cfg: PanelConfig): LegendUsage {
  return {
    hasRcd: cfg.rcdEnabled,
    hasFuse: cfg.protectionType === "fuse",
    hasMcb: true,
    hasDisconnector: true,
    hasLamp: cfg.indicatorLamp,
    hasEarth: true,
    hasTerminal: true,
    has1PN: cfg.circuits.some((c) => c.poles === "1P+N"),
    has3P: cfg.circuits.some((c) => c.poles === "3P"),
  };
}

type LegendKind =
  | "terminal"
  | "switch"
  | "fuse"
  | "mcb"
  | "rcd"
  | "lamp"
  | "earth"
  | "poles_1pn"
  | "poles_3p";

function legendItems(usage: LegendUsage): Array<[LegendKind, string]> {
  const items: Array<[LegendKind, string]> = [];
  if (usage.hasTerminal) items.push(["terminal", "Ακροδέκτης παροχής (σύνδεση)"]);
  if (usage.hasDisconnector) items.push(["switch", "Γενικός διακόπτης φορτίου (αποζεύκτης)"]);
  if (usage.hasFuse) items.push(["fuse", "Γενική ασφάλεια τήξεως φυσιγγίου gG"]);
  if (usage.hasMcb) items.push(["mcb", "Αυτόματος διακόπτης (MCB / MCCB) — αναχώρηση"]);
  if (usage.hasRcd) items.push(["rcd", "Ρελέ διαρροής ΔΔΡ / RCD 30 mA"]);
  if (usage.hasLamp) items.push(["lamp", "Ενδεικτική λυχνία παρουσίας τάσης (230 V)"]);
  if (usage.hasEarth) items.push(["earth", "Ζυγός / αγωγός προστατευτικής γείωσης PE"]);
  if (usage.has1PN) items.push(["poles_1pn", "Διπολική ασφάλεια 1P+N (φάση + ουδέτερος)"]);
  if (usage.has3P) items.push(["poles_3p", "Τριπολική ασφάλεια 3P (τριφασικό κύκλωμα)"]);
  return items;
}

function LegendSymbol({ kind, x, y }: { kind: LegendKind; x: number; y: number }) {
  const scale = 0.72;
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      {kind === "terminal" && <Terminal x={0} y={30} />}
      {kind === "switch" && <SwitchSym x={0} y1={4} y2={56} kind="disconnector" />}
      {kind === "fuse" && <Fuse x={0} y1={4} y2={56} />}
      {kind === "mcb" && <SwitchSym x={0} y1={4} y2={56} kind="breaker" />}
      {kind === "rcd" && <Rcd x={0} y1={-4} y2={64} />}
      {kind === "lamp" && (
        <g>
          <line x1={0} y1={4} x2={0} y2={56} stroke={INK} strokeWidth={1.4} />
          <Lamp x={0} y={30} />
        </g>
      )}
      {kind === "earth" && <Earth x={0} y={36} />}
      {kind === "poles_1pn" && (
        <g>
          {/* Two parallel lines = 2 poles */}
          <line x1={-6} y1={10} x2={-6} y2={50} stroke={INK} strokeWidth={1.4} />
          <line x1={6} y1={10} x2={6} y2={50} stroke={INK} strokeWidth={1.4} />
          <Txt x={0} y={68} anchor="middle" size={9} weight="bold">1P+N</Txt>
        </g>
      )}
      {kind === "poles_3p" && (
        <g>
          <line x1={-10} y1={10} x2={-10} y2={50} stroke={INK} strokeWidth={1.4} />
          <line x1={0} y1={10} x2={0} y2={50} stroke={INK} strokeWidth={1.4} />
          <line x1={10} y1={10} x2={10} y2={50} stroke={INK} strokeWidth={1.4} />
          <Txt x={0} y={68} anchor="middle" size={9} weight="bold">3P</Txt>
        </g>
      )}
    </g>
  );
}

// ── Main circuit sheet ────────────────────────────────────────────────────────
interface CircuitSheetProps {
  cfg: PanelConfig;
  installer: Installer;
  circuits: readonly Circuit[];
  circuitOffset: number;
  pageNumber: number;
  totalPages: number;
  isPaginated: boolean;
  scale: number | "fit";
}

const CircuitSheetSvg = forwardRef<SVGSVGElement, CircuitSheetProps>(function CircuitSheetSvg(
  { cfg, installer, circuits, circuitOffset, pageNumber, totalPages, isPaginated, scale },
  ref,
) {
  const n = circuits.length;
  const cols = Math.max(n, 1);

  // X center of each circuit column
  const cx = (i: number) => CIRC_START + COL_W * i + COL_W / 2;

  // The "main spine" x sits at the centre of all columns or at a minimum right of labels
  const mainX = Math.max(
    CIRC_START + 300,
    Math.round((cx(0) + cx(cols - 1)) / 2),
  );

  const busLeft = Math.min(cx(0), mainX) - 28;
  const busRight = Math.max(cx(cols - 1), mainX) + 28;
  const tri = cfg.supply === "tri";
  const lampCount = tri ? 3 : 1;
  const lampX = mainX + 100;
  const frameRight = Math.max(busRight + 36, lampX + (lampCount - 1) * 32 + 150);
  const circEnd = CIRC_START + COL_W * cols;
  const W = Math.max(1180, frameRight + 48, circEnd + 48);
  const H = ZY.height;
  const inCores = tri ? 5 : 3;
  const labelX = mainX - 32;
  const width = scale === "fit" ? "100%" : `${Math.round(W * scale)}px`;
  const rangeLabel =
    n > 0 ? `${circuitCode(circuitOffset)}–${circuitCode(circuitOffset + n - 1)}` : "—";

  return (
    <div className="diagram-page bg-white shadow-sheet print:shadow-none">
      <svg
        ref={ref}
        data-diagram-page="circuits"
        xmlns="http://www.w3.org/2000/svg"
        viewBox={`0 0 ${W} ${H}`}
        width={W}
        height={H}
        style={{ width, height: "auto", display: "block" }}
        fontFamily={FONT}
        role="img"
        aria-label={`Μονογραμμικό διάγραμμα πίνακα — Φύλλο ${pageNumber} από ${totalPages}`}
      >
        <SheetFrame width={W} height={H} />

        {/* ── Heading ───────────────────────────────────────────────── */}
        <Txt x={TABLE_LEFT} y={ZY.supply - 10} size={15} weight="bold">
          ΜΟΝΟΓΡΑΜΜΙΚΟ ΔΙΑΓΡΑΜΜΑ
          {isPaginated ? ` (ΦΥΛΛΟ ${pageNumber} / ${totalPages})` : ""}
        </Txt>
        <Txt x={TABLE_LEFT} y={ZY.supply + 6} size={10.5} fill={GREY}>
          {clip(cfg.panelName || "Πίνακας", 48)}
          {isPaginated ? ` · Γραμμές ${rangeLabel}` : ""}
        </Txt>

        {/* ── ΠΑΡΟΧΗ terminal & label ───────────────────────────────── */}
        <Terminal x={mainX} y={ZY.terminal} />
        <line
          x1={mainX} y1={ZY.terminal + 3.5}
          x2={mainX} y2={ZY.sw1}
          stroke={INK} strokeWidth={1.4}
        />
        <Ticks x={mainX} y={ZY.ticksIn} count={inCores} />
        <Txt x={mainX + 16} y={ZY.terminal - 10} size={10} weight="bold">ΠΑΡΟΧΗ ΔΕΗ</Txt>
        <Txt x={mainX + 16} y={ZY.terminal + 4} size={9.5}>{supplyLabel(cfg.supply)}</Txt>
        <Txt x={mainX + 16} y={ZY.ticksIn + 4} fill={GREY} size={8}>
          {conductorsLabel(cfg.supply)}
        </Txt>

        {/* ── Panel enclosure dashed rectangle ─────────────────────── */}
        <rect
          x={TABLE_LEFT}
          y={ZY.sw1 - 14}
          width={frameRight - TABLE_LEFT}
          height={ZY.frameBottom - (ZY.sw1 - 14)}
          fill="none"
          stroke={INK}
          strokeWidth={0.9}
          strokeDasharray="10 4 2 4"
        />
        <Txt x={TABLE_LEFT + 10} y={ZY.sw1 - 2} size={9} weight="bold">ΠΛΑΙΣΙΟ ΠΙΝΑΚΑ</Txt>
        <Txt x={TABLE_LEFT + 10} y={ZY.sw1 + 10} size={8} fill={GREY}>
          {tri ? "Τριφασικός" : "Μονοφασικός"} ·{" "}
          {isPaginated
            ? `${n} γρ. φύλλου (σύν. ${cfg.circuits.length})`
            : `${n} ${n === 1 ? "γραμμή" : "γραμμές"}`}
        </Txt>

        {/* ── Γενικός διακόπτης φορτίου ─────────────────────────────── */}
        <SwitchSym x={mainX} y1={ZY.sw1} y2={ZY.sw2} kind="disconnector" />
        <Txt x={labelX} y={ZY.sw1 + 20} anchor="end" weight="bold">Γεν. Διακόπτης φορτίου</Txt>
        <Txt x={labelX} y={ZY.sw1 + 33} anchor="end">
          {tri ? "4P" : "2P"} {cfg.mainSwitch}A
        </Txt>
        <Txt x={labelX} y={ZY.sw1 + 44} anchor="end" size={7.5} fill={GREY}>
          Hager {mainSwitchCode(cfg)}
        </Txt>
        <line x1={mainX} y1={ZY.sw2} x2={mainX} y2={ZY.fuse1} stroke={INK} strokeWidth={1.4} />

        {/* ── Γενική ασφάλεια / MCB / MCCB ─────────────────────────── */}
        {cfg.protectionType === "fuse" ? (
          <Fuse x={mainX} y1={ZY.fuse1} y2={ZY.fuse2} />
        ) : (
          <SwitchSym x={mainX} y1={ZY.fuse1} y2={ZY.fuse2} kind="breaker" />
        )}
        <Txt x={labelX} y={ZY.fuse1 + 20} anchor="end" weight="bold">Γενική ασφάλεια</Txt>
        <Txt x={labelX} y={ZY.fuse1 + 33} anchor="end">
          {cfg.protectionType === "fuse"
            ? `${tri ? "3×" : ""}Φυσίγγιο gG ${fuseFor(cfg.mainFuse).size} ${cfg.mainFuse}A`
            : cfg.protectionType === "mcb"
              ? `MCB ${tri ? "3P" : "2P"} C${cfg.mainFuse}`
              : `MCCB 3P ${cfg.mainFuse}A 18kA`}
        </Txt>
        <line x1={mainX} y1={ZY.fuse2} x2={mainX} y2={ZY.junction} stroke={INK} strokeWidth={1.4} />

        {/* ── Ενδεικτικές λυχνίες ───────────────────────────────────── */}
        {cfg.indicatorLamp && (
          <g>
            <Dot x={mainX} y={ZY.junction} />
            <line
              x1={mainX} y1={ZY.junction}
              x2={lampX + (lampCount - 1) * 32} y2={ZY.junction}
              stroke={INK} strokeWidth={1.4}
            />
            {Array.from({ length: lampCount }, (_, k) => {
              const lx = lampX + k * 32;
              return (
                <g key={k}>
                  {k < lampCount - 1 && <Dot x={lx} y={ZY.junction} />}
                  <line x1={lx} y1={ZY.junction} x2={lx} y2={ZY.junction + 20} stroke={INK} strokeWidth={1.4} />
                  <Lamp x={lx} y={ZY.junction + 29} />
                  <line x1={lx} y1={ZY.junction + 38} x2={lx} y2={ZY.junction + 50} stroke={INK} strokeWidth={1.4} />
                  <Txt x={lx} y={ZY.junction + 60} anchor="middle" size={7.5} fill={GREY}>
                    {tri ? `L${k + 1}` : "L"}-N
                  </Txt>
                </g>
              );
            })}
            <Txt x={lampX + (lampCount - 1) * 32 + 18} y={ZY.junction + 25} weight="bold">
              {tri ? "Ενδεικτικές λυχνίες" : "Ενδεικτική λυχνία"}
            </Txt>
            <Txt x={lampX + (lampCount - 1) * 32 + 18} y={ZY.junction + 38}>230V</Txt>
          </g>
        )}

        {/* ── RCD ───────────────────────────────────────────────────── */}
        {cfg.rcdEnabled ? (
          <g>
            <Rcd x={mainX} y1={ZY.rcd1} y2={ZY.rcd2} />
            <Txt x={labelX} y={ZY.rcd1 + 28} anchor="end" weight="bold">Ρελέ διαρροής (RCD)</Txt>
            <Txt x={labelX} y={ZY.rcd1 + 41} anchor="end">{rcdLabel(cfg)}</Txt>
            <Txt x={labelX} y={ZY.rcd1 + 53} anchor="end" fill={GREY} size={7.5}>
              Hager {rcdCode(cfg)}
            </Txt>
          </g>
        ) : (
          <line x1={mainX} y1={ZY.rcd1} x2={mainX} y2={ZY.rcd2} stroke={INK} strokeWidth={1.4} />
        )}
        <line x1={mainX} y1={ZY.rcd2} x2={mainX} y2={ZY.bus} stroke={INK} strokeWidth={1.4} />

        {/* ── Ζυγός L/N ─────────────────────────────────────────────── */}
        <line x1={busLeft} y1={ZY.bus} x2={busRight} y2={ZY.bus} stroke={INK} strokeWidth={4} />
        <Dot x={mainX} y={ZY.bus} />
        <Txt x={busLeft - 10} y={ZY.bus + 4} anchor="end" size={8.5} weight="bold">
          {tri ? "ΖΥΓΟΣ L1-L2-L3-N" : "ΖΥΓΟΣ L-N"}
        </Txt>

        {/* ── PE bar ────────────────────────────────────────────────── */}
        <line
          x1={TABLE_LEFT + 32} y1={ZY.row2 + 10}
          x2={TABLE_LEFT + 32} y2={ZY.row5}
          stroke={INK} strokeWidth={1.4}
        />
        <line
          x1={TABLE_LEFT + 20} y1={ZY.row2 + 10}
          x2={TABLE_LEFT + 44} y2={ZY.row2 + 10}
          stroke={INK} strokeWidth={3}
        />
        <Earth x={TABLE_LEFT + 32} y={ZY.row5} />
        <Txt x={TABLE_LEFT + 52} y={ZY.row2 + 1} size={8.5} weight="bold">PE</Txt>
        <Txt x={TABLE_LEFT + 52} y={ZY.row2 + 13} size={7.5} fill={GREY}>Ζυγός γείωσης</Txt>

        {/* ── Horizontal zone separators ─────────────────────────────── */}
        {[ZY.row1, ZY.row2, ZY.row3, ZY.row4, ZY.row5, ZY.row6, ZY.row7, ZY.frameBottom].map((y, idx) => (
          <line
            key={idx}
            x1={CIRC_START}
            y1={y}
            x2={circEnd}
            y2={y}
            stroke={INK}
            strokeWidth={idx === 0 || idx === 7 ? 1.4 : 0.5}
          />
        ))}
        {/* Zone labels (left of CIRC_START) */}
        {[
          [ZY.row1, ZY.row2, "Κύκλωμα / Φάση"],
          [ZY.row2, ZY.row3, "MCB (IEC 60617)"],
          [ZY.row3, ZY.row4, "Αμπέρ / Καμπύλη / Πόλοι"],
          [ZY.row4, ZY.row5, "Καλώδιο / Διατομή"],
          [ZY.row5, ZY.row6, "Αγωγοί"],
          [ZY.row6, ZY.row7, "Φορτίο"],
          [ZY.row7, ZY.frameBottom, "Ισχύς (kW)"],
        ].map(([y1, y2, label], idx) => (
          <Txt
            key={idx}
            x={CIRC_START - 8}
            y={((y1 as number) + (y2 as number)) / 2 + 4}
            anchor="end"
            size={8}
            fill={GREY}
          >
            {label as string}
          </Txt>
        ))}

        {/* ── No circuits placeholder ───────────────────────────────── */}
        {n === 0 && (
          <Txt x={(busLeft + busRight) / 2} y={ZY.row2 + 30} anchor="middle" fill={GREY} size={11}>
            Προσθέστε γραμμές από τη φόρμα
          </Txt>
        )}

        {/* ── Circuit columns ───────────────────────────────────────── */}
        {circuits.map((c, i) => {
          const x = cx(i);
          const kw = estimateCircuitPowerKw(c);
          return (
            <g key={c.id}>
              {/* Vertical column separator */}
              <line
                x1={CIRC_START + COL_W * i} y1={ZY.row1}
                x2={CIRC_START + COL_W * i} y2={ZY.frameBottom}
                stroke={INK} strokeWidth={i === 0 ? 1.2 : 0.5}
              />

              {/* Bus drop */}
              <Dot x={x} y={ZY.bus} />
              <line x1={x} y1={ZY.bus} x2={x} y2={ZY.row2} stroke={INK} strokeWidth={1.4} />

              {/* Zone 1: Circuit code / phase (shifted left of the drop line) */}
              <Txt x={x - 12} y={ZY.row1 + 10} anchor="middle" weight="bold" size={12}>
                {circuitCode(circuitOffset + i)}
              </Txt>
              <Txt x={x - 12} y={ZY.row1 + 22} anchor="middle" size={8.5} fill={GREY}>
                {phaseLabel(c)}
              </Txt>

              {/* Zone 2: MCB symbol */}
              <SwitchSym x={x} y1={ZY.row2 + 2} y2={ZY.row3 - 2} kind="breaker" />

              {/* Zone 3: Amps / Curve / Poles */}
              <Txt x={x} y={ZY.row3 + 11} anchor="middle" weight="bold" size={11}>
                {c.curve}{c.amps}A
              </Txt>
              <Txt x={x} y={ZY.row3 + 22} anchor="middle" size={8} fill={GREY}>
                {c.poles}
              </Txt>

              {/* Zone 4: Cable — white halo so the vertical rule stays clear of the text */}
              <text
                x={x}
                y={ZY.row4 + 16}
                textAnchor="middle"
                fontFamily={FONT}
                fontSize={9.5}
                fill={INK}
                stroke="#ffffff"
                strokeWidth={4}
                strokeLinejoin="round"
                paintOrder="stroke"
              >
                NYM {c.cable} mm²
              </text>

              {/* Zone 5: Ticks out */}
              <Ticks x={x} y={ZY.row5 + 10} count={cableCores(c.cable)} />
              <line x1={x} y1={ZY.row5 + 18} x2={x} y2={ZY.row7 - 16} stroke={INK} strokeWidth={1.4} />

              {/* Zone 6: Load label (rotated, bottom/centre-aligned in taller cell) */}
              <ArrowDown x={x} y={ZY.row7 - 8} />
              <Txt x={x - 14} y={ZY.row7 - 12} rotate={-90} size={10}>
                {clip(c.description || "—", 20)}
              </Txt>

              {/* Zone 7: kW */}
              <Txt x={x} y={ZY.row7 + 16} anchor="middle" size={9}>
                {kw.toFixed(2)} kW
              </Txt>
            </g>
          );
        })}

        {/* Right column border */}
        {n > 0 && (
          <line
            x1={circEnd} y1={ZY.row1}
            x2={circEnd} y2={ZY.frameBottom}
            stroke={INK} strokeWidth={1.2}
          />
        )}

        {/* ── Legend reference or inline note ───────────────────────── */}
        {isPaginated ? (
          <g>
            <Txt x={TABLE_LEFT} y={ZY.title + 14} size={9} weight="bold">
              ΥΠΟΜΝΗΜΑ ΣΥΜΒΟΛΩΝ &amp; ΚΑΤΑΝΟΜΗ ΦΟΡΤΙΩΝ
            </Txt>
            <Txt x={TABLE_LEFT} y={ZY.title + 30} size={8.5} fill={GREY}>
              Βλέπε ξεχωριστή σελίδα Α4 στο τέλος (Φύλλο {totalPages}/{totalPages}).
            </Txt>
            <Txt x={TABLE_LEFT} y={ZY.title + 46} size={8} fill={GREY}>
              Σύνολο γραμμών πίνακα: {cfg.circuits.length} · Σελίδα {pageNumber} από {totalPages}
            </Txt>
          </g>
        ) : (
          <InlineLegend cfg={cfg} y={ZY.title} />
        )}

        <TitleBlock
          cfg={cfg}
          installer={installer}
          width={W}
          pageNumber={pageNumber}
          totalPages={totalPages}
        />
      </svg>
    </div>
  );
});

// ── Inline legend (single-page panels) ──────────────────────────────────────
function InlineLegend({ cfg, y }: { cfg: PanelConfig; y: number }) {
  const usage = computeLegendUsage(cfg);
  const items = legendItems(usage).slice(0, 6);
  const cols = 3;
  const colW = 220;
  const titleH = 16;
  const rowH = 33;
  const rows = Math.max(1, Math.ceil(items.length / cols));
  const boxW = cols * colW;
  const boxH = titleH + rows * rowH;
  return (
    <g>
      {/* Ενιαίο κλειστό πλαίσιο υπομνήματος (τεχνικός πίνακας CAD) */}
      <rect
        x={TABLE_LEFT}
        y={y}
        width={boxW}
        height={boxH}
        fill="#ffffff"
        stroke={INK}
        strokeWidth={1}
      />
      <line
        x1={TABLE_LEFT}
        y1={y + titleH}
        x2={TABLE_LEFT + boxW}
        y2={y + titleH}
        stroke={INK}
        strokeWidth={0.6}
      />
      <Txt x={TABLE_LEFT + 6} y={y + 11} size={8.5} weight="bold">
        ΥΠΟΜΝΗΜΑ ΣΥΜΒΟΛΩΝ (IEC 60617)
      </Txt>
      {/* Κάθετες διαχωριστικές γραμμές πλέγματος */}
      {Array.from({ length: cols - 1 }, (_, i) => (
        <line
          key={`legend-col-${i}`}
          x1={TABLE_LEFT + (i + 1) * colW}
          y1={y + titleH}
          x2={TABLE_LEFT + (i + 1) * colW}
          y2={y + boxH}
          stroke={INK}
          strokeWidth={0.5}
        />
      ))}
      {/* Οριζόντιες διαχωριστικές γραμμές πλέγματος */}
      {Array.from({ length: rows - 1 }, (_, i) => (
        <line
          key={`legend-row-${i}`}
          x1={TABLE_LEFT}
          y1={y + titleH + (i + 1) * rowH}
          x2={TABLE_LEFT + boxW}
          y2={y + titleH + (i + 1) * rowH}
          stroke={INK}
          strokeWidth={0.5}
        />
      ))}
      {items.map(([kind, label], k) => {
        const col = k % cols;
        const row = Math.floor(k / cols);
        const ix = TABLE_LEFT + col * colW + 12;
        const iy = y + titleH + row * rowH + 4;
        return (
          <g key={kind}>
            <g transform={`translate(${ix} ${iy}) scale(0.55)`}>
              <LegendSymbol kind={kind} x={0} y={0} />
            </g>
            <Txt x={ix + 26} y={iy + 16} size={8}>{label}</Txt>
          </g>
        );
      })}
    </g>
  );
}

// ── Summary Load Table sheet (separate 2nd A4 page) ─────────────────────────
function LoadTableSheetSvg({
  cfg,
  installer,
  pageNumber,
  totalPages,
  scale,
}: {
  cfg: PanelConfig;
  installer: Installer;
  pageNumber: number;
  totalPages: number;
  scale: number | "fit";
}) {
  const W = 1180;
  const H = ZY.height;
  const width = scale === "fit" ? "100%" : `${Math.round(W * scale)}px`;
  const tableX = TABLE_LEFT;
  const tableW = W - TABLE_LEFT * 2;
  const headerY = 104;
  const rowH = 24;
  const cols = [
    { label: "Κύκλωμα", w: 78, anchor: "middle" as const },
    { label: "Αμπέρ / Καμπύλη", w: 120, anchor: "middle" as const },
    { label: "Πόλοι", w: 74, anchor: "middle" as const },
    { label: "Καλώδιο (mm²)", w: 138, anchor: "middle" as const },
    { label: "Φάση", w: 74, anchor: "middle" as const },
    { label: "Φορτίο (kW)", w: 100, anchor: "middle" as const },
    { label: "Περιγραφή", w: tableW - 584, anchor: "start" as const },
  ];
  const colX: number[] = [];
  cols.reduce((acc, col) => {
    colX.push(acc);
    return acc + col.w;
  }, tableX);
  const visibleCircuits = cfg.circuits.slice(0, 22);
  const tableBottom = headerY + rowH * (visibleCircuits.length + 1);
  const totalKw = cfg.circuits.reduce((sum, c) => sum + estimateCircuitPowerKw(c), 0);

  return (
    <div
      className="diagram-page bg-white shadow-sheet print:shadow-none"
      style={{ pageBreakBefore: "always", breakBefore: "page" }}
    >
      <svg
        data-diagram-page="load-table"
        xmlns="http://www.w3.org/2000/svg"
        viewBox={`0 0 ${W} ${H}`}
        width={W}
        height={H}
        style={{ width, height: "auto", display: "block" }}
        fontFamily={FONT}
        role="img"
        aria-label={`Συγκεντρωτικός πίνακας φορτίων — Φύλλο ${pageNumber} από ${totalPages}`}
      >
        <SheetFrame width={W} height={H} />

        <Txt x={TABLE_LEFT} y={56} size={15} weight="bold">
          ΣΥΓΚΕΝΤΡΩΤΙΚΟΣ ΠΙΝΑΚΑΣ ΦΟΡΤΙΩΝ
        </Txt>
        <Txt x={TABLE_LEFT} y={74} size={10} fill={GREY}>
          {clip(cfg.panelName || "Πίνακας", 52)} · {supplyLabel(cfg.supply)} · {cfg.circuits.length}{" "}
          αναχωρήσεις · Συνολική εκτιμώμενη ισχύς: {totalKw.toFixed(2)} kW
        </Txt>

        <rect
          x={tableX}
          y={headerY}
          width={tableW}
          height={rowH}
          fill="#f4f4f5"
          stroke={INK}
          strokeWidth={1.1}
        />
        {cols.map((col, ci) => {
          const x0 = colX[ci] ?? tableX;
          const tx = col.anchor === "middle" ? x0 + col.w / 2 : x0 + 8;
          return (
            <g key={col.label}>
              {ci > 0 && (
                <line
                  x1={x0}
                  y1={headerY}
                  x2={x0}
                  y2={tableBottom}
                  stroke={INK}
                  strokeWidth={0.5}
                />
              )}
              <Txt x={tx} y={headerY + 16} anchor={col.anchor} size={9} weight="bold">
                {col.label}
              </Txt>
            </g>
          );
        })}

        {visibleCircuits.map((c, idx) => {
          const y = headerY + rowH * (idx + 1);
          const kw = estimateCircuitPowerKw(c);
          const values = [
            circuitCode(idx),
            `${c.curve}${c.amps}A`,
            c.poles,
            `NYM ${c.cable}`,
            phaseLabel(c),
            kw.toFixed(2),
            clip(c.description || "—", 62),
          ];
          return (
            <g key={c.id}>
              <line
                x1={tableX}
                y1={y + rowH}
                x2={tableX + tableW}
                y2={y + rowH}
                stroke={INK}
                strokeWidth={0.5}
              />
              {cols.map((col, ci) => {
                const x0 = colX[ci] ?? tableX;
                const tx = col.anchor === "middle" ? x0 + col.w / 2 : x0 + 8;
                return (
                  <Txt
                    key={col.label}
                    x={tx}
                    y={y + 16}
                    anchor={col.anchor}
                    size={9}
                    weight={ci === 0 ? "bold" : "normal"}
                  >
                    {values[ci] ?? "—"}
                  </Txt>
                );
              })}
            </g>
          );
        })}

        <rect
          x={tableX}
          y={headerY}
          width={tableW}
          height={tableBottom - headerY}
          fill="none"
          stroke={INK}
          strokeWidth={1.1}
        />

        <TitleBlock
          cfg={cfg}
          installer={installer}
          width={W}
          pageNumber={pageNumber}
          totalPages={totalPages}
        />
      </svg>
    </div>
  );
}

// ── Phase load computation ───────────────────────────────────────────────────
function computePhaseLoads(cfg: PanelConfig): { phase: string; kw: number; lines: number }[] {
  if (cfg.supply === "mono") {
    return [
      {
        phase: "L",
        kw: cfg.circuits.reduce((sum, c) => sum + estimateCircuitPowerKw(c), 0),
        lines: cfg.circuits.length,
      },
    ];
  }
  const loads = [
    { phase: "L1", kw: 0, lines: 0 },
    { phase: "L2", kw: 0, lines: 0 },
    { phase: "L3", kw: 0, lines: 0 },
  ];
  cfg.circuits.forEach((c, index) => {
    const power = estimateCircuitPowerKw(c);
    if (c.poles === "3P" || c.phase === "L123") {
      loads.forEach((load) => { load.kw += power / 3; load.lines += 1; });
      return;
    }
    const fallbackPhase = `L${(index % 3) + 1}`;
    const phase = c.phase === "L" ? fallbackPhase : c.phase;
    const target = loads.find((l) => l.phase === phase) ?? loads[0]!;
    target.kw += power;
    target.lines += 1;
  });
  return loads;
}

// ── Legend + Load sheet (last page when paginated) ───────────────────────────
function LegendSheetSvg({
  cfg,
  installer,
  pageNumber,
  totalPages,
  scale,
}: {
  cfg: PanelConfig;
  installer: Installer;
  pageNumber: number;
  totalPages: number;
  scale: number | "fit";
}) {
  const W = 1180;
  const H = ZY.height;
  const width = scale === "fit" ? "100%" : `${Math.round(W * scale)}px`;
  const loads = computePhaseLoads(cfg);
  const totalKw = cfg.circuits.reduce((sum, c) => sum + estimateCircuitPowerKw(c), 0);
  const usage = computeLegendUsage(cfg);
  const items = legendItems(usage);

  const LEGEND_ROW_H = 68;
  const LEGEND_LEFT = TABLE_LEFT;
  const LEGEND_COL_W = 530;
  const LOAD_LEFT = 630;

  return (
    <div className="diagram-page bg-white shadow-sheet print:shadow-none">
      <svg
        data-diagram-page="legend"
        xmlns="http://www.w3.org/2000/svg"
        viewBox={`0 0 ${W} ${H}`}
        width={W}
        height={H}
        style={{ width, height: "auto", display: "block" }}
        fontFamily={FONT}
        role="img"
        aria-label={`Υπόμνημα συμβόλων και πίνακας φορτίων — Φύλλο ${pageNumber} από ${totalPages}`}
      >
        <SheetFrame width={W} height={H} />

        <Txt x={TABLE_LEFT} y={56} size={15} weight="bold">
          ΥΠΟΜΝΗΜΑ ΣΥΜΒΟΛΩΝ (IEC 60617) &amp; ΚΑΤΑΝΟΜΗ ΦΟΡΤΙΩΝ
        </Txt>
        <Txt x={TABLE_LEFT} y={74} size={10} fill={GREY}>
          {clip(cfg.panelName || "Πίνακας", 52)} · {supplyLabel(cfg.supply)} · {cfg.circuits.length}{" "}
          αναχωρήσεις · Φύλλο {pageNumber}/{totalPages}
        </Txt>

        {/* ── Left column: dynamic IEC legend (ενιαίος τεχνικός πίνακας) ── */}
        <Txt x={LEGEND_LEFT} y={112} size={11} weight="bold">ΥΠΟΜΝΗΜΑ ΣΥΜΒΟΛΩΝ</Txt>
        <rect
          x={LEGEND_LEFT} y={130}
          width={LEGEND_COL_W} height={items.length * LEGEND_ROW_H}
          fill="#ffffff" stroke={INK} strokeWidth={1}
        />
        {items.map(([kind], idx) =>
          idx > 0 ? (
            <line
              key={`legend-sep-${kind}`}
              x1={LEGEND_LEFT} y1={130 + idx * LEGEND_ROW_H}
              x2={LEGEND_LEFT + LEGEND_COL_W} y2={130 + idx * LEGEND_ROW_H}
              stroke={INK} strokeWidth={0.5}
            />
          ) : null,
        )}
        {items.map(([kind, label], idx) => {
          const y0 = 130 + idx * LEGEND_ROW_H;
          return (
            <g key={kind}>
              {/* Symbol centred at x=LEGEND_LEFT+36 */}
              <g transform={`translate(${LEGEND_LEFT + 36} ${y0 + 8}) scale(0.72)`}>
                <LegendSymbol kind={kind} x={0} y={0} />
              </g>
              <Txt x={LEGEND_LEFT + 80} y={y0 + 32} size={10} weight="bold">{label}</Txt>
            </g>
          );
        })}

        {/* ── Right column: phase loads table ──────────────────────── */}
        <Txt x={LOAD_LEFT} y={112} size={11} weight="bold">
          ΚΑΤΑΝΟΜΗ ΕΚΤΙΜΩΜΕΝΟΥ ΦΟΡΤΙΟΥ ΑΝΑ ΦΑΣΗ
        </Txt>
        <rect
          x={LOAD_LEFT} y={130}
          width={490} height={38 + loads.length * 38}
          fill="#ffffff" stroke={INK} strokeWidth={0.9}
        />
        {[130, 170].map((y) => (
          <line key={y} x1={LOAD_LEFT} y1={y} x2={LOAD_LEFT + 490} y2={y} stroke={INK} strokeWidth={0.6} />
        ))}
        <line x1={LOAD_LEFT + 130} y1={130} x2={LOAD_LEFT + 130} y2={130 + 38 + loads.length * 38} stroke={INK} strokeWidth={0.6} />
        <line x1={LOAD_LEFT + 320} y1={130} x2={LOAD_LEFT + 320} y2={130 + 38 + loads.length * 38} stroke={INK} strokeWidth={0.6} />
        <Txt x={LOAD_LEFT + 65} y={155} anchor="middle" size={9} weight="bold">Φάση</Txt>
        <Txt x={LOAD_LEFT + 225} y={155} anchor="middle" size={9} weight="bold">Pεκτ. (kW)</Txt>
        <Txt x={LOAD_LEFT + 405} y={155} anchor="middle" size={9} weight="bold">Αναχωρήσεις</Txt>
        {loads.map((load, idx) => {
          const y = 170 + idx * 38;
          return (
            <g key={load.phase}>
              <line x1={LOAD_LEFT} y1={y} x2={LOAD_LEFT + 490} y2={y} stroke={INK} strokeWidth={0.5} />
              <Txt x={LOAD_LEFT + 65} y={y + 24} anchor="middle" size={10} weight="bold">{load.phase}</Txt>
              <Txt x={LOAD_LEFT + 225} y={y + 24} anchor="middle" size={10}>{load.kw.toFixed(2)}</Txt>
              <Txt x={LOAD_LEFT + 405} y={y + 24} anchor="middle" size={10}>{load.lines}</Txt>
            </g>
          );
        })}
        <Txt x={LOAD_LEFT} y={210 + loads.length * 38} size={10.5} weight="bold">
          Συνολική εκτιμώμενη ισχύς πίνακα: {totalKw.toFixed(2)} kW
        </Txt>
        {cfg.supply === "tri" && (
          <Txt x={LOAD_LEFT} y={228 + loads.length * 38} size={8} fill={GREY}>
            Τριπολικές γραμμές επιμερίζονται ισόποσα στις φάσεις L1, L2, L3.
          </Txt>
        )}

        {/* Construction note box */}
        <rect
          x={LOAD_LEFT} y={270 + loads.length * 38}
          width={490} height={120}
          fill="#ffffff" stroke={INK} strokeWidth={0.9}
        />
        <Txt x={LOAD_LEFT + 16} y={294 + loads.length * 38} size={9.5} weight="bold">
          ΣΤΟΙΧΕΙΑ ΚΑΤΑΣΚΕΥΗΣ &amp; ΠΡΟΣΤΑΣΙΑΣ ΠΙΝΑΚΑ
        </Txt>
        <Txt x={LOAD_LEFT + 16} y={318 + loads.length * 38} size={9}>
          Τύπος πίνακα: □ Επίτοιχος □ Χωνευτός (IP: ______)
        </Txt>
        <Txt x={LOAD_LEFT + 16} y={342 + loads.length * 38} size={9}>
          Γεν. Διακόπτης: {cfg.mainSwitch}A · Γεν. Ασφάλεια: {cfg.mainFuse}A
        </Txt>
        <Txt x={LOAD_LEFT + 16} y={366 + loads.length * 38} size={9}>
          Ρελέ Διαρροής: {cfg.rcdEnabled ? rcdLabel(cfg) : "Χωρίς ΔΔΡ"}
        </Txt>

        <Txt x={TABLE_LEFT} y={ZY.title + 24} size={8.5} fill={GREY}>
          Ηλεκτρολογικό μονογραμμικό σχέδιο κατά ΕΛΟΤ 60364 / HD 384 — Πλήρες σύνολο {totalPages} φύλλων Α4.
        </Txt>

        <TitleBlock
          cfg={cfg}
          installer={installer}
          width={W}
          pageNumber={pageNumber}
          totalPages={totalPages}
        />
      </svg>
    </div>
  );
}

// ── Main exported component ──────────────────────────────────────────────────
export const Diagram = forwardRef<
  SVGSVGElement,
  { cfg: PanelConfig; scale: number | "fit"; includeLoadTable?: boolean }
>(
  function Diagram({ cfg, scale, includeLoadTable = false }, ref) {
    const [installer, setInstaller] = useState<Installer>(emptyInstaller);
    useEffect(() => {
      setInstaller(loadInstaller());
    }, []);

    if (!shouldPaginateDiagram(cfg.circuits.length)) {
      const totalPages = includeLoadTable && cfg.circuits.length > 0 ? 2 : 1;
      return (
        <div className="space-y-6 print:space-y-0">
          <CircuitSheetSvg
            ref={ref}
            cfg={cfg}
            installer={installer}
            circuits={cfg.circuits}
            circuitOffset={0}
            pageNumber={1}
            totalPages={totalPages}
            isPaginated={false}
            scale={scale}
          />
          {includeLoadTable && cfg.circuits.length > 0 && (
            <LoadTableSheetSvg
              cfg={cfg}
              installer={installer}
              pageNumber={2}
              totalPages={totalPages}
              scale={scale}
            />
          )}
        </div>
      );
    }

    const pages = paginateCircuitPages(cfg.circuits, CIRCUITS_PER_DIAGRAM_PAGE);
    const hasLoadTable = includeLoadTable && cfg.circuits.length > 0;
    const totalPages = pages.length + (hasLoadTable ? 2 : 1);
    let offset = 0;

    return (
      <div className="space-y-6 print:space-y-0">
        {pages.map((circuits, idx) => {
          const currentOffset = offset;
          offset += circuits.length;
          return (
            <CircuitSheetSvg
              key={`diagram-sheet-${idx}`}
              ref={idx === 0 ? ref : undefined}
              cfg={cfg}
              installer={installer}
              circuits={circuits}
              circuitOffset={currentOffset}
              pageNumber={idx + 1}
              totalPages={totalPages}
              isPaginated
              scale={scale}
            />
          );
        })}
        {hasLoadTable && (
          <LoadTableSheetSvg
            cfg={cfg}
            installer={installer}
            pageNumber={pages.length + 1}
            totalPages={totalPages}
            scale={scale}
          />
        )}
        <LegendSheetSvg
          cfg={cfg}
          installer={installer}
          pageNumber={totalPages}
          totalPages={totalPages}
          scale={scale}
        />
      </div>
    );
  },
);
