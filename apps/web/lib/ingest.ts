/**
 * Browser-side parsing and pre-upload privacy scan.
 * Nothing leaves the browser until the scan passes. The server re-scans independently.
 */
import type { Kpi, Org } from "./types";

export const COLUMNS = ["kpi_code", "org_code", "period", "numerator", "denominator", "value"] as const;
export type Column = (typeof COLUMNS)[number];
export type CleanRow = Partial<Record<Column, string | number | null>>;

const HEADER_ALIASES: Record<string, Column> = {
  kpi_code: "kpi_code", kpi: "kpi_code", "رمز المؤشر": "kpi_code", "المؤشر": "kpi_code",
  org_code: "org_code", org: "org_code", hospital_code: "org_code", "رمز المنشأة": "org_code", "المنشأة": "org_code",
  period: "period", month: "period", "الفترة": "period", "الشهر": "period",
  numerator: "numerator", "البسط": "numerator",
  denominator: "denominator", "المقام": "denominator",
  value: "value", "القيمة": "value",
};

export const PII_HEADER =
  /(patient|mrn|medical.?record|national.?id|\bnid\b|iqama|passport|phone|mobile|e-?mail|dob|birth|address|first.?name|last.?name|full.?name|family.?name|person.?name|^name$|هوية|إقامة|اقامة|جواز|جوال|هاتف|ميلاد|بريد|عنوان|اسم المريض|المريض|الاسم الكامل|اسم العائلة|الاسم الأول|^الاسم$|^اسم$|ملف طبي|رقم الملف)/i;
const NATIONAL_ID = /(^|\D)[12]\d{9}(\D|$)/;
const PHONE = /(^|\D)(\+?966|0)5\d{8}(\D|$)/;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;

export type ScanResult = {
  findings: string[];
  unknownColumns: string[];
  missingColumns: Column[];
};

export type Parsed = { headers: string[]; rows: unknown[][] };

export async function parseFile(file: File): Promise<Parsed> {
  if (file.size > 5 * 1024 * 1024) throw new Error("حجم الملف يتجاوز 5 ميجابايت");
  const name = file.name.toLowerCase();
  if (name.endsWith(".csv")) {
    const text = await file.text();
    const rows = parseCsv(text.replace(/^﻿/, ""));
    return { headers: (rows[0] ?? []).map((h) => String(h ?? "").trim()), rows: rows.slice(1) };
  }
  if (name.endsWith(".xlsx")) {
    const { readSheet } = await import("read-excel-file/browser");
    const data = await readSheet(file);
    return { headers: (data[0] ?? []).map((h) => String(h ?? "").trim()), rows: data.slice(1) };
  }
  throw new Error("صيغة غير مدعومة. استخدمي ملف ‎.xlsx‎ أو ‎.csv‎");
}

function parseCsv(text: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((x) => x.trim() !== "")) out.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim() !== "")) out.push(row);
  return out;
}

export function mapHeader(h: string): Column | null {
  const k = h.trim().toLowerCase().replace(/\s+/g, " ");
  return HEADER_ALIASES[k] ?? HEADER_ALIASES[h.trim()] ?? null;
}

export function scan(parsed: Parsed): ScanResult {
  const findings = new Set<string>();
  const unknownColumns: string[] = [];
  const mapped = parsed.headers.map(mapHeader);

  parsed.headers.forEach((h, i) => {
    if (!h) return;
    if (PII_HEADER.test(h)) findings.add(`عمود يُشتبه أنه بيانات شخصية: «${h}»`);
    else if (!mapped[i]) unknownColumns.push(h);
  });

  for (const r of parsed.rows) {
    for (const cell of r) {
      if (typeof cell !== "string") continue;
      if (NATIONAL_ID.test(cell)) findings.add("قيم تطابق نمط رقم الهوية/الإقامة");
      if (PHONE.test(cell)) findings.add("قيم تطابق نمط رقم الجوال");
      if (EMAIL.test(cell)) findings.add("قيم تطابق نمط البريد الإلكتروني");
    }
    if (findings.size >= 6) break;
  }

  const present = new Set(mapped.filter(Boolean) as Column[]);
  const missingColumns = (["kpi_code", "org_code", "period"] as Column[]).filter((c) => !present.has(c));
  return { findings: [...findings], unknownColumns, missingColumns };
}

