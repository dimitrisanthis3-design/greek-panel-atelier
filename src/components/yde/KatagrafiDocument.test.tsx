import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { KatagrafiDocument } from "./KatagrafiDocument";
import { defaultConfig } from "@/lib/panel";
import { emptyInstaller } from "@/lib/yde";

describe("KatagrafiDocument", () => {
  it("renders official FEK B 4654/2021 top header with owner/consumer and network type checkboxes", () => {
    const cfg = defaultConfig();
    cfg.yde.ownerRole = "owner";
    cfg.yde.network = "TT";

    const { container } = render(
      <KatagrafiDocument cfg={cfg} installer={emptyInstaller()} readOnly />,
    );

    expect(screen.getByText("Καταγραφή Στοιχείων Εσωτερικής Ηλεκτρικής Εγκατάστασης (ΕΗΕ)")).toBeTruthy();
    expect(screen.getByText("Ιδιοκτήτης")).toBeTruthy();
    expect(screen.getByText("Καταναλωτής")).toBeTruthy();
    expect(screen.getByText("Τύπος σύνδεσης με το δίκτυο:")).toBeTruthy();
    expect(screen.getAllByText("TT").length).toBeGreaterThan(0);
    expect(screen.getAllByText("TN-S").length).toBeGreaterThan(0);
    expect(screen.getAllByText("TN-C-S").length).toBeGreaterThan(0);

    // Verify print constraints on section
    const section = container.querySelector("section");
    expect(section?.className).toContain("protocol-page");
    expect(section?.className).toContain("print:max-h-[277mm]");
    expect(section?.className).toContain("print:overflow-hidden");
    expect(section?.className).toContain("print:break-inside-avoid");
  });

  it("renders default 9 room columns and supports +/- column buttons with editable titles", () => {
    const cfg = defaultConfig();
    cfg.plan.rooms = [];
    cfg.yde.rooms = [];
    const onChangeData = vi.fn();

    render(<KatagrafiDocument cfg={cfg} installer={emptyInstaller()} onChangeData={onChangeData} />);

    expect(screen.getByDisplayValue("Σαλόνι")).toBeTruthy();
    expect(screen.getByDisplayValue("Κουζίνα")).toBeTruthy();
    expect(screen.getByDisplayValue("Υ/Δ 1")).toBeTruthy();
    expect(screen.getByDisplayValue("Υ/Δ 2")).toBeTruthy();
    expect(screen.getByDisplayValue("Λουτρό")).toBeTruthy();
    expect(screen.getByDisplayValue("WC")).toBeTruthy();
    expect(screen.getByDisplayValue("Χωλ")).toBeTruthy();
    expect(screen.getByDisplayValue("Μπαλκόνι")).toBeTruthy();
    expect(screen.getByDisplayValue("Λοιποί")).toBeTruthy();

    const addBtn = screen.getByText("+ Στήλη");
    const removeBtn = screen.getByText("− Στήλη");
    expect(addBtn).toBeTruthy();
    expect(removeBtn).toBeTruthy();

    fireEvent.click(addBtn);
    expect(screen.getByText(/Στήλες χώρων \(10\):/)).toBeTruthy();

    fireEvent.click(removeBtn);
    expect(screen.getByText(/Στήλες χώρων \(9\):/)).toBeTruthy();

    // Test editing room title
    const salonInput = screen.getByDisplayValue("Σαλόνι");
    fireEvent.change(salonInput, { target: { value: "Σαλόνι Κεντρικό" } });
    expect(onChangeData).toHaveBeenCalled();
  });

  it("includes required rows and shades switch rows factor and kW cells in light gray", () => {
    const cfg = defaultConfig();
    const { container } = render(
      <KatagrafiDocument cfg={cfg} installer={emptyInstaller()} readOnly />,
    );

    // Check required rows exist
    expect(screen.getByText("Ρευματοδότες στεγανοί (0,2 kW)")).toBeTruthy();
    expect(screen.getByText("Ρευματοδότες τριφασικοί")).toBeTruthy();
    expect(screen.getByText("Πλυντήριο πιάτων (2,2 kW)")).toBeTruthy();
    expect(screen.getByText("Λοιπές σταθερές συσκευές")).toBeTruthy();

    // Check switch rows labels
    expect(screen.getByText("Απλοί διακόπτες")).toBeTruthy();
    expect(screen.getByText("Αλέ-ρετούρ")).toBeTruthy();
    expect(screen.getByText("Κομμιτατέρ")).toBeTruthy();
    expect(screen.getByText("Μπουτόν")).toBeTruthy();

    // Verify light gray (#e5e7eb) shaded cells exist
    const shadedCells = Array.from(container.querySelectorAll("td")).filter((td) => {
      const bg = td.style.backgroundColor;
      return bg === "rgb(229, 231, 235)" || bg === "#e5e7eb";
    });
    // 4 switch rows × 3 columns (Factor, Lighting/Appliance kW, Machinery kW) = 12 shaded cells
    expect(shadedCells.length).toBe(12);
  });

  it("displays uploaded digital stamp and signature in the stamp box", () => {
    const cfg = defaultConfig();
    const mockStamp = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
    const mockSignature = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

    const installer = {
      ...emptyInstaller(),
      stampImage: mockStamp,
      signatureImage: mockSignature,
    };

    render(<KatagrafiDocument cfg={cfg} installer={installer} readOnly />);

    expect(screen.getByText("(Σφραγίδα - Υπογραφή εγκαταστάτη)")).toBeTruthy();
    const stampImg = screen.getByAltText("Ψηφιακή σφραγίδα εγκαταστάτη") as HTMLImageElement;
    const signatureImg = screen.getByAltText("Ψηφιακή υπογραφή εγκαταστάτη") as HTMLImageElement;

    expect(stampImg).toBeTruthy();
    expect(stampImg.src).toContain(mockStamp);
    expect(signatureImg).toBeTruthy();
    expect(signatureImg.src).toContain(mockSignature);
  });
});
