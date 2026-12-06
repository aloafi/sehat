import { describe, expect, it } from "vitest";
import { applyOps, parseDate, parseNumber, suggest } from "./clean";

describe("excel clean-up", () => {
  it("reads numbers written as text", () => {
    expect(parseNumber("1,250.5")).toBe(1250.5);
    expect(parseNumber("١٢٥٠")).toBe(1250);
    expect(parseNumber("85%")).toBe(85);
    expect(parseNumber("SAR 1,200")).toBe(1200);
    expect(parseNumber("(300)")).toBe(-300);
    expect(parseNumber("1 200 ر.س")).toBe(1200);
    expect(parseNumber("قسم")).toBeNull();
  });
  it("reads dates in several forms", () => {
    expect(parseDate("15/03/2026")).toBe("2026-03-15");
    expect(parseDate("2026/3/5")).toBe("2026-03-05");
    expect(parseDate("مارس 2026")).toBe("2026-03");
    expect(parseDate(46096)).toBe("2026-03-15");
    expect(parseDate("غير")).toBeNull();
  });
  it("suggests fixes and applies them in order", () => {
    const p = { headers: ["القسم", "الإيراد", "ملاحظة", "التاريخ"], rows: [
      ["أ", "1,200 ر.س", null, "15/03/2026"], ["ب", "85%", null, "16/03/2026"], ["أ", "1,200 ر.س", null, "15/03/2026"],
    ] };
    const s = suggest(p);
    expect(s.map((x) => x.op.k).sort()).toEqual(["dedupe", "drop_col", "to_date", "to_number"]);
    const out = applyOps(p, [...s.map((x) => x.op), { k: "rename", col: "الإيراد", to: "الإيراد (ريال)" }, { k: "fill", col: "القسم", value: "غير محدد" }]);
    expect(out.headers).toEqual(["القسم", "الإيراد (ريال)", "التاريخ"]);
    expect(out.rows).toEqual([["أ", 1200, "2026-03-15"], ["ب", 85, "2026-03-16"]]);
  });
});
