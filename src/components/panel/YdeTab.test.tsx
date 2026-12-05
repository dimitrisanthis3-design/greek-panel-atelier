import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { defaultConfig } from "@/lib/panel";
import { emptyInstaller } from "@/lib/yde";
import { YdeTab } from "./YdeTab";

afterEach(cleanup);

describe("Customer declaration email", () => {
  it("fills the installer, supply number and project date without sending email", () => {
    const cfg = defaultConfig();
    cfg.yde.supplyNo = "123456789";
    cfg.date = "04/12/2026";
    const installer = { ...emptyInstaller(), name: "Δημήτρης Άνθης" };
    const { getByRole } = render(
      <YdeTab cfg={cfg} installer={installer} view="folder" onChange={() => {}} />,
    );
    const href = getByRole("link", { name: /Αποστολή Email στον Πελάτη/ }).getAttribute("href");
    expect(href?.startsWith("mailto:")).toBe(true);
    const parameters = new URLSearchParams(href?.split("?")[1] ?? "");
    expect(parameters.get("body")).toContain("Δημήτρης Άνθης");
    expect(parameters.get("body")).toContain("123456789");
    expect(parameters.get("body")).toContain("04/12/2026");
    expect(parameters.get("subject")).toContain("123456789");
  });
});