function toPeriod(v: unknown): string | null {
  if (v instanceof Date) return `${v.getUTCFullYear()}-${String(v.getUTCMonth() + 1).padStart(2, "0")}`;
  if (typeof v === "number" && v > 20000 && v < 80000) {
    // Excel serial date
    const d = new Date(Date.UTC(1899, 11, 30) + v * 86400000);
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  }
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  const m = s.match(/^(\d{4})[-/.](\d{1,2})(?:[-/.]\d{1,2})?$/);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}`;
  return s;
}

export function toRows(parsed: Parsed): CleanRow[] {
  const mapped = parsed.headers.map(mapHeader);
  return parsed.rows
    .filter((r) => r.some((c) => c !== null && c !== undefined && String(c).trim() !== ""))
    .map((r) => {
      const o: CleanRow = {};
      mapped.forEach((col, i) => {
        if (!col) return;
        const v = r[i];
        if (col === "period") o.period = toPeriod(v);
        else if (col === "kpi_code" || col === "org_code") o[col] = v === null || v === undefined ? null : String(v).trim().toUpperCase();
        else o[col] = v === null || v === undefined || v === "" ? null : typeof v === "number" ? v : String(v).trim();
      });
      return o;
    });
}

export type RowIssue = { row: number; messages: string[] };

/** Client pre-validation for instant feedback. The database repeats every check. */
export function prevalidate(rows: CleanRow[], kpis: Kpi[], orgs: Org[]): RowIssue[] {
  const kmap = new Map(kpis.map((k) => [k.code, k]));
  const hosp = new Set(orgs.filter((o) => o.type === "hospital").map((o) => o.code));
  const seen = new Set<string>();
  const issues: RowIssue[] = [];
  const now = new Date();
  const nowP = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  rows.forEach((r, i) => {
    const m: string[] = [];
    const k = r.kpi_code ? kmap.get(String(r.kpi_code)) : undefined;
    if (!k) m.push("رمز المؤشر غير معروف");
    if (!r.org_code || !hosp.has(String(r.org_code))) m.push("رمز المنشأة غير معروف");
    const p = r.period ? String(r.period) : "";
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(p)) m.push("الفترة يجب أن تكون بصيغة YYYY-MM");
    else if (p > nowP) m.push("الفترة في المستقبل");
    const num = r.numerator == null ? null : Number(String(r.numerator).replace(/,/g, ""));
    const den = r.denominator == null ? null : Number(String(r.denominator).replace(/,/g, ""));
    const val = r.value == null ? null : Number(String(r.value).replace(/,/g, ""));
    if (k) {
      if (k.additivity === "ratio") {
        if (num == null || den == null || Number.isNaN(num) || Number.isNaN(den)) m.push("البسط والمقام مطلوبان لهذا المؤشر");
        else if (num < 0 || den <= 0) m.push("البسط يجب ألا يكون سالباً والمقام أكبر من صفر");
        else if (k.unit === "percent" && num > den) m.push("البسط أكبر من المقام");
      } else {
        if (val == null || Number.isNaN(val)) m.push("القيمة مطلوبة لهذا المؤشر");
        else if (val < 0) m.push("القيمة سالبة");
        else if ((k.unit === "percent" || k.unit === "score") && val > 100) m.push("القيمة أكبر من 100");
      }
    }
    const key = `${r.kpi_code}|${r.org_code}|${p}`;
    if (seen.has(key)) m.push("صف مكرر لنفس المؤشر والمنشأة والفترة");
    seen.add(key);
    if (m.length) issues.push({ row: i + 1, messages: m });
  });
  return issues;
}

export function templateCsv(kpis: Kpi[], orgs: Org[]): string {
  const hosp = orgs.filter((o) => o.type === "hospital");
  const now = new Date();
  const p = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const lines = [COLUMNS.join(",")];
  const h = hosp[0]?.code ?? "H01";
  for (const k of kpis) {
    if (k.additivity === "ratio") lines.push([k.code, h, p, "", "", ""].join(","));
    else lines.push([k.code, h, p, "", "", ""].join(","));
  }
  return "﻿" + lines.join("\r\n") + "\r\n";
}

// ---------- flexible datasets ----------
const AR_DIGITS = /[٠-٩]/g;
function latinDigits(s: string) {
  return s.replace(AR_DIGITS, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
}

export type GuessType = "number" | "date" | "category" | "text" | "empty";

function normCell(v: unknown): string | number | null {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) {
    const y = v.getUTCFullYear(), m = String(v.getUTCMonth() + 1).padStart(2, "0"), d = String(v.getUTCDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "boolean") return v ? "نعم" : "لا";
  let s = latinDigits(String(v)).trim();
  if (s === "") return null;
  if (/^-?[\d,]+(\.\d+)?$/.test(s) && /\d/.test(s)) {
    const n = Number(s.replace(/,/g, ""));
    if (Number.isFinite(n)) return n;
  }
  const dm = s.match(/^(\d{4})[-/.](\d{1,2})(?:[-/.](\d{1,2}))?$/);
  if (dm) s = `${dm[1]}-${dm[2].padStart(2, "0")}${dm[3] ? "-" + dm[3].padStart(2, "0") : ""}`;
  return s;
}

export function toDataset(parsed: Parsed): { columns: string[]; rows: Record<string, string | number | null>[]; types: Record<string, GuessType> } {
  const seen = new Map<string, number>();
  const columns = parsed.headers.map((h, i) => {
    let name = (h || `عمود ${i + 1}`).replace(/\s+/g, " ").trim().slice(0, 60);
    const n = seen.get(name) ?? 0;
    seen.set(name, n + 1);
    if (n) name = `${name} (${n + 1})`.slice(0, 60);
    return name;
  });
  const rows = parsed.rows
    .filter((r) => r.some((c) => c !== null && c !== undefined && String(c).trim() !== ""))
    .map((r) => {
      const o: Record<string, string | number | null> = {};
      columns.forEach((c, i) => (o[c] = normCell(r[i])));
      return o;
    });
  const types: Record<string, GuessType> = {};
  for (const c of columns) {
    const vals = rows.map((r) => r[c]).filter((v) => v !== null && v !== "");
    if (!vals.length) types[c] = "empty";
    else if (vals.every((v) => typeof v === "string" && /^\d{4}-(0[1-9]|1[0-2])(-[0-3]\d)?$/.test(v))) types[c] = "date";
    else if (vals.every((v) => typeof v === "number")) types[c] = "number";
    else if (new Set(vals.map(String)).size <= 60) types[c] = "category";
    else types[c] = "text";
  }
  return { columns, rows, types };
}

export function scanDataset(columns: string[], rows: Record<string, unknown>[]): string[] {
  const f = new Set<string>();
  columns.forEach((c) => PII_HEADER.test(c) && f.add(`عمود يُشتبه أنه بيانات شخصية: «${c}»`));
  for (const r of rows) {
    for (const raw of Object.values(r)) {
      if (raw === null || raw === undefined) continue;
      const v = String(raw);
      if (typeof raw === "number" && /^(966)?5\d{8}$/.test(v)) f.add("قيم تطابق نمط رقم الجوال");
      if (NATIONAL_ID.test(v)) f.add("قيم تطابق نمط رقم الهوية/الإقامة");
      if (PHONE.test(v)) f.add("قيم تطابق نمط رقم الجوال");
      if (EMAIL.test(v)) f.add("قيم تطابق نمط البريد الإلكتروني");
    }
    if (f.size >= 6) break;
  }
  return [...f];
}

// ---------- workbook + cleaning ----------
export type Sheet = { name: string; rows: unknown[][] };

export async function parseWorkbook(file: File): Promise<Sheet[]> {
  if (file.size > 5 * 1024 * 1024) throw new Error("حجم الملف يتجاوز 5 ميجابايت");
  const name = file.name.toLowerCase();
  if (name.endsWith(".csv")) {
    const p = await parseFile(file);
    return [{ name: "CSV", rows: [p.headers, ...p.rows] }];
  }
  if (!name.endsWith(".xlsx")) throw new Error("صيغة غير مدعومة. استخدمي ملف ‎.xlsx‎ أو ‎.csv‎");
  const mod = await import("read-excel-file/browser");
  const sheets = await mod.default(file);
  return sheets
    .map((s) => ({ name: s.sheet, rows: s.data as unknown[][] }))
    .filter((s) => s.rows.some((r) => r.some((c) => c !== null && String(c).trim() !== "")));
}

const filled = (c: unknown) => c !== null && c !== undefined && String(c).trim() !== "";

/** Finds the header row (first of the top 15 rows that is mostly text and wide enough), drops empty columns. */
export function sheetToParsed(sheet: Sheet): Parsed & { headerRow: number } {
  const rows = sheet.rows;
  const width = Math.max(...rows.slice(0, 40).map((r) => r.filter(filled).length), 1);
  let h = 0;
  for (let i = 0; i < Math.min(rows.length, 15); i++) {
    const r = rows[i];
    const n = r.filter(filled).length;
    const text = r.filter((c) => typeof c === "string" && c.trim() !== "" && !/^-?[\d,.]+$/.test(c.trim())).length;
    if (n >= Math.max(2, Math.ceil(width * 0.6)) && text >= Math.ceil(n * 0.6)) { h = i; break; }
  }
  const header = rows[h] ?? [];
  const body = rows.slice(h + 1);
  const keep = header.map((_, i) => filled(header[i]) || body.some((r) => filled(r[i])));
  return {
    headerRow: h + 1,
    headers: header.map((c, i) => (keep[i] ? String(c ?? "").trim() : null)).filter((x): x is string => x !== null),
    rows: body.map((r) => r.filter((_, i) => keep[i])),
  };
}

const TOTAL_RE = /^\s*(الإجمالي|الاجمالي|إجمالي|اجمالي|المجموع|مجموع|الإجمالي العام|grand\s*total|total|sum)\s*$/i;

export function dropTotals(p: Parsed): { parsed: Parsed; dropped: number } {
  const before = p.rows.length;
  const rows = p.rows.filter((r) => !r.slice(0, 3).some((c) => typeof c === "string" && TOTAL_RE.test(c)));
  return { parsed: { headers: p.headers, rows }, dropped: before - rows.length };
}

const MONTHS: Record<string, number> = {
  "يناير": 1, "فبراير": 2, "مارس": 3, "أبريل": 4, "ابريل": 4, "مايو": 5, "يونيو": 6, "يوليو": 7, "أغسطس": 8, "اغسطس": 8,
  "سبتمبر": 9, "أكتوبر": 10, "اكتوبر": 10, "نوفمبر": 11, "ديسمبر": 12,
  "كانون الثاني": 1, "شباط": 2, "آذار": 3, "نيسان": 4, "أيار": 5, "حزيران": 6, "تموز": 7, "آب": 8, "أيلول": 9, "تشرين الأول": 10, "تشرين الثاني": 11, "كانون الأول": 12,
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};
/** "مارس 2026" / "Mar-26" / "2026/3" → "2026-03"; otherwise the label unchanged. */
export function periodFromLabel(label: string): string {
  const s = latinDigits(label).trim().toLowerCase();
  const ym = s.match(/^(\d{4})[-/. ](\d{1,2})$/);
  if (ym) return `${ym[1]}-${ym[2].padStart(2, "0")}`;
  for (const [k, m] of Object.entries(MONTHS)) {
    if (s.startsWith(k)) {
      const y = s.slice(k.length).match(/(\d{2,4})/);
      if (y) return `${y[1].length === 2 ? "20" + y[1] : y[1]}-${String(m).padStart(2, "0")}`;
    }
  }
  return label;
}

export function applyPlan(p: Parsed, plan: CleanPlanLike): { parsed: Parsed; changes: string[] } {
  const changes: string[] = [];
  let headers = [...p.headers];
  let rows = p.rows.map((r) => [...r]);
  const words = (plan.drop_rows_where_first_contains ?? []).filter(Boolean);
  if (words.length) {
    const before = rows.length;
    rows = rows.filter((r) => !words.some((w) => String(r[0] ?? "").includes(w)));
    if (before - rows.length) changes.push(`حُذف ${before - rows.length} صف إجمالي/ملاحظات`);
  }
  const drop = new Set((plan.drop_columns ?? []).filter((c) => headers.includes(c)));
  if (drop.size) {
    const idx = headers.map((h, i) => (drop.has(h) ? -1 : i)).filter((i) => i >= 0);
    headers = idx.map((i) => headers[i]);
    rows = rows.map((r) => idx.map((i) => r[i]));
    changes.push(`حُذفت الأعمدة: ${[...drop].join("، ")}`);
  }
  const up = plan.unpivot;
  if (up?.id_columns?.length && up.variable_name && up.value_name) {
    const ids = up.id_columns.filter((c) => headers.includes(c));
    const valueCols = headers.filter((h) => !ids.includes(h));
    if (ids.length && valueCols.length >= 2) {
      const idIdx = ids.map((c) => headers.indexOf(c));
      const vIdx = valueCols.map((c) => headers.indexOf(c));
      const out: unknown[][] = [];
      for (const r of rows) for (let k = 0; k < vIdx.length; k++) {
        const val = r[vIdx[k]];
        if (!filled(val)) continue;
        out.push([...idIdx.map((i) => r[i]), periodFromLabel(valueCols[k]), val]);
      }
      headers = [...ids, up.variable_name, up.value_name];
      rows = out;
      changes.push(`حُوّلت ${valueCols.length} أعمدة فترات إلى صفوف («${up.variable_name}» و«${up.value_name}»)`);
    }
  }
  const ren = plan.rename ?? {};
  const renamed = headers.map((h) => (ren[h] && ren[h].trim() ? ren[h].trim().slice(0, 60) : h));
  const n = renamed.filter((h, i) => h !== headers[i]).length;
  if (n) changes.push(`أُعيدت تسمية ${n} عمود بأسماء أوضح`);
  return { parsed: { headers: renamed, rows }, changes };
}
export type CleanPlanLike = {
  rename?: Record<string, string>; drop_columns?: string[]; drop_rows_where_first_contains?: string[];
  unpivot?: { id_columns?: string[]; variable_name?: string; value_name?: string };
};
