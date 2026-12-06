import { describe, expect, it } from "vitest";
import { detectTables, mergeTables, splitSheet, type Sheet } from "./ingest";

const N = null;

describe("splitSheet / detectTables", () => {
  it("finds one table under a title and skips the blank spacer", () => {
    const s: Sheet = { name: "ورقة1", rows: [["تقرير الزيارات"], [N], ["القسم", "الزيارات"], ["الطوارئ", 10], ["العيادات", 20]] };
    const t = detectTables([s]);
    expect(t).toHaveLength(1);
    expect(t[0].name).toBe("تقرير الزيارات");
    expect(t[0].rows).toHaveLength(2);
    expect(t[0].types["الزيارات"]).toBe("number");
  });

  it("splits two tables stacked vertically with their own headers", () => {
    const s: Sheet = { name: "S", rows: [
      ["القسم", "الإيراد"], ["أ", 1], ["ب", 2], [N, N],
      ["الشهر", "التكلفة"], ["2026-01", 5], ["2026-02", 6],
    ] };
    const t = detectTables([s]);
    expect(t.map((x) => x.columns)).toEqual([["القسم", "الإيراد"], ["الشهر", "التكلفة"]]);
    expect(t[1].range).toBe("A5:B7");
  });

  it("uses a title line directly above the header", () => {
    const s: Sheet = { name: "S", rows: [["القسم", "العدد"], ["أ", 1], [N, N], ["المصروفات التشغيلية"], ["البند", "المبلغ"], ["الرواتب", 300]] };
    const t = detectTables([s]);
    expect(t.map((x) => x.name)).toEqual(["S — جدول 1", "المصروفات التشغيلية"]);
  });

  it("keeps a table together when a blank row sits inside the data", () => {
    const s: Sheet = { name: "S", rows: [["القسم", "العدد"], ["أ", 1], [N, N], ["ب", 2]] };
    const t = detectTables([s]);
    expect(t).toHaveLength(1);
    expect(t[0].rows).toHaveLength(2);
  });

  it("splits side-by-side tables separated by an empty column", () => {
    const s: Sheet = { name: "S", rows: [
      ["القسم", "العدد", N, "المدينة", "المبلغ"],
      ["أ", 1, N, "الرياض", 100],
      ["ب", 2, N, "جدة", 200],
    ] };
    const b = splitSheet(s);
    expect(b).toHaveLength(2);
    const t = detectTables([s]);
    expect(t[1].columns).toEqual(["المدينة", "المبلغ"]);
  });

  it("reads every sheet and flags empty number columns", () => {
    const a: Sheet = { name: "الإيرادات", rows: [["البند", "2026"], ["مبيعات", 50]] };
    const b: Sheet = { name: "قالب", rows: [["kpi_code", "value"], ["A", N], ["B", N]] };
    const t = detectTables([a, b]);
    expect(t.map((x) => x.sheet)).toEqual(["الإيرادات", "قالب"]);
    expect(t[1].numericFilled).toBe(0);
    expect(t[1].emptyColumns).toEqual(["value"]);
  });

  it("drops total rows and merges sheets with the same columns", () => {
    const jan: Sheet = { name: "يناير", rows: [["القسم", "العدد"], ["أ", 1], ["الإجمالي", 1]] };
    const feb: Sheet = { name: "فبراير", rows: [["القسم", "العدد"], ["أ", 3]] };
    const t = detectTables([jan, feb]);
    expect(t[0].droppedTotals).toBe(1);
    expect(t[0].signature).toBe(t[1].signature);
    const m = mergeTables(t);
    expect(m.headers).toEqual(["المصدر", "القسم", "العدد"]);
    expect(m.rows).toEqual([["يناير", "أ", 1], ["فبراير", "أ", 3]]);
  });
});
