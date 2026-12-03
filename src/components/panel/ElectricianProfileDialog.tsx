// Μόνιμο «Προφίλ Ηλεκτρολόγου»: στοιχεία εγκαταστάτη, ψηφιακή σφραγίδα/υπογραφή και όργανα.
// Συμπληρώνεται μία φορά και περνά αυτόματα σε κάθε έργο και έντυπο ΥΔΕ (αποθήκευση στη συσκευή).
import { ImagePlus, Trash2, UserCog } from "lucide-react";
import { useRef } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Installer } from "@/lib/yde";
import { cn } from "@/lib/utils";

const MAX_STAMP_IMAGE_DATA_URL = 1_200_000;

/** Shrink a stamp/signature image to an embedded PNG data URL (standalone SVG/CAD friendly). */
async function prepareStampImage(file: File): Promise<string> {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
    throw new Error("Επιτρέπονται μόνο αρχεία PNG ή JPG.");
  }
  if (file.size > 12 * 1024 * 1024) {
    throw new Error("Η εικόνα πρέπει να είναι μικρότερη από 12 MB.");
  }

  const bitmap = await createImageBitmap(file);
  try {
    let width = bitmap.width;
    let height = bitmap.height;
    const scale = Math.min(1, 1000 / width, 650 / height);
    width = Math.max(1, Math.round(width * scale));
    height = Math.max(1, Math.round(height * scale));
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Δεν ήταν δυνατή η επεξεργασία της εικόνας.");

    for (let attempt = 0; attempt < 7; attempt += 1) {
      canvas.width = width;
      canvas.height = height;
      context.clearRect(0, 0, width, height);
      context.drawImage(bitmap, 0, 0, width, height);
      // Embed PNG for standalone SVG/CAD compatibility and preserve transparency.
      const dataUrl = canvas.toDataURL("image/png");
      if (dataUrl.length <= MAX_STAMP_IMAGE_DATA_URL) return dataUrl;
      width = Math.max(1, Math.round(width * 0.82));
      height = Math.max(1, Math.round(height * 0.82));
    }
    throw new Error("Η εικόνα παραμένει πολύ μεγάλη μετά τη συμπίεση.");
  } finally {
    bitmap.close();
  }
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

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  installer: Installer;
  onChange: (next: Installer) => void;
}

