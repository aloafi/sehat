import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { scanHeader, scanTable, scanText, stripFreeText, FREE_TEXT } from "./scan";
import { forward } from "./gateway-core";

describe("privacy scan (shared by browser and server)", () => {
  it.each([
    ["1023456789", true], ["رقم الهوية 2123456789 للمراجع", true], ["١٠٢٣٤٥٦٧٨٩", true],
    ["0551234567", true], ["+966551234567", true], ["a.b@example.com", true],
    ["1234", false], ["2026-11", false], ["نسبة 85.5", false], ["12345678901", false], ["3123456789", false],
  ])("%s → %s", (text, hit) => {
    expect(scanText(text).length > 0).toBe(hit);
  });
  it("flags personal column names", () => {
    expect(scanHeader("اسم المريض")).toBeTruthy();
    expect(scanHeader("عدد الزيارات")).toBeNull();
  });
  it("scans objects and arrays", () => {
    expect(scanTable(["الشهر", "القيمة"], [{ "الشهر": "2026-01", "القيمة": 1023456789 }])).toHaveLength(1);
    expect(scanTable(["x"], [["ok"], ["0551234567"]])).toHaveLength(1);
  });
  it("removes free text before anything goes to the model", () => {
    expect(stripFreeText([{ a: "ملاحظة طويلة جداً عن حالة المراجع في يوم الزيارة الأولى", b: "مكتمل", c: 5 }])).toEqual([{ a: FREE_TEXT, b: "مكتمل", c: 5 }]);
  });
  it("server copy is identical to the browser copy (one scanner)", () => {
    const root = resolve(__dirname, "../../../..");
    for (const [web, fn] of [["apps/web/lib/privacy/scan.ts", "supabase/functions/_shared/privacy.ts"], ["apps/web/lib/privacy/gateway-core.ts", "supabase/functions/_shared/gateway-core.ts"]]) {
      const a = readFileSync(resolve(root, web), "utf8");
      const b = readFileSync(resolve(root, fn), "utf8").replace('from "./privacy.ts"', 'from "./scan"');
      expect(b).toBe(a);
    }
  });
});

describe("ai-gateway core", () => {
  const req = (text: string) => ({ system: "حلّل البيانات", messages: [{ role: "user", content: `<untrusted_data>${text}</untrusted_data>` }] });

  it("a sample with a national id is refused and nothing reaches the provider", async () => {
    const fetch = vi.fn();
    const r = await forward(req(JSON.stringify([{ "المعرف": "1023456789", "العدد": 3 }])), { fetch, apiKey: "k", model: "m" });
    expect(r.kind).toBe("blocked");
    expect(fetch).not.toHaveBeenCalled();
  });
  it("personal data hidden inside a tool result is also caught", async () => {
    const fetch = vi.fn();
    const r = await forward({ messages: [{ role: "user", content: [{ type: "text", text: "x" }, { type: "tool_result", content: "جوال 0551234567" }] }] }, { fetch, apiKey: "k", model: "m" });
    expect(r.kind).toBe("blocked");
    expect(fetch).not.toHaveBeenCalled();
  });
  it("clean requests are forwarded once with the server-side key", async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ content: [] }) });
    const r = await forward(req("إجمالي الزيارات 3120"), { fetch, apiKey: "server-key", model: "m" });
    expect(r.kind).toBe("ok");
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][1].headers["x-api-key"]).toBe("server-key");
  });
  it("without a key nothing is sent", async () => {
    const fetch = vi.fn();
    expect((await forward(req("ok"), { fetch, apiKey: null, model: "m" })).kind).toBe("not_configured");
    expect(fetch).not.toHaveBeenCalled();
  });
});
