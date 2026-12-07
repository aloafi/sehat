/**
 * The one personal-data scanner, shared by the browser and the server (DEC-05).
 * Canonical copy: apps/web/lib/privacy/scan.ts. supabase/functions/_shared/privacy.ts must stay byte-identical
 * (checked by lib/privacy/scan.test.ts). Pure TypeScript: no browser, Node or Deno APIs.
 */

export const PII_HEADER =
  /(patient|mrn|medical.?record|national.?id|\bnid\b|iqama|passport|phone|mobile|e-?mail|dob|birth|address|first.?name|last.?name|full.?name|family.?name|person.?name|^name$|هوية|إقامة|اقامة|جواز|جوال|هاتف|ميلاد|بريد|عنوان|اسم المريض|المريض|الاسم الكامل|اسم العائلة|الاسم الأول|^الاسم$|^اسم$|ملف طبي|رقم الملف)/i;

const AR_DIGITS = /[٠-٩۰-۹]/g;
const toLatin = (s: string) => s.replace(AR_DIGITS, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d) >= 0 ? "٠١٢٣٤٥٦٧٨٩".indexOf(d) : "۰۱۲۳۴۵۶۷۸۹".indexOf(d)));

export const VALUE_RULES: { finding: string; re: RegExp }[] = [
  { finding: "قيم تطابق نمط رقم الهوية/الإقامة", re: /(^|[^0-9.])[12][0-9]{9}([^0-9.]|$)/ },
  { finding: "قيم تطابق نمط رقم الجوال", re: /(^|[^0-9])(\+?966|0)5[0-9]{8}([^0-9]|$)/ },
  { finding: "قيم تطابق نمط البريد الإلكتروني", re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/ },
];

/** Findings for one piece of text (a cell, a prompt, a column name). Empty array = clean. */
export function scanText(text: string): string[] {
  const t = toLatin(String(text ?? ""));
  return VALUE_RULES.filter((r) => r.re.test(t)).map((r) => r.finding);
}

export function scanHeader(name: string): string | null {
  return PII_HEADER.test(String(name ?? "").trim()) ? `عمود يُشتبه أنه بيانات شخصية: «${name}»` : null;
}

/** Scans column names and every string/number cell. Stops after `limit` distinct findings. */
export function scanTable(columns: string[], rows: unknown[], limit = 6): string[] {
  const out = new Set<string>();
  for (const c of columns) { const f = scanHeader(c); if (f) out.add(f); }
  for (const r of rows) {
    const cells = Array.isArray(r) ? r : r && typeof r === "object" ? Object.values(r as Record<string, unknown>) : [r];
    for (const v of cells) {
      if (typeof v !== "string" && typeof v !== "number") continue;
      for (const f of scanText(String(v))) out.add(f);
    }
    if (out.size >= limit) break;
  }
  return [...out];
}

/** Free text is not sent to the model by default: long or many-word cells become a placeholder. */
export const FREE_TEXT = "[نص حر محذوف]";
export function stripFreeText<T>(rows: T[]): T[] {
  const isFree = (v: unknown) => typeof v === "string" && (v.length > 60 || v.trim().split(/\s+/).length > 6);
  return rows.map((r) => {
    if (Array.isArray(r)) return r.map((v) => (isFree(v) ? FREE_TEXT : v)) as unknown as T;
    if (r && typeof r === "object") return Object.fromEntries(Object.entries(r as Record<string, unknown>).map(([k, v]) => [k, isFree(v) ? FREE_TEXT : v])) as T;
    return (isFree(r) ? FREE_TEXT : r) as T;
  });
}
