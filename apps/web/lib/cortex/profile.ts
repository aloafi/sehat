/**
 * Deterministic dataset profiling. Pure functions: same rows in → same profile out.
 * No AI here; every number shown to a user or sent to the model comes from this module.
 */
import type { ColRole, DsColumn, Direction } from "../types";
import { classifyName, type Semantic } from "./semantic";

export type Row = Record<string, string | number | null>;
export type Scale = "nominal" | "ordinal" | "interval" | "ratio";

export type NumStats = {
  count: number; sum: number; mean: number; median: number; min: number; max: number;
  std: number; q1: number; q3: number; p10: number; p90: number; outliers: number; negatives: number; zeros: number;
};
export type TopValue = { value: string; count: number };
export type Temporal = { first: string; last: string; periods: number; gaps: string[]; grain: "day" | "month" | "year" | "mixed" };

export type ColumnProfile = {
  name: string;
  display: string;
  physical: DsColumn["type"];
  semantic: Semantic;
  role: ColRole;
  direction: Direction;
  unit?: string;
  target?: number;
  scale: Scale;
  confirmed: boolean;
  rows: number;
  missing: number;
  missingPct: number;
  distinct: number;
  stats?: NumStats;
  top?: TopValue[];
  /** For status-like columns: the value that reads as the favourable state (e.g. Active, مكتمل). */
  positive?: string;
  temporal?: Temporal;
  quality: { score: number; issues: string[] };
};

export type DatasetProfile = {
  rows: number;
  columns: ColumnProfile[];
  duplicates: number;
  quality: { score: number; issues: string[] };
  measures: string[];
  dimensions: string[];
  times: string[];
  targets: string[];
};

export function toNum(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
}

/** Linear-interpolated quantile on a sorted array (type 7, same as Excel PERCENTILE.INC). */
export function quantile(sorted: number[], q: number): number {
  if (!sorted.length) return NaN;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos), hi = Math.ceil(pos);
  return lo === hi ? sorted[lo] : sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

export function numStats(values: number[]): NumStats {
  const s = [...values].sort((a, b) => a - b);
  const n = s.length;
  const sum = s.reduce((a, b) => a + b, 0);
  const mean = n ? sum / n : NaN;
  const std = n > 1 ? Math.sqrt(s.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1)) : 0;
  const q1 = quantile(s, 0.25), q3 = quantile(s, 0.75), iqr = q3 - q1;
  const lo = q1 - 1.5 * iqr, hi = q3 + 1.5 * iqr;
  return {
    count: n, sum, mean, median: quantile(s, 0.5), min: s[0], max: s[n - 1], std, q1, q3,
    p10: quantile(s, 0.1), p90: quantile(s, 0.9),
    outliers: n >= 8 ? s.filter((x) => x < lo || x > hi).length : 0,
    negatives: s.filter((x) => x < 0).length, zeros: s.filter((x) => x === 0).length,
  };
}

function monthIndex(p: string) {
  const [y, m] = p.split("-").map(Number);
  return y * 12 + (m - 1);
}

export function temporal(values: string[]): Temporal | undefined {
  const v = values.filter(Boolean);
  if (!v.length) return undefined;
  const hasDay = v.some((x) => /^\d{4}-\d{2}-\d{2}/.test(x));
  const months = [...new Set(v.map((x) => x.slice(0, 7)).filter((x) => /^\d{4}-\d{2}$/.test(x)))].sort();
  const gaps: string[] = [];
  for (let i = 1; i < months.length; i++) {
    for (let k = monthIndex(months[i - 1]) + 1; k < monthIndex(months[i]); k++) {
      gaps.push(`${Math.floor(k / 12)}-${String((k % 12) + 1).padStart(2, "0")}`);
      if (gaps.length > 24) break;
    }
  }
  return {
    first: months[0] ?? v[0], last: months[months.length - 1] ?? v[v.length - 1],
    periods: months.length, gaps, grain: hasDay ? (months.length < v.length ? "day" : "mixed") : "month",
  };
}

/** Values that make a text column a status/state column even when its header says nothing. */
const STATUS_VALUE = /^(active|in\s*active|inactive|not active|enabled|disabled|open|closed|pending|approved|rejected|complete|completed|done|in progress|on hold|cancell?ed|delayed|on track|late|overdue|yes|no|true|false|pass|fail|failed|نشط|غير نشط|فعال|فعّال|غير فعال|مفعل|مفعّل|غير مفعل|مكتمل|غير مكتمل|منجز|غير منجز|قيد التنفيذ|قيد الإجراء|متأخر|متوقف|ملغي|ملغى|معتمد|مرفوض|بانتظار.*|مفتوح|مغلق|نعم|لا|ناجح|راسب|في الوقت|حسب الخطة|متعثر|جديد)$/i;
export const POSITIVE_VALUE = /^(active|enabled|approved|complete|completed|done|on track|yes|true|pass|نشط|فعال|فعّال|مفعل|مفعّل|مكتمل|منجز|معتمد|نعم|ناجح|في الوقت|حسب الخطة)$/i;

const ORDINAL_RE = /(\d+\s*[-–]\s*\d+|أقل من|أكثر من|فأكثر|فأقل|منخفض|متوسط|مرتفع|ضعيف|جيد|ممتاز|low|medium|high|poor|good|excellent)/i;

