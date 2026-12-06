/**
 * Semantic dictionary (Arabic + English). Deterministic, extensible.
 * Gives a *suggestion* with a confidence; nothing here is treated as confirmed until a person confirms it.
 */
import type { ColRole, Direction } from "../types";

export type SemanticKind =
  | "count" | "duration" | "rate" | "money" | "score" | "length_of_stay" | "infection"
  | "organization" | "geography" | "category" | "period" | "target" | "actual" | "identifier" | "status" | "unknown";

type Entry = { kind: SemanticKind; label: string; re: RegExp; role: ColRole; unit?: string; direction?: Direction };

/** Order matters: first match wins. */
export const DICTIONARY: Entry[] = [
  { kind: "target", label: "مستهدف", re: /(مستهدف|المستهدف|الهدف|target|goal|benchmark)/i, role: "target" },
  { kind: "identifier", label: "معرّف", re: /(^id$|_id$|\bid\b|رقم\s*(السجل|الملف|المريض|الطلب)|code$|كود|رمز)/i, role: "identifier" },
  { kind: "infection", label: "معدل عدوى", re: /(عدوى|infection|hai\b|clabsi|cauti|vap)/i, role: "measure", direction: "lower" },
  { kind: "duration", label: "مدة / انتظار", re: /(انتظار|wait|waiting|مدة|duration|time\s*to|دقيقة|دقائق|minutes?|ساعة|hours?)/i, role: "measure", unit: "دقيقة", direction: "lower" },
  { kind: "length_of_stay", label: "مدة الإقامة", re: /(مدة الإقامة|مدة التنويم|los\b|length\s*of\s*stay|alos)/i, role: "measure", unit: "يوم", direction: "lower" },
  { kind: "score", label: "درجة رضا / جودة", re: /(رضا|satisfaction|nps|score|درجة|تقييم|rating|quality)/i, role: "measure", direction: "higher" },
  { kind: "rate", label: "نسبة / معدل", re: /(نسبة|نسبه|معدل|إشغال|اشغال|occupancy|rate|ratio|percent|%|٪|achievement|إنجاز|انجاز|completion|compliance|التزام)/i, role: "measure", unit: "%" },
  { kind: "money", label: "مبلغ مالي", re: /(تكلفة|تكاليف|مصروف|إيراد|ايراد|ميزانية|ريال|sar|revenue|cost|expense|budget|amount|مبلغ)/i, role: "measure", unit: "ريال" },
  { kind: "count", label: "عدد / حجم", re: /(عدد|إجمالي|اجمالي|زيارات|زيارة|حالات|مرضى|مراجعين|عمليات|أسرة|اسرة|موظفين|count|visits|cases|patients|volume|admissions|total|number)/i, role: "measure" },
  { kind: "actual", label: "القيمة الفعلية", re: /(الفعلي|فعلي|المحقق|actual|value|القيمة)/i, role: "measure" },
  { kind: "period", label: "فترة زمنية", re: /(شهر|الشهر|سنة|السنة|ربع|أسبوع|تاريخ|يوم|فترة|month|year|quarter|week|date|period|day)/i, role: "time" },
  { kind: "geography", label: "منطقة / مدينة", re: /(منطقة|مدينة|region|city|محافظة|district|location|موقع)/i, role: "dimension" },
  { kind: "organization", label: "جهة تنظيمية", re: /(مستشفى|المنشأة|منشأة|قسم|إدارة|ادارة|تجمع|مركز|عيادة|تخصص|hospital|facility|department|dept|unit|clinic|specialty|cluster|center)/i, role: "dimension" },
  { kind: "status", label: "حالة", re: /(حالة|الحالة|status|state)/i, role: "dimension" },
];

export type Semantic = { kind: SemanticKind; label: string; role: ColRole; unit?: string; direction: Direction; confidence: "high" | "medium" | "low"; matched?: string };

export function classifyName(name: string, physical: string): Semantic {
  const n = name.trim();
  for (const e of DICTIONARY) {
    const m = n.match(e.re);
    if (!m) continue;
    // A measure word on a non-numeric column, or a time word on a numeric column, is weak evidence.
    const fits =
      (e.role === "measure" || e.role === "target") ? physical === "number"
      : e.role === "time" ? physical === "date" || physical === "category"
      : e.role === "identifier" ? true
      : physical === "category" || physical === "text";
    if (!fits) continue;
    return { kind: e.kind, label: e.label, role: e.role, unit: e.unit, direction: e.direction ?? "undefined", confidence: physical === "number" || e.role !== "measure" ? "medium" : "low", matched: m[0] };
  }
  const role: ColRole = physical === "number" ? "measure" : physical === "date" ? "time" : physical === "text" ? "text" : "dimension";
  return { kind: physical === "date" ? "period" : physical === "number" ? "unknown" : "category", label: physical === "number" ? "قيمة رقمية" : physical === "date" ? "تاريخ" : "تصنيف", role, direction: "undefined", confidence: "low" };
}

export const DIRECTION_LABEL: Record<Direction, string> = {
  higher: "الأعلى أفضل",
  lower: "الأقل أفضل",
  target: "الأقرب للمستهدف أفضل",
  neutral: "محايد",
  undefined: "غير محدد",
};
export const ROLE_LABEL: Record<ColRole, string> = {
  measure: "مقياس رقمي",
  dimension: "بُعد تصنيفي",
  time: "بُعد زمني",
  identifier: "معرّف",
  target: "مستهدف",
  text: "نص وصفي",
};
