import { CalendarDays } from "lucide-react";
import { Input } from "@/components/ui/input";
import { grDateToIso, isoToGrDate } from "@/lib/yde";
import { cn } from "@/lib/utils";

interface DateFieldProps {
  id?: string;
  /** Greek "d/m/yyyy" (as stored in cfg.date). */
  value: string;
  onChange: (value: string) => void;
  className?: string;
}

/**
 * Επεξεργάσιμη ημερομηνία: native date picker (ISO value) που αποθηκεύει πάντα
 * την ελληνική μορφή ΗΗ/ΜΜ/ΕΕΕΕ στο cfg.date, ώστε όλα τα έντυπα να συμφωνούν.
 */
export function DateField({ id, value, onChange, className }: DateFieldProps) {
  return (
    <div className="flex items-center gap-2">
      <Input
        id={id}
        type="date"
        lang="el-GR"
        value={grDateToIso(value)}
        onChange={(e) => onChange(isoToGrDate(e.target.value))}
        className={cn("bg-card font-mono text-[13px]", className)}
      />
      <span className="flex shrink-0 items-center gap-1 font-mono text-[13px] text-muted-foreground">
        <CalendarDays className="h-3.5 w-3.5" />
        {value || "ΗΗ/ΜΜ/ΕΕΕΕ"}
      </span>
    </div>
  );
}
