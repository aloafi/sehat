/**
 * Chart registry + hard compatibility rules. These rules are deterministic and are applied to
 * every spec — whether it came from the engine, the AI or a person.
 */
import type { Visual, VisualType } from "../types";
import type { ColumnProfile, DatasetProfile } from "./profile";
import { naturalAgg } from "./profile";

export type Task = "headline" | "trend" | "comparison" | "composition" | "distribution" | "relationship" | "matrix" | "target" | "detail";

export type ChartDef = {
  type: VisualType;
  label: string;
  family: string;
  tasks: Task[];
  x?: ("category" | "date" | "number")[];
  needsY: boolean;
  group?: "required" | "optional";
  maxX?: number;
  minX?: number;
  minRows?: number;
  sumOnly?: boolean;
  needsScale?: boolean;
};

export const CHARTS: ChartDef[] = [
  { type: "kpi", label: "بطاقة رقم", family: "مؤشرات الأداء", tasks: ["headline"], needsY: true },
  { type: "gauge", label: "عدّاد", family: "مؤشرات الأداء", tasks: ["target", "headline"], needsY: true, needsScale: true },
  { type: "bullet", label: "مخطط الرصاصة", family: "مؤشرات الأداء", tasks: ["target"], needsY: true, needsScale: true },
  { type: "progress", label: "شريط تقدم", family: "مؤشرات الأداء", tasks: ["target"], needsY: true, needsScale: true },
  { type: "line", label: "خط زمني", family: "الاتجاهات", tasks: ["trend"], x: ["date"], needsY: true, group: "optional", minX: 3 },
  { type: "area", label: "مساحة زمنية", family: "الاتجاهات", tasks: ["trend"], x: ["date"], needsY: true, minX: 3, sumOnly: true },
  { type: "bar", label: "أعمدة", family: "المقارنة", tasks: ["comparison", "trend"], x: ["category", "date"], needsY: true, maxX: 40, minX: 2 },
  { type: "lollipop", label: "مصاصة", family: "المقارنة", tasks: ["comparison"], x: ["category"], needsY: true, maxX: 40, minX: 4 },
  { type: "stacked_bar", label: "أعمدة مكدسة", family: "التركيب", tasks: ["composition"], x: ["category", "date"], needsY: true, group: "required", maxX: 24, sumOnly: true },
  { type: "donut", label: "حلقة حصص", family: "التركيب", tasks: ["composition"], x: ["category"], needsY: true, maxX: 5, minX: 2, sumOnly: true },
  { type: "treemap", label: "خريطة شجرية", family: "التركيب", tasks: ["composition"], x: ["category"], needsY: true, maxX: 40, minX: 3, sumOnly: true },
  { type: "heatmap", label: "خريطة حرارية", family: "العلاقات", tasks: ["matrix"], x: ["category", "date"], needsY: true, group: "required", maxX: 36 },
  { type: "scatter", label: "انتشار", family: "العلاقات", tasks: ["relationship"], x: ["number"], needsY: true, minRows: 8 },
  { type: "histogram", label: "مدرج تكراري", family: "التوزيع", tasks: ["distribution"], needsY: true, minRows: 15 },
  { type: "box", label: "صندوق وشعيرات", family: "التوزيع", tasks: ["distribution"], x: ["category"], needsY: true, maxX: 15, minRows: 10 },
  { type: "table", label: "جدول", family: "التفاصيل", tasks: ["detail"], needsY: false },
];
export const chartDef = (t: VisualType) => CHARTS.find((c) => c.type === t)!;

export type Compat = { ok: true } | { ok: false; reason: string };

