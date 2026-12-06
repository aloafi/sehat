import { describe, expect, it } from "vitest";
import { classifyName } from "./semantic";
import { numStats, profileDataset, quantile, temporal, type Row } from "./profile";
import { compatible, switchType } from "./charts";
import { analyze, compose } from "./recommend";
import { contrast, defaultZones, normalizeZones, zoneOf } from "./color";
import { applyProposal, widgetsFromSections } from "./layout";
import type { DsColumn, Widget } from "../types";

// ---- synthetic datasets (no real data) ----
const months = ["2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06"];
const depts = ["الطوارئ", "الباطنة", "الجراحة", "الأطفال"];
const A: Row[] = months.flatMap((m, i) => depts.map((d, j) => ({ "الشهر": m, "القسم": d, "عدد الزيارات": 100 + i * 10 + j * 5, "متوسط الانتظار (دقيقة)": 30 + j })));
const Acols: DsColumn[] = [
  { name: "الشهر", type: "date" }, { name: "القسم", type: "category" },
  { name: "عدد الزيارات", type: "number" }, { name: "متوسط الانتظار (دقيقة)", type: "number" },
];

describe("semantic classification", () => {
  it("recognises Arabic and English measures and dimensions", () => {
    expect(classifyName("عدد الزيارات", "number").kind).toBe("count");
    expect(classifyName("متوسط الانتظار (دقيقة)", "number")).toMatchObject({ kind: "duration", direction: "lower" });
    expect(classifyName("Patient Satisfaction Score", "number")).toMatchObject({ kind: "score", direction: "higher" });
    expect(classifyName("bed_occupancy_rate", "number").kind).toBe("rate");
    expect(classifyName("القسم", "category")).toMatchObject({ kind: "organization", role: "dimension" });
    expect(classifyName("المستهدف", "number").role).toBe("target");
  });
  it("does not assign a direction without evidence", () => {
    expect(classifyName("عمود س", "number").direction).toBe("undefined");
    expect(classifyName("عدد الزيارات", "number").direction).toBe("undefined");
  });
  it("ignores a measure word on a text column", () => {
    expect(classifyName("نسبة", "text").role).not.toBe("measure");
  });
});

describe("statistics", () => {
  it("computes quantiles like Excel PERCENTILE.INC", () => {
    expect(quantile([1, 2, 3, 4], 0.25)).toBeCloseTo(1.75);
    expect(quantile([1, 2, 3, 4, 5], 0.5)).toBe(3);
  });
  it("computes descriptive stats and IQR outliers", () => {
    const s = numStats([10, 11, 12, 12, 13, 13, 14, 15, 100]);
    expect(s.count).toBe(9);
    expect(s.max).toBe(100);
    expect(s.outliers).toBe(1);
    expect(s.sum).toBe(200);
  });
  it("finds month gaps", () => {
    const t = temporal(["2026-01", "2026-02", "2026-05"]);
    expect(t?.gaps).toEqual(["2026-03", "2026-04"]);
    expect(t?.periods).toBe(3);
  });
});

describe("profiling", () => {
  const p = profileDataset(A, Acols);
  it("assigns roles and measurement scales", () => {
    expect(p.measures).toEqual(["عدد الزيارات", "متوسط الانتظار (دقيقة)"]);
    expect(p.times).toEqual(["الشهر"]);
    expect(p.columns.find((c) => c.name === "عدد الزيارات")?.scale).toBe("ratio");
  });
  it("detects missing values and duplicates", () => {
    const rows: Row[] = [{ a: 1, b: "x" }, { a: null, b: "x" }, { a: 1, b: "x" }];
    const q = profileDataset(rows, [{ name: "a", type: "number" }, { name: "b", type: "category" }]);
    expect(q.duplicates).toBe(1);
    expect(q.columns[0].missing).toBe(1);
    expect(q.quality.issues.length).toBeGreaterThan(0);
  });
  it("detects ordinal categories", () => {
    const rows: Row[] = ["أقل من 15", "15–44", "45–64", "65 فأكثر"].map((v) => ({ g: v }));
    expect(profileDataset(rows, [{ name: "g", type: "category" }]).columns[0].scale).toBe("ordinal");
  });
});

