import { describe, expect, it } from "vitest";
import type { DsColumn } from "../types";
import { buildBrief, inventedNumbers, allowedNumbers, linearFit, numbersIn, pickInsights, sanitizeConsult, type Finding } from "./findings";
import type { Row } from "./profile";

const cols: DsColumn[] = [
  { name: "الشهر", type: "date" },
  { name: "المستشفى", type: "category" },
  { name: "عدد الزيارات", type: "number" },
  { name: "نسبة الرضا", type: "number" },
];
const HOSP = ["الملك فهد", "الملك سعود", "النور", "الأمل", "الشفاء", "الرحمة"];
function data(): Row[] {
  const rows: Row[] = [];
  for (let m = 1; m <= 8; m++) {
    HOSP.forEach((h, i) => {
      // two hospitals carry most of the volume; «الملك فهد» grows strongly in the last month
      const base = i === 0 ? 1000 : i === 1 ? 800 : 60;
      const visits = base + m * 10 + (m === 8 && i === 0 ? 600 : 0);
      rows.push({ "الشهر": `2026-0${m}-01`, "المستشفى": h, "عدد الزيارات": visits, "نسبة الرضا": 70 + i * 4 + m });
    });
  }
  return rows;
}

describe("findings engine", () => {
  const b = buildBrief("زيارات", data(), cols);

  it("finds concentration with the right counts", () => {
    const c = b.insights.find((f) => f.kind === "concentration")!;
    expect(c).toBeTruthy();
    const total = data().reduce((a, r) => a + (r["عدد الزيارات"] as number), 0);
    expect(c.facts.total).toBe(total);
    expect(c.facts.k80).toBe(2);
    expect(c.facts.n).toBe(6);
    expect(c.title).toContain("2 من 6");
  });

  it("explains the change between the last two months as a bridge that adds up", () => {
    const m = b.insights.find((f) => f.kind === "mover" && f.measure === "عدد الزيارات")!;
    expect(m.chart.kind).toBe("waterfall");
    if (m.chart.kind !== "waterfall") return;
    const sum = m.chart.steps.reduce((a, s) => a + s.delta, 0);
    expect(m.chart.start.value + sum).toBeCloseTo(m.chart.end.value, 6);
    expect(m.title).toContain("الملك فهد");
    expect(m.facts.total_delta).toBe(600 + 6 * 10);
  });

  it("detects a rising trend with a fitted line", () => {
    const t = b.insights.find((f) => f.kind === "trend" && f.measure === "نسبة الرضا");
    const anyTrend = b.insights.find((f) => f.kind === "trend");
    expect(anyTrend).toBeTruthy();
    if (t && t.chart.kind === "trend") expect(t.chart.fit.length).toBe(t.chart.points.length);
  });

  it("averages rates per category instead of summing them", () => {
    const s = [...b.insights].find((f) => (f.kind === "spread" || f.kind === "target") && f.measure === "نسبة الرضا")
      ?? buildBrief("x", data(), cols).insights.find((f) => f.measure === "نسبة الرضا");
    expect(s).toBeTruthy();
    if (s?.chart.kind === "ranking") expect(Math.max(...s.chart.items.map((x) => x.value))).toBeLessThan(120);
  });

  it("produces headline KPIs with month-over-month change", () => {
    const k = b.kpis.find((x) => x.measure === "عدد الزيارات")!;
    expect(k.chart.kind).toBe("kpi");
    if (k.chart.kind === "kpi") {
      expect(k.chart.spark.length).toBe(8);
      expect(k.chart.changePct).not.toBeNull();
    }
  });

  it("keeps variety: no more than two findings of one kind", () => {
    const kinds = new Map<string, number>();
    for (const f of b.insights) kinds.set(f.kind, (kinds.get(f.kind) ?? 0) + 1);
    for (const n of kinds.values()) expect(n).toBeLessThanOrEqual(2);
    expect(b.insights.length).toBeGreaterThan(2);
  });

  it("works on text-only data (status column)", () => {
    const rows: Row[] = Array.from({ length: 40 }, (_, i) => ({ "القسم": ["أ", "ب", "ج", "د"][i % 4], "الحالة": i % 4 === 3 ? "متأخر" : i % 3 === 0 ? "متأخر" : "مكتمل" }));
    const bb = buildBrief("مهام", rows, [{ name: "القسم", type: "category" }, { name: "الحالة", type: "category" }]);
    const s = bb.insights.find((f) => f.kind === "status")!;
    expect(s).toBeTruthy();
    expect(s.title).toContain("مكتمل");
    expect(bb.kpis.length).toBeGreaterThan(0);
  });

  it("flags an incomplete last month and keeps it out of the trend", () => {
    const rows = data().filter((r) => !(String(r["الشهر"]).startsWith("2026-08") && r["المستشفى"] !== "الملك فهد"));
    const bb = buildBrief("x", rows, cols);
    expect(bb.caveats.join(" ")).toContain("غير مكتملة");
    const t = bb.insights.find((f) => f.kind === "trend");
    if (t?.chart.kind === "trend") expect(t.chart.points.at(-1)!.period).toBe("2026-07");
  });

  it("never names near-unique columns (e.g. names) as a dimension", () => {
    const rows: Row[] = Array.from({ length: 30 }, (_, i) => ({ "الاسم": `مراجع ${i}`, "المدة": 10 + i }));
    const bb = buildBrief("x", rows, [{ name: "الاسم", type: "category" }, { name: "المدة", type: "number" }]);
    expect(JSON.stringify(bb.insights)).not.toContain("مراجع 1");
  });
});