export function profileColumn(rows: Row[], col: DsColumn): ColumnProfile {
  const raw = rows.map((r) => r[col.name]);
  const present = raw.filter((v) => v !== null && v !== undefined && String(v).trim() !== "");
  const missing = raw.length - present.length;
  const distinct = new Set(present.map(String)).size;
  let sem = classifyName(col.name, col.type);
  const issues: string[] = [];
  let score = 100;
  const missingPct = raw.length ? missing / raw.length : 0;
  if (missingPct > 0) { issues.push(`${Math.round(missingPct * 100)}٪ قيم مفقودة`); score -= Math.min(50, Math.round(missingPct * 100)); }
  if (col.type === "empty") { issues.push("العمود فارغ بالكامل"); score = 0; }

  let stats: NumStats | undefined, top: TopValue[] | undefined, temp: Temporal | undefined;
  let scale: Scale = "nominal";
  if (col.type === "number") {
    const nums = present.map(toNum).filter((x): x is number => x !== null);
    if (nums.length < present.length) { issues.push(`${present.length - nums.length} قيمة غير رقمية في عمود رقمي`); score -= 15; }
    stats = numStats(nums);
    scale = stats.negatives > 0 ? "interval" : "ratio";
    if (stats.outliers) issues.push(`${stats.outliers} قيمة متطرفة (خارج 1.5×المدى الربيعي)`);
    if (sem.kind === "rate" && stats.max > 100 && stats.max <= 1e6) issues.push("نسبة تتجاوز 100 — تحققي من الوحدة");
    if (sem.kind === "rate" && stats.max <= 1 && stats.min >= 0) issues.push("القيم بين 0 و1 — قد تكون كسوراً لا نسباً مئوية");
  } else if (col.type === "category" || col.type === "text") {
    const freq = new Map<string, number>();
    for (const v of present) freq.set(String(v), (freq.get(String(v)) ?? 0) + 1);
    top = [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([value, count]) => ({ value, count }));
    const ordinalHits = [...freq.keys()].filter((k) => ORDINAL_RE.test(k)).length;
    scale = ordinalHits >= Math.max(2, Math.ceil(freq.size * 0.6)) ? "ordinal" : "nominal";
    const statusHits = [...freq.keys()].filter((k) => STATUS_VALUE.test(k.trim())).length;
    if (col.type === "category" && freq.size <= 8 && statusHits >= Math.max(1, Math.ceil(freq.size * 0.5)) && (sem.kind === "category" || sem.kind === "status")) {
      sem = { ...sem, kind: "status", label: "حالة", role: "dimension", confidence: "medium", matched: sem.matched ?? "القيم" };
    }
    const trimmed = new Set([...freq.keys()].map((k) => k.trim().replace(/\s+/g, " ").toLowerCase()));
    if (trimmed.size < freq.size) { issues.push("قيم متشابهة بصيغ مختلفة (مسافات أو أحرف)"); score -= 10; }
  } else if (col.type === "date") {
    temp = temporal(present.map(String));
    scale = "interval";
    if (temp?.gaps.length) { issues.push(`فترات مفقودة: ${temp.gaps.slice(0, 4).join("، ")}${temp.gaps.length > 4 ? "…" : ""}`); score -= Math.min(20, temp.gaps.length * 4); }
  }
  if (sem.role === "identifier" && distinct === present.length && present.length > 1) scale = "nominal";

  return {
    name: col.name,
    display: col.display || col.name,
    physical: col.type,
    semantic: sem,
    role: col.role ?? sem.role,
    direction: col.direction ?? sem.direction,
    unit: col.unit ?? sem.unit,
    target: col.target,
    scale,
    confirmed: !!col.confirmed,
    rows: raw.length,
    missing,
    missingPct,
    distinct,
    stats,
    top,
    positive: sem.kind === "status" ? top?.find((t) => POSITIVE_VALUE.test(t.value.trim()))?.value : undefined,
    temporal: temp,
    quality: { score: Math.max(0, score), issues },
  };
}

export function profileDataset(rows: Row[], columns: DsColumn[]): DatasetProfile {
  const cols = columns.map((c) => profileColumn(rows, c));
  const seen = new Set<string>();
  let duplicates = 0;
  for (const r of rows) { const k = JSON.stringify(columns.map((c) => r[c.name])); if (seen.has(k)) duplicates++; else seen.add(k); }
  const issues: string[] = [];
  if (duplicates) issues.push(`${duplicates} صف مكرر بالكامل — قد يضاعف المجاميع`);
  for (const c of cols) for (const i of c.quality.issues) issues.push(`«${c.display}»: ${i}`);
  const usable = cols.filter((c) => c.physical !== "empty");
  const score = usable.length ? Math.round(usable.reduce((a, c) => a + c.quality.score, 0) / usable.length) - (duplicates ? 10 : 0) : 0;
  return {
    rows: rows.length,
    columns: cols,
    duplicates,
    quality: { score: Math.max(0, score), issues },
    measures: cols.filter((c) => c.role === "measure" && c.physical === "number").map((c) => c.name),
    dimensions: cols.filter((c) => c.role === "dimension" && c.physical === "category").map((c) => c.name),
    times: cols.filter((c) => c.role === "time" && c.physical === "date").map((c) => c.name),
    targets: cols.filter((c) => c.role === "target" && c.physical === "number").map((c) => c.name),
  };
}

/** Rates/scores/durations must be averaged, never summed. */
export function naturalAgg(c: ColumnProfile): "sum" | "avg" {
  return ["rate", "score", "duration", "length_of_stay", "infection"].includes(c.semantic.kind) || /(متوسط|معدل|average|avg|mean)/i.test(c.name) ? "avg" : "sum";
}
