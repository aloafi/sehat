/**
 * Deterministic aggregation for AI-chosen visuals.
 * The model only picks the *shape* (columns + aggregation); every number shown is computed here.
 */
import type { Agg, DsColumn, Visual, VizSpec } from "./types";

type Row = Record<string, string | number | null>;

export const RATE_RE = /(متوسط|معدل|نسبة|نسبه|%|٪|rate|avg|average|mean|percent|ratio|score|درجة)/i;
export const defaultAgg = (col?: string): Agg => (col && RATE_RE.test(col) ? "avg" : "sum");

export function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
}

function reduce(vals: number[], agg: Agg, count: number): number | null {
  if (agg === "count") return count;
  if (!vals.length) return null;
  switch (agg) {
    case "sum": return vals.reduce((a, b) => a + b, 0);
    case "avg": return vals.reduce((a, b) => a + b, 0) / vals.length;
    case "min": return Math.min(...vals);
    case "max": return Math.max(...vals);
  }
}

export const keyOf = (v: unknown, isDate: boolean) => {
  if (v === null || v === undefined || v === "") return "—";
  const s = String(v);
  return isDate ? s.slice(0, 7) : s;
};

export function aggregateOne(rows: Row[], y: string | undefined, agg: Agg): number | null {
  const vals = y ? rows.map((r) => num(r[y])).filter((x): x is number => x !== null) : [];
  return reduce(vals, agg, rows.length);
}

/** Share of records where a text column has a given value, in percent of filled rows. */
export function shareOf(rows: Row[], column: string, value: string): { pct: number | null; hit: number; total: number } {
  let hit = 0, total = 0;
  for (const r of rows) {
    const c = r[column];
    if (c === null || c === undefined || String(c).trim() === "") continue;
    total++;
    if (String(c).trim() === value.trim()) hit++;
  }
  return { pct: total ? (hit / total) * 100 : null, hit, total };
}

export type Series = { name: string; data: (number | null)[] };
export type Grouped = { categories: string[]; series: Series[] };

export function aggregateBy(rows: Row[], v: Visual, cols: DsColumn[]): Grouped {
  const types = new Map(cols.map((c) => [c.name, c.type]));
  const agg = (v.agg ?? defaultAgg(v.y)) as Agg;
  const xDate = types.get(v.x ?? "") === "date";
  const gDate = types.get(v.group ?? "") === "date";
  const cells = new Map<string, Map<string, { vals: number[]; n: number }>>();
  const order: string[] = [];
  const gOrder: string[] = [];
  for (const r of rows) {
    const k = keyOf(r[v.x!], xDate);
    const g = v.group ? keyOf(r[v.group], gDate) : "_";
    if (!cells.has(k)) { cells.set(k, new Map()); order.push(k); }
    if (!gOrder.includes(g)) gOrder.push(g);
    const m = cells.get(k)!;
    const e = m.get(g) ?? { vals: [], n: 0 };
    e.n++;
    const y = v.y ? num(r[v.y]) : null;
    if (y !== null) e.vals.push(y);
    m.set(g, e);
  }
  let cats = [...order];
  if (xDate) cats.sort();
  const total = (k: string) => {
    const all: number[] = []; let n = 0;
    cells.get(k)!.forEach((e) => { all.push(...e.vals); n += e.n; });
    return reduce(all, agg, n) ?? 0;
  };
  if (!xDate && v.sort && v.sort !== "none") {
    cats.sort((a, b) => (v.sort === "desc" ? total(b) - total(a) : total(a) - total(b)));
  }
  const limit = v.limit ?? (xDate ? 36 : 20);
  if (cats.length > limit) cats = xDate ? cats.slice(-limit) : cats.slice(0, limit);
  let groups = [...gOrder];
  if (gDate) groups.sort();
  if (groups.length > 12) groups = groups.slice(0, 12);
  const series = groups.map((g) => ({
    name: g === "_" ? (v.y ?? "العدد") : g,
    data: cats.map((c) => {
      const e = cells.get(c)?.get(g);
      return e ? reduce(e.vals, agg, e.n) : null;
    }),
  }));
  return { categories: cats, series };
}

export function scatterPoints(rows: Row[], x: string, y: string) {
  return rows
    .map((r) => [num(r[x]), num(r[y])])
    .filter((p): p is [number, number] => p[0] !== null && p[1] !== null)
    .slice(0, 3000);
}

