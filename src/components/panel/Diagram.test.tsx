import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Diagram } from "./Diagram";
import { defaultConfig } from "@/lib/panel";

describe("Diagram multi-page pagination", () => {
  it("renders a single sheet when circuits <= 14", () => {
    const cfg = defaultConfig();
    const { container } = render(<Diagram cfg={cfg} scale="fit" />);
    expect(container.querySelectorAll(".diagram-page")).toHaveLength(1);
    expect(container.querySelectorAll("svg[data-diagram-page='circuits']")).toHaveLength(1);
    expect(container.querySelectorAll("svg[data-diagram-page='legend']")).toHaveLength(0);
  });

  it("splits >14 circuits across A4 sheets with repeating supply, busbar, title block, and trailing legend sheet", () => {
    const cfg = defaultConfig();
    cfg.circuits = Array.from({ length: 16 }, (_, i) => ({
      id: `c${i + 1}`,
      poles: "1P" as const,
      amps: 16,
      curve: "C" as const,
      description: `Γραμμή ${i + 1}`,
      cable: "3x2.5",
      phase: "L" as const,
    }));

    const { container } = render(<Diagram cfg={cfg} scale="fit" />);
    const pages = container.querySelectorAll(".diagram-page");
    const circuitSvgs = container.querySelectorAll("svg[data-diagram-page='circuits']");
    const legendSvgs = container.querySelectorAll("svg[data-diagram-page='legend']");

    expect(pages).toHaveLength(3);
    expect(circuitSvgs).toHaveLength(2);
    expect(legendSvgs).toHaveLength(1);

    // Repeating supply, busbar, and title block on every circuit page
    for (const svg of circuitSvgs) {
      expect(svg.textContent).toContain("ΠΑΡΟΧΗ ΔΕΗ");
      expect(svg.textContent).toContain("ΖΥΓΟΣ");
      expect(svg.textContent).toContain("ΕΡΓΟ");
    }
    expect(circuitSvgs[0]?.textContent).toContain("Γ1");
    expect(circuitSvgs[0]?.textContent).toContain("Γ10");
    expect(circuitSvgs[1]?.textContent).toContain("Γ11");
    expect(circuitSvgs[1]?.textContent).toContain("Γ16");
    expect(legendSvgs[0]?.textContent).toContain("ΥΠΟΜΝΗΜΑ ΣΥΜΒΟΛΩΝ");
    expect(legendSvgs[0]?.textContent).toContain("Φύλλο 3/3");
  });

  it("renders summary load table on a separate 2nd A4 page when includeLoadTable is enabled", () => {
    const cfg = defaultConfig();
    const { container } = render(<Diagram cfg={cfg} scale="fit" includeLoadTable />);
    const pages = container.querySelectorAll(".diagram-page");
    const loadTableSvg = container.querySelector("svg[data-diagram-page='load-table']");

    expect(pages).toHaveLength(2);
    expect(loadTableSvg).not.toBeNull();
    expect((pages[1] as HTMLElement).style.pageBreakBefore).toBe("always");
    const descHeaders = Array.from(loadTableSvg?.querySelectorAll("text") ?? []).filter(
      (el) => el.textContent === "Περιγραφή",
    );
    expect(descHeaders).toHaveLength(1);
  });
});
