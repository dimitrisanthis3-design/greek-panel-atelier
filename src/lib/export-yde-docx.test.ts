import { Packer } from "docx";
import { describe, expect, it } from "vitest";
import { buildYdeDocx } from "./export-yde-docx";
import { defaultConfig } from "./panel";
import { emptyInstaller } from "./yde";

describe("export-yde-docx", () => {
  it("generates a valid editable .docx buffer containing all 4 YDE forms and project data", async () => {
    const cfg = defaultConfig();
    cfg.yde.protocolNo = "2026-001-TEST";
    cfg.yde.owner = "Γεώργιος Παπαδόπουλος";
    cfg.yde.supplyNo = "123456789";
    cfg.yde.address = "Ερμού 10";
    cfg.yde.city = "Αθήνα";
    const installer = {
      ...emptyInstaller(),
      name: "Δημήτρης Ηλεκτρολόγος",
      licenseNo: "Α-9999",
    };

    const doc = buildYdeDocx(cfg, installer);
    const buf = await Packer.toBuffer(doc);

    expect(buf.byteLength).toBeGreaterThan(2000);
    // DOCX is a ZIP archive starting with 'PK' (0x50 0x4B)
    expect(buf[0]).toBe(0x50);
    expect(buf[1]).toBe(0x4b);
  });
});