/** Rule-based layout used when the AI is unavailable. */
export function fallbackViz(cols: DsColumn[], name: string): VizSpec {
  const nums = cols.filter((c) => c.type === "number");
  const date = cols.find((c) => c.type === "date");
  const cats = cols.filter((c) => c.type === "category").sort((a, b) => (a.distinct ?? 99) - (b.distinct ?? 99));
  const v: Visual[] = [];
  nums.slice(0, 3).forEach((n) => v.push({ type: "kpi", title: n.name, y: n.name, agg: defaultAgg(n.name), why: "الرقم الإجمالي في لمحة" }));
  const y = nums[0]?.name;
  const small = cats.find((c) => (c.distinct ?? 99) <= 6);
  const wide = [...cats].reverse().find((c) => (c.distinct ?? 0) > 1) ?? cats[0];
  if (date && y) v.push({ type: "line", title: `${y} عبر الزمن`, x: date.name, y, group: small && small !== wide ? small.name : undefined, agg: defaultAgg(y), why: "يُظهر الاتجاه الزمني" });
  if (wide && y) v.push({ type: "bar", title: `${y} حسب ${wide.name}`, x: wide.name, y, agg: defaultAgg(y), sort: "desc", limit: 15, why: "مقارنة الفئات مرتبة" });
  if (small && y && !RATE_RE.test(y) && v.length < 6) v.push({ type: "donut", title: `توزيع ${y} حسب ${small.name}`, x: small.name, y, agg: "sum", why: "حصة كل فئة من الإجمالي" });
  if (cats.length >= 2 && y && v.length < 6) v.push({ type: "heatmap", title: `${y}: ${cats[1].name} × ${cats[0].name}`, x: cats[1].name, group: cats[0].name, y, agg: defaultAgg(y), why: "تقاطع تصنيفين" });
  if (!cats.length && nums.length >= 2 && v.length < 6) v.push({ type: "scatter", title: `${nums[1].name} مقابل ${nums[0].name}`, x: nums[0].name, y: nums[1].name, why: "العلاقة بين رقمين" });
  if (v.length < 6) v.push({ type: "table", title: "البيانات", why: "التفاصيل الكاملة" });
  return { headline: name, visuals: v.slice(0, 7) };
}

/** Same compatibility rules the AI output is checked against on the server. */
export function visualProblem(v: Visual, cols: DsColumn[]): string | null {
  const t = new Map(cols.map((c) => [c.name, c.type]));
  const isNum = (c?: string) => !!c && t.get(c) === "number";
  const isCat = (c?: string) => !!c && t.get(c) === "category";
  const isDate = (c?: string) => !!c && t.get(c) === "date";
  const agg = v.agg ?? defaultAgg(v.y);
  const yOk = agg === "count" || isNum(v.y);
  switch (v.type) {
    case "kpi": return yOk ? null : "اختاري عموداً رقمياً للقيمة";
    case "line": return !isDate(v.x) ? "الخط الزمني يحتاج عمود تاريخ في المحور" : !yOk ? "اختاري عموداً رقمياً للقيمة" : v.group && !isCat(v.group) ? "التقسيم يجب أن يكون عمود تصنيف" : null;
    case "bar": return !(isCat(v.x) || isDate(v.x)) ? "الأعمدة تحتاج تصنيفاً أو تاريخاً في المحور" : !yOk ? "اختاري عموداً رقمياً للقيمة" : null;
    case "stacked_bar": return !(isCat(v.x) || isDate(v.x)) || !isCat(v.group) ? "الأعمدة المكدسة تحتاج محوراً وتقسيماً تصنيفياً" : !yOk ? "اختاري عموداً رقمياً للقيمة" : agg === "avg" ? "لا تُكدَّس المتوسطات؛ استخدمي المجموع" : null;
    case "donut": return !isCat(v.x) ? "الدائرة تحتاج عمود تصنيف" : agg === "avg" ? "الدائرة تعرض الحصص فلا تصلح للمتوسطات" : !yOk ? "اختاري عموداً رقمياً" : null;
    case "scatter": return isNum(v.x) && isNum(v.y) ? null : "الانتشار يحتاج عمودين رقميين";
    case "heatmap": return !(isCat(v.x) || isDate(v.x)) || !isCat(v.group) ? "الخريطة الحرارية تحتاج تصنيفين" : !yOk ? "اختاري عموداً رقمياً للقيمة" : null;
    case "table": return null;
  }
  return "نوع غير معروف";
}

export const VISUAL_TYPES: { type: Visual["type"]; label: string }[] = [
  { type: "kpi", label: "بطاقة رقم" },
  { type: "line", label: "خط زمني" },
  { type: "bar", label: "أعمدة مقارنة" },
  { type: "stacked_bar", label: "أعمدة مكدسة" },
  { type: "donut", label: "حلقة حصص" },
  { type: "heatmap", label: "خريطة حرارية" },
  { type: "scatter", label: "انتشار" },
  { type: "table", label: "جدول" },
];
