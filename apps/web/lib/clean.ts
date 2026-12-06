/**
 * Excel clean-up steps, applied in the browser before anything is sent. Each step is explicit,
 * listed to the user, and can be undone. Nothing here guesses values: it only re-reads what is in the cells.
 */
import { periodFromLabel, type Parsed } from "./ingest";

export type CleanOp =
  | { k: "rename"; col: string; to: string }
  | { k: "drop_col"; col: string }
  | { k: "to_number"; col: string }
  | { k: "to_date"; col: string }
  | { k: "fill"; col: string; value: string }
  | { k: "drop_rows_eq"; col: string; value: string }
  | { k: "dedupe" };

const AR = "٠١٢٣٤٥٦٧٨٩";
const filled = (c: unknown) => c !== null && c !== undefined && String(c).trim() !== "";

/** "1,250.5" · "١٢٥٠" · "85%" · "SAR 1,200" · "(300)" · "1 200 ر.س" → number; otherwise null. */
export function parseNumber(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (!filled(v)) return null;
  let s = String(v).trim().replace(/[٠-٩]/g, (d) => String(AR.indexOf(d))).replace(/٫/g, ".").replace(/٬/g, ",");
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  s = s.replace(/(SAR|USD|ريال|ر\.س|ر\.س\.|\$|€|£|٪|%|\s)/gi, "");
  if (/^-/.test(s)) { neg = !neg; s = s.slice(1); }
  if (!/^[\d,]*\.?\d+$/.test(s)) return null;
  const n = Number(s.replace(/,/g, ""));
  return Number.isFinite(n) ? (neg ? -n : n) : null;
}

/** Excel serial · "15/03/2026" · "2026/3/15" · "مارس 2026" → "YYYY-MM(-DD)"; otherwise null. */
export function parseDate(v: unknown): string | null {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.toISOString().slice(0, 10);
  if (typeof v === "number" && v > 20000 && v < 80000) {
    const d = new Date(Date.UTC(1899, 11, 30) + v * 86400000);
    return d.toISOString().slice(0, 10);
  }
  if (!filled(v)) return null;
  const s = String(v).trim().replace(/[٠-٩]/g, (d) => String(AR.indexOf(d)));
  let m = s.match(/^(\d{4})[-/.](\d{1,2})(?:[-/.](\d{1,2}))?$/);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}${m[3] ? "-" + m[3].padStart(2, "0") : ""}`;
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (m && +m[2] <= 12) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  const p = periodFromLabel(s);
  return /^\d{4}-\d{2}$/.test(p) ? p : null;
}

export function applyOps(p: Parsed, ops: CleanOp[]): Parsed {
  let headers = [...p.headers];
  let rows = p.rows.map((r) => [...r]);
  for (const op of ops) {
    if (op.k === "dedupe") {
      const seen = new Set<string>();
      rows = rows.filter((r) => { const key = JSON.stringify(r); if (seen.has(key)) return false; seen.add(key); return true; });
      continue;
    }
    const i = headers.indexOf(op.col);
    if (i < 0) continue;
    switch (op.k) {
      case "rename": if (op.to.trim()) headers[i] = op.to.trim().slice(0, 60); break;
      case "drop_col": headers = headers.filter((_, j) => j !== i); rows = rows.map((r) => r.filter((_, j) => j !== i)); break;
      case "to_number": rows = rows.map((r) => { const c = [...r]; c[i] = filled(c[i]) ? parseNumber(c[i]) : null; return c; }); break;
      case "to_date": rows = rows.map((r) => { const c = [...r]; c[i] = filled(c[i]) ? parseDate(c[i]) : null; return c; }); break;
      case "fill": rows = rows.map((r) => { const c = [...r]; if (!filled(c[i])) c[i] = op.value; return c; }); break;
      case "drop_rows_eq": rows = rows.filter((r) => String(r[i] ?? "").trim() !== op.value.trim()); break;
    }
  }
  return { headers, rows };
}

export type Suggestion = { op: CleanOp; label: string; detail: string };

/** Problems worth fixing, found by reading the cells. Each suggestion is one click and undoable. */
export function suggest(p: Parsed): Suggestion[] {
  const out: Suggestion[] = [];
  p.headers.forEach((h, i) => {
    const vals = p.rows.map((r) => r[i]).filter(filled);
    if (!vals.length) { out.push({ op: { k: "drop_col", col: h }, label: `احذفي العمود الفارغ «${h}»`, detail: "لا يحتوي أي قيمة" }); return; }
    const texts = vals.filter((v) => typeof v === "string");
    if (texts.length) {
      const nums = vals.filter((v) => parseNumber(v) !== null).length;
      if (nums / vals.length >= 0.8 && texts.some((v) => parseNumber(v) !== null)) {
        out.push({ op: { k: "to_number", col: h }, label: `حوّلي «${h}» إلى أرقام`, detail: `${texts.filter((v) => parseNumber(v) !== null).length} قيمة مكتوبة كنص (فواصل، ٪، عملة، أرقام عربية)` });
        return;
      }
      const dates = vals.filter((v) => parseDate(v) !== null).length;
      if (dates / vals.length >= 0.8 && !vals.every((v) => typeof v === "string" && /^\d{4}-\d{2}(-\d{2})?$/.test(v))) {
        out.push({ op: { k: "to_date", col: h }, label: `وحّدي تواريخ «${h}»`, detail: "صيغ تاريخ مختلفة ستُقرأ كتاريخ واحد" });
      }
    } else if (vals.every((v) => typeof v === "number" && v > 30000 && v < 60000 && Number.isInteger(v)) && /(تاريخ|date|شهر|يوم|month|day)/i.test(h)) {
      out.push({ op: { k: "to_date", col: h }, label: `حوّلي «${h}» إلى تاريخ`, detail: "أرقام تسلسلية من Excel" });
    }
  });
  const keys = p.rows.map((r) => JSON.stringify(r));
  const dup = keys.length - new Set(keys).size;
  if (dup > 0) out.push({ op: { k: "dedupe" }, label: `احذفي ${dup} صفاً مكرراً`, detail: "صفوف متطابقة في كل الأعمدة" });
  return out;
}

export function describeOp(op: CleanOp): string {
  switch (op.k) {
    case "rename": return `تسمية «${op.col}» ← «${op.to}»`;
    case "drop_col": return `حذف العمود «${op.col}»`;
    case "to_number": return `«${op.col}» أرقام`;
    case "to_date": return `«${op.col}» تواريخ`;
    case "fill": return `تعبئة فراغات «${op.col}» بـ«${op.value}»`;
    case "drop_rows_eq": return `حذف الصفوف حيث «${op.col}» = «${op.value}»`;
    case "dedupe": return "حذف الصفوف المكررة";
  }
}