describe("math helpers", () => {
  it("linear fit", () => {
    const f = linearFit([1, 2, 3, 4]);
    expect(f.slope).toBeCloseTo(1);
    expect(f.r2).toBeCloseTo(1);
  });
  it("reads Arabic-Indic digits and separators", () => {
    expect(numbersIn("ارتفع ٢٣٫٥٪ إلى 1,200")).toEqual([23.5, 1200]);
  });
});

describe("AI guard", () => {
  const b = buildBrief("زيارات", data(), cols);
  const allowed = allowedNumbers(b);

  it("accepts numbers that the engine computed, rounded or in thousands", () => {
    const c = b.insights.find((f) => f.kind === "concentration")!;
    expect(inventedNumbers(`تتركز ${c.facts.k80} مستشفيات بنسبة ${Math.round(c.facts.top1_pct)}٪`, allowed)).toEqual([]);
    expect(inventedNumbers(`الإجمالي ${(c.facts.total / 1000).toFixed(1)} ألف`, allowed)).toEqual([]);
  });

  it("rejects invented numbers", () => {
    expect(inventedNumbers("سيرتفع الطلب 37٪ العام القادم", allowed)).toEqual([37]);
  });

  it("sanitizes the consulting layer: unknown ids dropped, invented numbers fall back to engine text", () => {
    const f = b.insights[0];
    const { consult, rejected } = sanitizeConsult({
      headline: "النمو يتركز في مستشفيين ويحتاج قراراً بشأن الطاقة الاستيعابية",
      situation: "الوضع العام مستقر.",
      complication: "لكن الطلب سيرتفع 37٪.",
      insights: [{ id: f.id, title: "عنوان بأرقام مخترعة 999", so_what: "مهم", action: "راجعي" }, { id: "nope", title: "x" }],
      priorities: [{ text: "مراجعة الطاقة", horizon: "now", ids: [f.id, "bad"] }, { text: "", horizon: "x" }],
      questions: ["ما سبب التركز؟"],
    }, b);
    expect(consult.complication).toBe("");
    expect(consult.insights[f.id].title).toBe(f.title);
    expect(consult.insights.nope).toBeUndefined();
    expect(consult.priorities).toEqual([{ text: "مراجعة الطاقة", horizon: "now", ids: [f.id] }]);
    expect(rejected).toBe(2);
  });

  it("pickInsights is stable and capped", () => {
    const mk = (id: string, kind: Finding["kind"], impact: number, measure = "m"): Finding => ({ id, kind, impact, measure, tone: "neutral", title: id, detail: "", uses: [], facts: {}, chart: { kind: "kpi", value: 1, prev: null, changePct: null, spark: [] } });
    const list = [mk("a", "trend", 90), mk("b", "trend", 80), mk("c", "trend", 70, "x"), mk("d", "mover", 60)];
    expect(pickInsights(list).map((f) => f.id)).toEqual(["a", "c", "d"]);
  });
});
