import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  FLOORPLAN_LOAD_KEYS,
  floorplanToKatagrafi,
  parseFloorplanScanResult,
  scanFloorplan,
  scanFloorplanWithGemini,
} from "./scan-floorplan";
import { saveGeminiKey } from "./storage";

function mockStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
  };
}

beforeEach(() => {
  vi.stubGlobal("window", { localStorage: mockStorage() });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("parseFloorplanScanResult", () => {
  it("parses room-by-room IEC 60617 / ΥΔΕ counts and computes deterministic totals", () => {
    const parsed = parseFloorplanScanResult({
      rooms: [
        {
          name: "Σαλόνι",
          counts: {
            lights: 2,
            switches: 1,
            switches_2way: 2,
            switches_double: 1,
            pushbuttons: 0,
            sockets: 6,
            sockets_waterproof: 0,
            sockets_heavy: 0,
            sockets_3phase: 0,
            cooker: 0,
            heater: 0,
            ac: 1,
            washer: 0,
          },
        },
        {
          name: "Κουζίνα",
          counts: {
            lights: 1,
            switches: 1,
            switches_2way: 0,
            switches_double: 0,
            pushbuttons: 0,
            sockets: 4,
            sockets_waterproof: 0,
            sockets_heavy: 1,
            sockets_3phase: 1,
            cooker: 1,
            heater: 0,
            ac: 0,
            washer: 1,
          },
        },
        {
          name: "Μπαλκόνι",
          counts: {
            lights: 1,
            switches: 1,
            sockets_waterproof: 2,
          },
        },
      ],
      notes: "Καθαρή κάτοψη ΕΗΕ",
    });

    expect(parsed).not.toBeNull();
    expect(parsed?.rooms).toHaveLength(3);
    expect(parsed?.rooms[2]?.counts).toEqual({
      lights: 1,
      switches: 1,
      switches_2way: 0,
      switches_double: 0,
      pushbuttons: 0,
      sockets: 0,
      sockets_waterproof: 2,
      sockets_heavy: 0,
      sockets_3phase: 0,
      cooker: 0,
      heater: 0,
      ac: 0,
      washer: 0,
    });
    expect(parsed?.totals).toEqual({
      lights: 4,
      switches: 3,
      switches_2way: 2,
      switches_double: 1,
      pushbuttons: 0,
      sockets: 10,
      sockets_waterproof: 2,
      sockets_heavy: 1,
      sockets_3phase: 1,
      cooker: 1,
      heater: 0,
      ac: 1,
      washer: 1,
    });
    expect(parsed?.notes).toBe("Καθαρή κάτοψη ΕΗΕ");
  });

  it("sanitizes untrusted numbers, strings, and missing room names", () => {
    const parsed = parseFloorplanScanResult({
      rooms: [
        {
          name: "  ",
          counts: {
            lights: "3",
            switches: -2,
            sockets: 4.6,
            ac: null,
          },
        },
      ],
      notes: 123,
    });

    expect(parsed?.rooms[0]).toEqual({
      name: "Χώρος 1",
      counts: expect.objectContaining({
        lights: 3,
        switches: 0,
        sockets: 5,
        ac: 0,
      }),
    });
    expect(parsed?.notes).toBe("");
    for (const key of FLOORPLAN_LOAD_KEYS) {
      expect(typeof parsed?.totals[key]).toBe("number");
    }
  });

  it("rejects non-object answers or missing rooms array", () => {
    expect(parseFloorplanScanResult("invalid")).toBeNull();
    expect(parseFloorplanScanResult({})).toBeNull();
    expect(parseFloorplanScanResult({ rooms: "none" })).toBeNull();
  });
});

describe("floorplanToKatagrafi", () => {
  it("maps floorplan room counts into KatagrafiData rows", () => {
    const scan = parseFloorplanScanResult({
      rooms: [
        {
          name: "Λουτρό",
          counts: {
            lights: 1,
            switches: 1,
            sockets: 1,
            sockets_waterproof: 1,
            sockets_heavy: 1,
            sockets_3phase: 1,
            heater: 1,
            washer: 1,
          },
        },
      ],
      notes: "",
    })!;

    const katagrafi = floorplanToKatagrafi(scan);
    expect(katagrafi.rooms).toEqual([{ id: "kr1", name: "Λουτρό" }]);
    const byKey = Object.fromEntries(katagrafi.rows.map((r) => [r.key, r.counts["kr1"]]));
    expect(byKey).toMatchObject({
      lights: 1,
      switches: 1,
      sockets: 2,
      sockets_heavy: 2,
      heater: 1,
      washer: 1,
    });
  });
});

describe("scanFloorplan", () => {
  it("fails clearly when no Gemini API key is stored", async () => {
    const file = new File(["%PDF-1.4"], "katopsi.pdf", { type: "application/pdf" });
    const res = await scanFloorplan(file);

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error).toContain("Gemini API key");
    }
  });

  it("uses the stored Gemini API key and analyzes a PNG File", async () => {
    saveGeminiKey("stored-user-key");
    const geminiPayload = {
      rooms: [
        {
          name: "Υ/Δ 1",
          counts: {
            lights: 1,
            switches: 0,
            switches_2way: 2,
            switches_double: 0,
            pushbuttons: 0,
            sockets: 4,
            sockets_waterproof: 0,
            sockets_heavy: 0,
            sockets_3phase: 0,
            cooker: 0,
            heater: 0,
            ac: 1,
            washer: 0,
          },
        },
      ],
      notes: "",
    };
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: JSON.stringify(geminiPayload) }] } }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const pngFile = new File([new Uint8Array([137, 80, 78, 71])], "floorplan.png", {
      type: "image/png",
    });
    const res = await scanFloorplan(pngFile);

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.result.rooms[0]?.name).toBe("Υ/Δ 1");
      expect(res.result.totals.switches_2way).toBe(2);
      expect(res.result.totals.ac).toBe(1);
    }

    const [url, options] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent",
    );
    expect(options?.headers).toMatchObject({ "x-goog-api-key": "stored-user-key" });
    const requestBody = JSON.parse(String(options?.body)) as {
      contents: { parts: { inlineData?: { mimeType: string; data: string }; text?: string }[] }[];
      generationConfig: { responseMimeType: string; responseSchema: unknown };
    };
    expect(requestBody.contents[0]?.parts[0]?.inlineData?.mimeType).toBe("image/png");
    expect(requestBody.contents[0]?.parts[1]?.text).toContain("IEC 60617");
    expect(requestBody.generationConfig.responseMimeType).toBe("application/json");
  });

  it("supports PDF and JPG files, including extension fallback and data-URL base64", async () => {
    saveGeminiKey("stored-user-key");
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(
      async () =>
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        rooms: [{ name: "Χωλ", counts: { lights: 1, pushbuttons: 2 } }],
                        notes: "",
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const pdfWithoutMime = new File(["%PDF-1.7"], "ehe-plan.PDF", { type: "" });
    const pdfRes = await scanFloorplan(pdfWithoutMime);
    expect(pdfRes.ok).toBe(true);

    const jpgRes = await scanFloorplan({
      mimeType: "image/jpg",
      base64: "data:image/jpeg;base64,/9j/4AAQSkZJRg==",
    });
    expect(jpgRes.ok).toBe(true);

    const firstBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)) as {
      contents: { parts: { inlineData: { mimeType: string } }[] }[];
    };
    const secondBody = JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body)) as {
      contents: { parts: { inlineData: { mimeType: string; data: string } }[] }[];
    };
    expect(firstBody.contents[0]?.parts[0]?.inlineData.mimeType).toBe("application/pdf");
    expect(secondBody.contents[0]?.parts[0]?.inlineData).toEqual({
      mimeType: "image/jpeg",
      data: "/9j/4AAQSkZJRg==",
    });
  });

  it("rejects unsupported file types before calling Gemini", async () => {
    saveGeminiKey("stored-user-key");
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetchMock);

    const txtFile = new File(["hello"], "notes.txt", { type: "text/plain" });
    const res = await scanFloorplan(txtFile);

    expect(res.ok).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("retries with fallback model on 404 via scanFloorplanWithGemini", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { message: "Not found" } }), { status: 404 }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        rooms: [{ name: "WC", counts: { lights: 1, switches: 1 } }],
                        notes: "",
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
    vi.stubGlobal("fetch", fetchMock);

    const res = await scanFloorplanWithGemini("explicit-key", "image/jpeg", "/9j/4AAQ");

    expect(res.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent",
    );
  });
});