export function ElectricianProfileDialog({ open, onOpenChange, installer, onChange }: Props) {
  const stampFileRef = useRef<HTMLInputElement>(null);
  const signatureFileRef = useRef<HTMLInputElement>(null);

  const setField = (k: keyof Installer, v: string) => onChange({ ...installer, [k]: v });

  const setImage = async (
    k: "stampImage" | "signatureImage",
    file: File | undefined,
    success: string,
  ) => {
    if (!file) return;
    try {
      const image = await prepareStampImage(file);
      onChange({ ...installer, [k]: image });
      toast.success(success);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Δεν ήταν δυνατή η φόρτωση της εικόνας.",
      );
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <UserCog className="h-4 w-4 text-electric-ink" />
            Προφίλ Ηλεκτρολόγου
          </DialogTitle>
          <DialogDescription>
            Τα στοιχεία αποθηκεύονται μόνιμα σε αυτή τη συσκευή και περνούν αυτόματα σε κάθε έργο
            και έντυπο ΥΔΕ.
          </DialogDescription>
        </DialogHeader>

        <section className="rounded-lg border border-border bg-card p-5 shadow-xs">
          <h3 className="mb-4 text-sm font-semibold tracking-tight">
            Στοιχεία Ηλεκτρολόγου Εγκαταστάτη
          </h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Ονοματεπώνυμο" htmlFor="iName" className="sm:col-span-2">
              <Input
                id="iName"
                value={installer.name}
                onChange={(e) => setField("name", e.target.value)}
                className="bg-card"
              />
            </Field>
            <Field label="Τίτλος / Ειδικότητα" htmlFor="iTitle">
              <Input
                id="iTitle"
                value={installer.title}
                onChange={(e) => setField("title", e.target.value)}
                className="bg-card"
              />
            </Field>
            <Field label="Αριθμός Άδειας" htmlFor="iLicense">
              <Input
                id="iLicense"
                value={installer.licenseNo}
                onChange={(e) => setField("licenseNo", e.target.value)}
                className="bg-card font-mono text-[13px]"
              />
            </Field>
            <Field label="Βεβ. Αναγγελίας" htmlFor="iAnnouncement">
              <Input
                id="iAnnouncement"
                value={installer.announcementNo}
                onChange={(e) => setField("announcementNo", e.target.value)}
                className="bg-card font-mono text-[13px]"
              />
            </Field>
            <Field label="Κατηγορία" htmlFor="iCategory">
              <Input
                id="iCategory"
                value={installer.category}
                onChange={(e) => setField("category", e.target.value)}
                className="bg-card"
              />
            </Field>
            <Field label="Ειδικότητα (Κλάδος)" htmlFor="iSpecialty">
              <Input
                id="iSpecialty"
                value={installer.specialty}
                onChange={(e) => setField("specialty", e.target.value)}
                className="bg-card"
              />
            </Field>
            <Field label="Α.Μ. / Ε.Ε.Τ.Ε.Μ." htmlFor="iAm">
              <Input
                id="iAm"
                value={installer.amNo}
                onChange={(e) => setField("amNo", e.target.value)}
                className="bg-card font-mono text-[13px]"
              />
            </Field>
            <Field label="ΑΦΜ" htmlFor="iAfm">
              <Input
                id="iAfm"
                value={installer.afm}
                onChange={(e) => setField("afm", e.target.value)}
                className="bg-card font-mono text-[13px]"
              />
            </Field>
            <Field label="ΔΟΥ" htmlFor="iDoy">
              <Input
                id="iDoy"
                value={installer.doy}
                onChange={(e) => setField("doy", e.target.value)}
                className="bg-card"
              />
            </Field>
            <Field label="Διεύθυνση" htmlFor="iAddress" className="sm:col-span-2">
              <Input
                id="iAddress"
                value={installer.address}
                onChange={(e) => setField("address", e.target.value)}
                className="bg-card"
              />
            </Field>
            <Field label="Τηλέφωνο" htmlFor="iPhone">
              <Input
                id="iPhone"
                value={installer.phone}
                onChange={(e) => setField("phone", e.target.value)}
                className="bg-card font-mono text-[13px]"
              />
            </Field>

            <Field
              label="Ψηφιακή σφραγίδα (PNG / JPG)"
              htmlFor="iStampImage"
              className="sm:col-span-2"
            >
              <div className="flex flex-wrap items-center gap-3 rounded-md border border-input bg-background p-3">
                <input
                  ref={stampFileRef}
                  id="iStampImage"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(event) => {
                    void setImage(
                      "stampImage",
                      event.currentTarget.files?.[0],
                      "Η σφραγίδα αποθηκεύτηκε.",
                    );
                    event.currentTarget.value = "";
                  }}
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => stampFileRef.current?.click()}
                >
                  <ImagePlus className="h-4 w-4" />
                  Ανέβασμα σφραγίδας
                </Button>
                {installer.stampImage ? (
                  <>
                    <img
                      src={installer.stampImage}
                      alt="Προεπισκόπηση ψηφιακής σφραγίδας"
                      className="h-24 max-w-full object-contain mix-blend-multiply"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => onChange({ ...installer, stampImage: "" })}
                    >
                      <Trash2 className="h-4 w-4" />
                      Αφαίρεση
                    </Button>
                  </>
                ) : (
                  <span className="text-xs text-muted-foreground">
                    Δεν έχει προστεθεί σφραγίδα.
                  </span>
                )}
              </div>
            </Field>

            <Field
              label="Ψηφιακή υπογραφή (PNG / JPG)"
              htmlFor="iSignatureImage"
              className="sm:col-span-2"
            >
              <div className="flex flex-wrap items-center gap-3 rounded-md border border-input bg-background p-3">
                <input
                  ref={signatureFileRef}
                  id="iSignatureImage"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(event) => {
                    void setImage(
                      "signatureImage",
                      event.currentTarget.files?.[0],
                      "Η ψηφιακή υπογραφή αποθηκεύτηκε.",
                    );
                    event.currentTarget.value = "";
                  }}
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => signatureFileRef.current?.click()}
                >
                  <ImagePlus className="h-4 w-4" />
                  Ανέβασμα υπογραφής
                </Button>
                {installer.signatureImage ? (
                  <>
                    <img
                      src={installer.signatureImage}
                      alt="Προεπισκόπηση ψηφιακής υπογραφής"
                      className="h-24 max-w-full object-contain mix-blend-multiply"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => onChange({ ...installer, signatureImage: "" })}
                    >
                      <Trash2 className="h-4 w-4" />
                      Αφαίρεση
                    </Button>
                  </>
                ) : (
                  <span className="text-xs text-muted-foreground">
                    Δεν έχει προστεθεί υπογραφή.
                  </span>
                )}
              </div>
            </Field>
          </div>
        </section>

        <section className="rounded-lg border border-border bg-card p-5 shadow-xs">
          <h3 className="mb-4 text-sm font-semibold tracking-tight">Όργανα Μετρήσεων</h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Field label="Όνομα οργάνου" htmlFor="iInstName">
              <Input
                id="iInstName"
                value={installer.instrumentName}
                onChange={(e) => setField("instrumentName", e.target.value)}
                className="bg-card"
              />
            </Field>
            <Field label="Τύπος" htmlFor="iInstType">
              <Input
                id="iInstType"
                value={installer.instrumentType}
                onChange={(e) => setField("instrumentType", e.target.value)}
                className="bg-card"
              />
            </Field>
            <Field label="Σειριακός αριθμός" htmlFor="iInstSerial">
              <Input
                id="iInstSerial"
                value={installer.instrumentSerial}
                onChange={(e) => setField("instrumentSerial", e.target.value)}
                className="bg-card font-mono text-[13px]"
              />
            </Field>
          </div>
        </section>

        <DialogFooter>
          <Button onClick={() => onOpenChange(false)}>Κλείσιμο</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