describe("chart compatibility", () => {
  const p = profileDataset(A, Acols);
  it("rejects donut for averages and for many categories", () => {
    expect(compatible({ type: "donut", title: "", x: "القسم", y: "متوسط الانتظار (دقيقة)", agg: "avg", why: "" }, p).ok).toBe(false);
  });
  it("requires a date axis for lines", () => {
    const r = compatible({ type: "line", title: "", x: "القسم", y: "عدد الزيارات", why: "" }, p);
    expect(r.ok).toBe(false);
  });
  it("requires a known scale for gauges", () => {
    expect(compatible({ type: "gauge", title: "", y: "عدد الزيارات", why: "" }, p).ok).toBe(false);
    expect(compatible({ type: "gauge", title: "", y: "عدد الزيارات", max: 500, why: "" }, p).ok).toBe(true);
  });
  it("keeps mappings when switching type", () => {
    const v = switchType({ type: "bar", title: "t", x: "القسم", y: "عدد الزيارات", agg: "sum", why: "" }, "lollipop", p);
    expect(v).toMatchObject({ type: "lollipop", x: "القسم", y: "عدد الزيارات" });
    const l = switchType({ type: "bar", title: "t", x: "القسم", y: "عدد الزيارات", agg: "sum", why: "" }, "line", p);
    expect(l.x).toBe("الشهر");
  });
});

describe("recommendation", () => {
  const p = profileDataset(A, Acols);
  const qs = analyze(p);
  it("ranks headline and trend questions first", () => {
    expect(["headline", "target"]).toContain(qs[0].task);
    expect(qs.some((q) => q.task === "trend" && q.candidates[0].visual.type === "line")).toBe(true);
  });
  it("never sums an average", () => {
    for (const q of qs) for (const c of q.candidates) if (c.visual.y === "متوسط الانتظار (دقيقة)" && c.visual.type !== "scatter") expect(c.visual.agg).toBe("avg");
  });
  it("is deterministic", () => {
    expect(JSON.stringify(analyze(profileDataset(A, Acols)))).toBe(JSON.stringify(qs));
  });
  it("composes an executive hierarchy without duplicates", () => {
    const s = compose(qs);
    expect(s[0].title).toBe("المؤشرات الرئيسية");
    const all = s.flatMap((x) => x.visuals);
    expect(new Set(all.map((v) => JSON.stringify([v.type, v.x, v.y, v.group]))).size).toBe(all.length);
  });
});

describe("colour engine", () => {
  it("higher-is-better puts green at the top", () => {
    const z = defaultZones("higher", 0, 100, 85);
    expect(zoneOf(95, z)?.label).toBe("جيد");
    expect(zoneOf(50, z)?.label).toBe("حرج");
  });
  it("lower-is-better puts green at the bottom", () => {
    const z = defaultZones("lower", 0, 120, 30);
    expect(zoneOf(20, z)?.label).toBe("جيد");
    expect(zoneOf(100, z)?.label).toBe("حرج");
  });
  it("target-is-best is green near the target only", () => {
    const z = defaultZones("target", 0, 100, 85);
    expect(zoneOf(85, z)?.label).toBe("جيد");
    expect(zoneOf(100, z)?.label).toBe("حرج");
  });
  it("returns no semantic colours when direction is unknown", () => {
    expect(defaultZones("undefined", 0, 100)).toEqual([]);
  });
  it("normalizes dragged thresholds", () => {
    const z = normalizeZones([{ to: 120, color: "#000" }, { to: -5, color: "#111" }, { to: 50, color: "#222" }], 0, 100);
    expect(z.map((x) => x.to)).toEqual([0, 50, 100]);
  });
  it("computes WCAG contrast", () => {
    expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 0);
  });
});

describe("layout validation", () => {
  let n = 0;
  const id = () => `w${++n}`;
  const base: Widget[] = widgetsFromSections("d", [{ title: "أ", visuals: [{ type: "kpi", title: "k", y: "y", why: "" }, { type: "bar", title: "b", x: "x", y: "y", why: "" }] }], id);
  const charts = base.filter((w) => w.kind === "chart").map((w) => w.id);
  it("applies a valid reorder", () => {
    const r = applyProposal(base, { order: [...charts].reverse(), sizes: { [charts[0]]: "m" } }, id);
    expect(r.validation.ok).toBe(true);
    expect(r.layout.filter((w) => w.kind === "chart").map((w) => w.id)).toEqual([...charts].reverse());
  });
  it("rejects proposals that drop or invent widgets, but never loses a chart", () => {
    const r = applyProposal(base, { order: [charts[0], "ghost"] }, id);
    expect(r.validation.ok).toBe(false);
    expect(r.layout.filter((w) => w.kind === "chart")).toHaveLength(2);
  });
  it("rejects invalid sizes", () => {
    const r = applyProposal(base, { order: charts, sizes: { [charts[0]]: "huge" as "s" } }, id);
    expect(r.validation.ok).toBe(false);
  });
});

