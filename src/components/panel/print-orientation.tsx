import { RectangleHorizontal, RectangleVertical } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";

export type PrintOrientation = "portrait" | "landscape";

/**
 * Ανεξάρτητο state προσανατολισμού εκτύπωσης ανά φύλλο/component (default: Κατακόρυφα).
 * Κάθε φύλλο κρατά τη δική του επιλογή, ώστε κανένα έγγραφο να μην κληρονομεί
 * κατά λάθος τον προσανατολισμό ενός άλλου.
 */
export function usePrintOrientation(initial: PrintOrientation = "portrait") {
  const [orientation, setOrientation] = useState<PrintOrientation>(initial);
  return { orientation, setOrientation };
}

/**
 * Δυναμικός κανόνας @page για εκτύπωση/PDF: ρυθμίζει δυναμικά τον προσανατολισμό
 * του φύλλου A4 (Κατακόρυφα / Οριζόντια) με περιθώριο 6mm. Ο κανόνας μέσα στο
 * <style> υπερισχύει του καθολικού κανόνα του styles.css (τελευταίος κερδίζει).
 * Το `max-height` περιορίζει το σχέδιο ώστε να χωράει ολόκληρο σε 1 σελίδα A4
 * χωρίς κοψίματα (A4 portrait: 297-12=285mm, landscape: 210-12=198mm).
 */
export function PrintOrientationStyle({ orientation }: { orientation: PrintOrientation }) {
  const contentHeightMm = orientation === "landscape" ? 198 : 285;
  return (
    <style>{`@media print {
  @page { size: A4 ${orientation}; margin: 6mm; }
  #print-area svg { max-height: ${contentHeightMm}mm !important; }
}`}</style>
  );
}

interface PrintOrientationToggleProps {
  value: PrintOrientation;
  onChange: (value: PrintOrientation) => void;
  className?: string;
}

/** Επιλογέας προσανατολισμού εκτύπωσης (Κατακόρυφα / Οριζόντια) για τη μπάρα εργαλείων. */
export function PrintOrientationToggle({
  value,
  onChange,
  className,
}: PrintOrientationToggleProps) {
  const options: { key: PrintOrientation; label: string; icon: typeof RectangleVertical }[] = [
    { key: "portrait", label: "Κατακόρυφα (Portrait)", icon: RectangleVertical },
    { key: "landscape", label: "Οριζόντια (Landscape)", icon: RectangleHorizontal },
  ];
  return (
    <div
      role="group"
      aria-label="Προσανατολισμός εκτύπωσης"
      className={cn("flex rounded-md border border-input bg-muted p-0.5", className)}
    >
      {options.map(({ key, label, icon: Icon }) => (
        <button
          key={key}
          type="button"
          onClick={() => onChange(key)}
          aria-pressed={value === key}
          title={`Εκτύπωση σε A4: ${label}`}
          className={cn(
            "flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium",
            value === key ? "bg-primary text-primary-foreground" : "text-muted-foreground",
          )}
        >
          <Icon className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">{label}</span>
        </button>
      ))}
    </div>
  );
}