/** Hard rules. A failing spec is never rendered silently: the reason is shown to the user. */
export function compatible(v: Visual, p: DatasetProfile): Compat {
  const def = CHARTS.find((c) => c.type === v.type);
  if (!def) return { ok: false, reason: "نوع رسم غير معروف" };
  const col = (n?: string) => (n ? p.columns.find((c) => c.name === n) : undefined);
  const x = col(v.x), y = col(v.y), g = col(v.group);
  const agg = v.agg ?? (y ? naturalAgg(y) : "sum");
  if (def.needsY && agg !== "count" && !(y && y.physical === "number")) return { ok: false, reason: "يحتاج عموداً رقمياً للقيمة" };
  if (def.x) {
    if (!x) return { ok: false, reason: `يحتاج محوراً من نوع ${def.x.map(tName).join(" أو ")}` };
    if (!def.x.includes(x.physical as "category" | "date" | "number")) return { ok: false, reason: `المحور يجب أن يكون ${def.x.map(tName).join(" أو ")}، و«${x.display}» ${tName(x.physical)}` };
    const card = x.physical === "date" ? x.temporal?.periods ?? x.distinct : x.distinct;
    const topN = v.limit && (v.type === "bar" || v.type === "lollipop" || v.type === "treemap") && x.physical !== "date" && v.limit <= (def.maxX ?? 40);
    if (def.maxX && card > def.maxX && !topN) return { ok: false, reason: `«${x.display}» فيه ${card} قيمة، والحد المقروء لهذا الشكل ${def.maxX}` };
    if (def.minX && card < def.minX) return { ok: false, reason: `يحتاج ${def.minX} قيم على الأقل في «${x.display}» (الموجود ${card})` };
  }
  if (v.type === "scatter" && x && y && x.name === y.name) return { ok: false, reason: "الانتشار يحتاج عمودين رقميين مختلفين" };
  if (def.group === "required" && !(g && (g.physical === "category" || g.physical === "date"))) return { ok: false, reason: "يحتاج عمود تقسيم تصنيفياً" };
  if (g && g.physical === "category" && g.distinct > 12 && v.type !== "heatmap") return { ok: false, reason: `التقسيم «${g.display}» فيه ${g.distinct} قيمة — أكثر من 12 لا يُقرأ` };
  if (def.sumOnly && agg === "avg") return { ok: false, reason: "هذا الشكل يعرض أجزاء من كل؛ لا يصلح للمتوسطات أو النسب" };
  if (def.minRows && p.rows < def.minRows) return { ok: false, reason: `يحتاج ${def.minRows} صفاً على الأقل (الموجود ${p.rows})` };
  if (def.needsScale) {
    const hasScale = v.max !== undefined || (y?.semantic.kind === "rate" || y?.semantic.kind === "score");
    if (!hasScale) return { ok: false, reason: "العدّادات تحتاج حداً أقصى معروفاً (نسبة أو درجة، أو حدّديه يدوياً)" };
  }
  if ((v.type === "bullet" || v.type === "progress") && v.target === undefined && y?.target === undefined) return { ok: false, reason: "يحتاج قيمة مستهدفة للمؤشر" };
  return { ok: true };
}

function tName(t: string) {
  return ({ category: "تصنيفاً", date: "تاريخاً", number: "رقماً", text: "نصاً", empty: "فارغاً" } as Record<string, string>)[t] ?? t;
}

/** Keep mappings when switching type; fill gaps from the profile when needed. */
export function switchType(v: Visual, to: VisualType, p: DatasetProfile): Visual {
  const def = chartDef(to);
  const next: Visual = { ...v, type: to };
  const by = (pred: (c: ColumnProfile) => boolean) => p.columns.find(pred)?.name;
  if (def.x) {
    const cur = p.columns.find((c) => c.name === v.x);
    if (!cur || !def.x.includes(cur.physical as "category")) {
      next.x = def.x.includes("date") ? by((c) => c.physical === "date") ?? by((c) => c.physical === "category")
        : def.x.includes("number") ? by((c) => c.physical === "number" && c.name !== v.y)
        : by((c) => c.physical === "category" && c.distinct > 1);
    }
  } else if (to !== "scatter") next.x = undefined;
  if (def.group === "required" && !v.group) next.group = by((c) => c.physical === "category" && c.name !== next.x && c.distinct <= 12);
  if (!def.group) next.group = undefined;
  if (def.sumOnly && next.agg === "avg") next.agg = "sum";
  if (to === "donut" || to === "treemap") next.sort = "desc";
  return next;
}