import { deterministicProposal } from "./layout";
describe("deterministic arrangement", () => {
  it("puts KPIs first, keeps every chart, adds sections", () => {
    let k = 0;
    const id = () => `x${++k}`;
    const l: Widget[] = [
      { id: "t", kind: "chart", dataset_id: "d", size: "s", visual: { type: "table", title: "t", why: "" } },
      { id: "b", kind: "chart", dataset_id: "d", size: "s", visual: { type: "bar", title: "b", x: "x", y: "y", why: "" } },
      { id: "k", kind: "chart", dataset_id: "d", size: "full", visual: { type: "kpi", title: "k", y: "y", why: "" } },
    ];
    const p = deterministicProposal(l);
    expect(p.order).toEqual(["k", "b", "t"]);
    const r = applyProposal(l, p, id);
    expect(r.validation.ok).toBe(true);
    expect(r.layout.filter((w) => w.kind === "chart")).toHaveLength(3);
    expect(r.layout[0]).toMatchObject({ kind: "section", title: "المؤشرات الرئيسية" });
    expect(r.layout.find((w) => w.id === "k")).toMatchObject({ size: "s" });
  });
});

describe("chart diversity and AI choice validation", () => {
  const p = profileDataset(A, Acols);
  const qs = analyze(p);
  it("does not fill the dashboard with one chart type", () => {
    const types = compose(qs).flatMap((s) => s.visuals.map((v) => v.type)).filter((t) => t !== "kpi");
    const counts = new Map<string, number>();
    types.forEach((t) => counts.set(t, (counts.get(t) ?? 0) + 1));
    expect(Math.max(...counts.values())).toBeLessThanOrEqual(2);
    expect(counts.size).toBeGreaterThanOrEqual(4);
  });
  it("accepts AI picks only among compatible options and fixes the rest", async () => {
    const { fromAi } = await import("./recommend");
    const trend = qs.find((q) => q.task === "trend")!;
    const cmp = qs.find((q) => q.task === "comparison")!;
    const r = fromAi(qs, [{ title: "اختبار", items: [{ q: trend.id, type: "area" }, { q: cmp.id, type: "gauge" }, { q: "مخترع", type: "bar" }] }]);
    expect(r.accepted).toBe(1);
    expect(r.corrected).toBe(1);
    expect(r.sections[0].visuals.map((v) => v.type)).toEqual(["area", cmp.candidates[0].visual.type]);
    expect(r.sections[0].visuals[0].rec?.source).toBe("ai");
  });
});

describe("text and status columns", () => {
  const st = ["Active", "Active", "Inactive", "Active", "Pending"];
  const R: Row[] = Array.from({ length: 40 }, (_, i) => ({ "الإدارة": ["المالية", "الموارد", "التقنية", "الخدمات"][i % 4], "Status": st[i % 5], "الشهر": `2026-0${(i % 6) + 1}` }));
  const C: DsColumn[] = [{ name: "الإدارة", type: "category" }, { name: "Status", type: "category" }, { name: "الشهر", type: "date" }];
  const p = profileDataset(R, C);
  it("recognises a status column from its values and the favourable value", () => {
    const s = p.columns.find((c) => c.name === "Status")!;
    expect(s.semantic.kind).toBe("status");
    expect(s.positive).toBe("Active");
  });
  it("builds a dashboard from text data alone, by counting records", () => {
    const vs = compose(analyze(p)).flatMap((s) => s.visuals);
    expect(vs.find((v) => v.share)?.share).toEqual({ column: "Status", value: "Active" });
    expect(vs.some((v) => v.type === "kpi" && v.agg === "count" && !v.share)).toBe(true);
    expect(vs.some((v) => ["donut", "treemap", "bar", "lollipop"].includes(v.type) && v.agg === "count")).toBe(true);
    expect(vs.some((v) => v.group === "Status")).toBe(true);
    for (const v of vs) expect(compatible(v, p).ok).toBe(true);
  });
});
